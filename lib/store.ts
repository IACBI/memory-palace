import { create } from "zustand";
import type {
  ActivityEvent,
  ActivityKind,
  Connection,
  KnowledgeObject,
  ObjectPosition,
  PalaceData,
  PalaceSettings,
  Room,
  RoomPosition,
  TargetType,
} from "@/lib/types";
import type { LoadResult, StorageAdapter } from "@/lib/storage/adapter";
import { LocalStorageAdapter } from "@/lib/storage/local-storage";
import { createSeedData } from "@/lib/seed-data";
import { DEFAULT_SETTINGS, normalizeSettings } from "@/lib/settings";
import { createPersistence, useSaveStatus } from "@/lib/persistence";
import { newId } from "@/lib/id";
import { canPlace, samePosition } from "@/lib/layout";
import { flushPendingEdits } from "@/lib/pending-edits";
import { toast } from "@/lib/toast-store";
import {
  EMPTY_HISTORY,
  pushHistory,
  redo as redoHistory,
  undo as undoHistory,
  type History,
} from "@/lib/history";

const ACTIVITY_CAP = 50;
const MOVE_LOG_THROTTLE_MS = 5000;

/** The pluggable persistence layer. Swap here to change backends. */
const adapter: StorageAdapter = new LocalStorageAdapter();

/**
 * Debounced writes with a flush on page hide. The snapshot closure runs only
 * after this module has finished evaluating, so referencing the store here is
 * safe.
 */
const persistence = createPersistence(
  adapter,
  () => toPalaceData(usePalaceStore.getState()),
  (leaving) => {
    const state = usePalaceStore.getState();
    if (leaving) void adapter.keepCopy(toPalaceData(state));
    void state.adoptExternalChange();
  },
);

function nowISO(): string {
  return new Date().toISOString();
}

const uuid = newId;

/** When a 'moved' event was last logged per object or room, to throttle spam. */
const lastMoveLoggedAt = new Map<string, number>();

/** Tracks when we last logged an 'updated' event per object, to throttle spam. */
const lastUpdateLoggedAt = new Map<string, number>();

/** Drops throttle bookkeeping for ids that no longer exist. */
function forgetThrottles(ids: Iterable<string>): void {
  for (const id of ids) {
    lastMoveLoggedAt.delete(id);
    lastUpdateLoggedAt.delete(id);
  }
}
const UPDATE_LOG_THROTTLE_MS = 5000;

/**
 * Where the palace document stands.
 *
 * - `loading` — reading from storage; screens show skeletons.
 * - `first-run` — storage was empty; the user is choosing how to start.
 * - `ready` — data is in memory.
 * - `error` — storage could not be read; the user is offered a recovery path.
 */
export type HydrationState = "loading" | "first-run" | "ready" | "error";

/** The serialisable slice of the store. */
interface PalaceState extends PalaceData {
  hydrationState: HydrationState;
  /** Message from a failed hydration, for the recovery screen. */
  hydrationError: string | null;
  /** What had to be repaired to open the stored palace. Empty when clean. */
  repairs: string[];
  /** Bumped when another tab's document replaces this one. */
  documentEpoch: number;
  activeObjectId: string | null;
  commandPaletteOpen: boolean;
  newRoomRequested: boolean;
  /** Undo/redo stacks. Not persisted: history is per session. */
  history: History;
}

interface PalaceActions {
  hydrate: () => Promise<void>;
  /** Takes over the document another tab saved, keeping any unsaved edit. */
  adoptExternalChange: () => Promise<void>;
  /**
   * Leaves the recovery screen for an empty palace, after setting the
   * unreadable document aside. Resolves to `false`, changing nothing, when no
   * copy could be made — unless the caller already has one.
   */
  startOver: (alreadyBackedUp: boolean) => Promise<boolean>;
  /** Resolves the first-run choice: an empty palace or the sample one. */
  completeFirstRun: (choice: "empty" | "sample") => void;

  /** Steps back one change. Returns what was undone, for the toast. */
  undo: () => string | null;
  /** Steps forward again. Returns what was redone. */
  redo: () => string | null;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // Rooms
  createRoom: (
    input: Partial<Omit<Room, "id" | "createdAt" | "updatedAt">>,
  ) => Room;
  updateRoom: (
    id: string,
    patch: Partial<Omit<Room, "id" | "createdAt">>,
  ) => void;
  /**
   * Moves or resizes a room. Returns `false`, changing nothing, when another
   * room is in the way or the position is off the plan.
   *
   * A drag is a step of its own to undo; a run of key presses is one.
   */
  placeRoom: (
    id: string,
    position: RoomPosition,
    by: "drag" | "key",
  ) => boolean;
  deleteRoom: (id: string) => void;

  // Objects
  createObject: (
    input: Partial<Omit<KnowledgeObject, "id" | "createdAt" | "updatedAt">> & {
      roomId: string;
    },
  ) => KnowledgeObject;
  updateObject: (
    id: string,
    patch: Partial<Omit<KnowledgeObject, "id" | "createdAt">>,
  ) => void;
  moveObject: (id: string, position: ObjectPosition) => void;
  deleteObject: (id: string) => void;
  /**
   * Re-inserts a previously deleted object and its connections (for undo).
   * Returns `false` when its room has gone since, and there is nowhere to put it.
   */
  restoreObject: (
    object: KnowledgeObject,
    connections: Connection[],
  ) => boolean;
  togglePin: (id: string) => void;

  // Connections
  addConnection: (
    fromId: string,
    toId: string,
    label?: string,
  ) => Connection | null;
  removeConnection: (id: string) => void;

  // Data lifecycle
  importData: (data: PalaceData) => void;
  exportData: () => PalaceData;
  resetToSample: () => void;
  clearAll: () => void;
  updateSettings: (patch: Partial<PalaceSettings>) => void;

  // UI
  openObject: (id: string) => void;
  closeObject: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  requestNewRoom: () => void;
  clearNewRoomRequest: () => void;
}

export type PalaceStore = PalaceState & PalaceActions;

/** Extracts the persistable {@link PalaceData} from full store state. */
function toPalaceData(state: PalaceState): PalaceData {
  return {
    version: 1,
    rooms: state.rooms,
    objects: state.objects,
    connections: state.connections,
    activity: state.activity,
    settings: state.settings,
  };
}

function makeActivity(
  kind: ActivityKind,
  targetType: TargetType,
  targetId: string,
  targetTitle: string,
): ActivityEvent {
  return { id: uuid(), kind, targetType, targetId, targetTitle, at: nowISO() };
}

/**
 * Whether `theirs` lacks something of `mine` that nobody deleted, or holds an
 * older version of it.
 *
 * A deletion leaves an entry in the activity log. A document that simply lacks
 * a room, or is behind on one, was written by a tab that never knew about it:
 * one still running a build from before saves were checked for conflicts.
 *
 * Work built on ours also carries our newest log entry, which is what gives
 * away a stale tab that has since edited the same record.
 *
 * An undo in the other tab looks the same. That costs an offer nobody needed,
 * which is the cheaper of the two mistakes.
 */
function hasUnexplainedLoss(mine: PalaceData, theirs: PalaceData): boolean {
  const newest = mine.activity.at(0);
  if (newest && !theirs.activity.some(({ id }) => id === newest.id)) {
    // Fifty changes later it has simply dropped off the end of their log.
    const oldest = theirs.activity.at(-1);
    const droppedOff =
      oldest !== undefined &&
      theirs.activity.length >= ACTIVITY_CAP &&
      Date.parse(newest.at) <= Date.parse(oldest.at);
    if (!droppedOff) return true;
  }

  const targetsOf = (kind: ActivityKind) =>
    new Set(
      theirs.activity
        .filter((event) => event.kind === kind)
        .map((event) => event.targetId),
    );
  const deleted = targetsOf("deleted");
  const disconnected = targetsOf("disconnected");
  const rooms = new Map(theirs.rooms.map((room) => [room.id, room]));
  const objects = new Map(theirs.objects.map((object) => [object.id, object]));
  const connections = new Set(theirs.connections.map(({ id }) => id));

  const isBehind = (
    { updatedAt }: { updatedAt: string },
    other: { updatedAt: string },
  ) => Date.parse(updatedAt) > Date.parse(other.updatedAt);

  return (
    mine.rooms.some((room) => {
      const other = rooms.get(room.id);
      return other ? isBehind(room, other) : !deleted.has(room.id);
    }) ||
    mine.objects.some((object) => {
      const other = objects.get(object.id);
      return other
        ? isBehind(object, other)
        : !deleted.has(object.id) && !deleted.has(object.roomId);
    }) ||
    mine.connections.some(
      ({ id, fromId, toId }) =>
        !connections.has(id) &&
        // Without both ends it went with an object, judged above.
        objects.has(fromId) &&
        objects.has(toId) &&
        !disconnected.has(fromId),
    )
  );
}

/** Prepends an event and caps the log at {@link ACTIVITY_CAP}. */
function withActivity(
  activity: ActivityEvent[],
  event: ActivityEvent,
): ActivityEvent[] {
  return [event, ...activity].slice(0, ACTIVITY_CAP);
}

export const usePalaceStore = create<PalaceStore>((set, get) => {
  const persist = () => {
    // What is stored then is a document this tab could not read. It stays until
    // the reader has decided what becomes of it.
    if (get().hydrationState === "error") return;
    persistence.schedule();
  };

  /**
   * Records the palace as it stands, then applies a change.
   *
   * Every mutation goes through this, which is what makes Ctrl+Z cover
   * deleting a *room* — previously the only undo in the app was a four-second
   * toast on deleting a single object, while deleting a room silently took all
   * of its objects and their connections with it.
   */
  const withHistory = <T>(
    label: string,
    coalesceKey: string | null,
    change: () => T,
  ): T => {
    const before = toPalaceData(get());
    const result = change();
    const after = toPalaceData(get());

    // Actions return state untouched when their target is missing, so the
    // collections keep their identity and there is nothing to record.
    const unchanged =
      after.rooms === before.rooms &&
      after.objects === before.objects &&
      after.connections === before.connections &&
      after.settings === before.settings;
    if (unchanged) return result;

    set((state) => ({
      history: pushHistory(state.history, {
        snapshot: before,
        label,
        coalesceKey,
        restoresSettings: after.settings !== before.settings,
      }),
    }));
    return result;
  };

  return {
    // --- Initial state ---
    version: 1,
    rooms: [],
    objects: [],
    connections: [],
    activity: [],
    settings: { ...DEFAULT_SETTINGS },
    hydrationState: "loading",
    hydrationError: null,
    repairs: [],
    documentEpoch: 0,
    activeObjectId: null,
    commandPaletteOpen: false,
    newRoomRequested: false,
    history: EMPTY_HISTORY,

    // --- Undo / redo ---
    canUndo: () => get().history.past.length > 0,
    canRedo: () => get().history.future.length > 0,

    undo: () => {
      const state = get();
      const result = undoHistory(state.history, toPalaceData(state));
      if (!result) return null;
      set({
        ...result.apply,
        history: result.history,
        // The open object may not exist in the restored snapshot.
        activeObjectId: null,
      });
      persist();
      return result.label;
    },

    redo: () => {
      const state = get();
      const result = redoHistory(state.history, toPalaceData(state));
      if (!result) return null;
      set({
        ...result.apply,
        history: result.history,
        activeObjectId: null,
      });
      persist();
      return result.label;
    },

    // --- Lifecycle ---
    hydrate: async () => {
      let result: LoadResult | null;
      try {
        result = await adapter.load();
      } catch (error) {
        // Corrupt or unreadable storage must not leave the app hanging on a
        // spinner forever; the recovery screen offers a way out.
        set({
          hydrationState: "error",
          hydrationError:
            error instanceof Error ? error.message : String(error),
        });
        return;
      }

      if (!result) {
        // Nothing stored yet. The user picks how to start rather than being
        // silently handed someone else's sample content.
        set({ hydrationState: "first-run", hydrationError: null });
        return;
      }

      set({
        ...result.data,
        settings: normalizeSettings(result.data.settings),
        hydrationState: "ready",
        hydrationError: null,
        repairs: result.repairs,
      });
      // The original is already set aside. Writing the repaired document now
      // keeps the next visit from repairing it, and reporting it, again.
      if (result.repairs.length > 0) persist();
    },

    adoptExternalChange: async () => {
      let result: LoadResult | null;
      try {
        result = await adapter.load();
      } catch (error) {
        // `load` has seen the document, so nothing else would stop a queued
        // save from replacing it. This tab's own version is kept as well: it
        // may be the only one left that can be read.
        if (get().hydrationState === "ready") {
          persistence.hold(flushPendingEdits);
          void adapter.keepCopy(toPalaceData(get()));
        }
        persistence.cancel();
        set({
          hydrationState: "error",
          hydrationError:
            error instanceof Error ? error.message : String(error),
        });
        return;
      }

      // Cleared elsewhere. A tab still deciding how to start stays there.
      if (!result && get().hydrationState !== "ready") return;
      const theirs: PalaceData = result?.data ?? {
        version: 1,
        rooms: [],
        objects: [],
        connections: [],
        activity: [],
        settings: { ...DEFAULT_SETTINGS },
      };

      // An open editor keeps its draft and writes it on top of the new
      // document — unless the object is not in it, and there is no "on top".
      const openId = get().activeObjectId;
      if (openId && !theirs.objects.some((object) => object.id === openId)) {
        // Held back: a hidden page writes at once, and that would replace the
        // document just read with one the reader has not chosen.
        persistence.hold(flushPendingEdits);
      }

      const mine = toPalaceData(get());
      const { status } = useSaveStatus.getState();
      const wouldLose =
        get().hydrationState === "ready" &&
        (status === "pending" ||
          status === "error" ||
          hasUnexplainedLoss(mine, theirs));
      persistence.cancel();
      // The offer below lives in memory, and a hidden page may never be shown
      // again.
      if (wouldLose && document.visibilityState === "hidden") {
        void adapter.keepCopy(mine);
      }

      set((state) => ({
        ...theirs,
        settings: normalizeSettings(theirs.settings),
        hydrationState: "ready",
        hydrationError: null,
        repairs: result?.repairs ?? [],
        documentEpoch: state.documentEpoch + 1,
        activeObjectId: theirs.objects.some(
          (object) => object.id === state.activeObjectId,
        )
          ? state.activeObjectId
          : null,
        // Older snapshots predate the other tab's work, and undoing to one
        // would erase it without a word. Only a deliberate choice may do that.
        history: wouldLose
          ? pushHistory(EMPTY_HISTORY, {
              snapshot: mine,
              label: "switched to the other tab's version",
              coalesceKey: null,
              restoresSettings: true,
            })
          : EMPTY_HISTORY,
      }));
      useSaveStatus.getState().setStatus("saved", Date.now());

      if (wouldLose) {
        toast({
          message:
            "This palace was changed in another tab, and that version is shown here.",
          duration: Number.POSITIVE_INFINITY,
          action: {
            label: "Use mine instead",
            // Not `undo()`: by the time this is pressed there may be newer
            // steps on top of the one recorded above.
            onClick: () => get().importData(mine),
          },
        });
      }
    },

    startOver: async (alreadyBackedUp) => {
      if (!(await adapter.setAside()) && !alreadyBackedUp) return false;
      await adapter.clear();
      get().completeFirstRun("empty");
      return true;
    },

    completeFirstRun: (choice) => {
      const seed =
        choice === "sample"
          ? createSeedData()
          : {
              rooms: [],
              objects: [],
              connections: [],
              activity: [],
              settings: { ...DEFAULT_SETTINGS },
            };
      set({
        version: 1,
        rooms: seed.rooms,
        objects: seed.objects,
        connections: seed.connections,
        activity: seed.activity,
        settings: normalizeSettings(seed.settings),
        hydrationState: "ready",
        hydrationError: null,
      });
      persist();
    },

    // --- Rooms ---
    createRoom: (input) =>
      withHistory(`created a room`, null, () => {
        const timestamp = nowISO();
        const room: Room = {
          id: uuid(),
          name: input.name ?? "Untitled Room",
          description: input.description ?? "",
          icon: input.icon ?? "DoorOpen",
          palette: input.palette ?? "brass",
          position: input.position ?? { x: 0, y: 0, w: 3, h: 3 },
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        set((state) => ({
          rooms: [...state.rooms, room],
          activity: withActivity(
            state.activity,
            makeActivity("created", "room", room.id, room.name),
          ),
        }));
        persist();
        return room;
      }),

    updateRoom: (id, patch) =>
      withHistory(`edited a room`, `room:${id}`, () => {
        set((state) => {
          const existing = state.rooms.find((room) => room.id === id);
          if (!existing) return state;
          const updated: Room = {
            ...existing,
            ...patch,
            id,
            updatedAt: nowISO(),
          };
          return {
            rooms: state.rooms.map((room) => (room.id === id ? updated : room)),
            activity: withActivity(
              state.activity,
              makeActivity("updated", "room", id, updated.name),
            ),
          };
        });
        persist();
      }),

    placeRoom: (id, position, by) => {
      const { rooms } = get();
      const room = rooms.find((candidate) => candidate.id === id);
      if (!room || !canPlace(rooms, room, position)) return false;
      if (samePosition(room.position, position)) return true;

      const resized =
        room.position.w !== position.w || room.position.h !== position.h;
      withHistory(
        resized ? `resized a room` : `moved a room`,
        by === "key" ? `place:${id}` : null,
        () => {
          const now = Date.now();
          const loggedAt = resized ? lastUpdateLoggedAt : lastMoveLoggedAt;
          const last = loggedAt.get(id) ?? 0;
          const shouldLog = now - last >= MOVE_LOG_THROTTLE_MS;
          if (shouldLog) loggedAt.set(id, now);

          const { x, y, w, h } = position;
          set((state) => ({
            rooms: state.rooms.map((candidate) =>
              candidate.id === id
                ? {
                    ...candidate,
                    position: { x, y, w, h },
                    updatedAt: nowISO(),
                  }
                : candidate,
            ),
            activity: shouldLog
              ? withActivity(
                  state.activity,
                  makeActivity(
                    resized ? "updated" : "moved",
                    "room",
                    id,
                    room.name,
                  ),
                )
              : state.activity,
          }));
          persist();
        },
      );
      return true;
    },

    deleteRoom: (id) =>
      withHistory(`deleted a room`, null, () => {
        set((state) => {
          const room = state.rooms.find((candidate) => candidate.id === id);
          if (!room) return state;
          const doomedObjectIds = new Set(
            state.objects
              .filter((object) => object.roomId === id)
              .map((o) => o.id),
          );
          forgetThrottles([id, ...doomedObjectIds]);
          return {
            rooms: state.rooms.filter((candidate) => candidate.id !== id),
            objects: state.objects.filter((object) => object.roomId !== id),
            connections: state.connections.filter(
              (connection) =>
                !doomedObjectIds.has(connection.fromId) &&
                !doomedObjectIds.has(connection.toId),
            ),
            activity: withActivity(
              state.activity,
              makeActivity("deleted", "room", id, room.name),
            ),
          };
        });
        persist();
      }),

    // --- Objects ---
    createObject: (input) =>
      withHistory(`added an object`, null, () => {
        const timestamp = nowISO();
        const object: KnowledgeObject = {
          id: uuid(),
          roomId: input.roomId,
          type: input.type ?? "note",
          title: input.title ?? "Untitled",
          content: input.content ?? "",
          url: input.url,
          fileName: input.fileName,
          tags: input.tags ?? [],
          position: input.position ?? { x: 50, y: 50 },
          pinned: input.pinned,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        set((state) => ({
          objects: [...state.objects, object],
          activity: withActivity(
            state.activity,
            makeActivity("created", "object", object.id, object.title),
          ),
        }));
        persist();
        return object;
      }),

    updateObject: (id, patch) =>
      withHistory(`edited an object`, `object:${id}`, () => {
        const now = Date.now();
        const shouldLog =
          now - (lastUpdateLoggedAt.get(id) ?? 0) >= UPDATE_LOG_THROTTLE_MS;
        set((state) => {
          const existing = state.objects.find((object) => object.id === id);
          if (!existing) return state;
          const updated: KnowledgeObject = {
            ...existing,
            ...patch,
            id,
            updatedAt: nowISO(),
          };
          return {
            objects: state.objects.map((object) =>
              object.id === id ? updated : object,
            ),
            activity: shouldLog
              ? withActivity(
                  state.activity,
                  makeActivity("updated", "object", id, updated.title),
                )
              : state.activity,
          };
        });
        if (shouldLog) lastUpdateLoggedAt.set(id, now);
        persist();
      }),

    moveObject: (id, position) =>
      withHistory(`moved an object`, `move:${id}`, () => {
        const object = get().objects.find((candidate) => candidate.id === id);
        if (!object) return;

        const now = Date.now();
        const last = lastMoveLoggedAt.get(id) ?? 0;
        const shouldLog = now - last >= MOVE_LOG_THROTTLE_MS;
        if (shouldLog) lastMoveLoggedAt.set(id, now);

        set((state) => ({
          objects: state.objects.map((candidate) =>
            candidate.id === id
              ? { ...candidate, position: { ...position }, updatedAt: nowISO() }
              : candidate,
          ),
          activity: shouldLog
            ? withActivity(
                state.activity,
                makeActivity("moved", "object", id, object.title),
              )
            : state.activity,
        }));
        persist();
      }),

    deleteObject: (id) =>
      withHistory(`deleted an object`, null, () => {
        set((state) => {
          const object = state.objects.find((candidate) => candidate.id === id);
          if (!object) return state;
          forgetThrottles([id]);
          return {
            objects: state.objects.filter((candidate) => candidate.id !== id),
            connections: state.connections.filter(
              (connection) =>
                connection.fromId !== id && connection.toId !== id,
            ),
            activeObjectId:
              state.activeObjectId === id ? null : state.activeObjectId,
            activity: withActivity(
              state.activity,
              makeActivity("deleted", "object", id, object.title),
            ),
          };
        });
        persist();
      }),

    restoreObject: (object, connections) => {
      if (!get().rooms.some((room) => room.id === object.roomId)) return false;
      withHistory(`restored an object`, null, () => {
        set((state) => {
          if (state.objects.some((candidate) => candidate.id === object.id)) {
            return state;
          }
          const objects = [...state.objects, object];
          const objectIds = new Set(objects.map((candidate) => candidate.id));
          const existingConnectionIds = new Set(
            state.connections.map((connection) => connection.id),
          );
          const restoredConnections = connections.filter(
            (connection) =>
              !existingConnectionIds.has(connection.id) &&
              objectIds.has(connection.fromId) &&
              objectIds.has(connection.toId),
          );
          return {
            objects,
            connections: [...state.connections, ...restoredConnections],
            activity: withActivity(
              state.activity,
              makeActivity("created", "object", object.id, object.title),
            ),
          };
        });
        persist();
      });
      return true;
    },

    togglePin: (id) =>
      withHistory(`pinned an object`, null, () => {
        set((state) => {
          const existing = state.objects.find((object) => object.id === id);
          if (!existing) return state;
          const updated: KnowledgeObject = {
            ...existing,
            pinned: !existing.pinned,
            updatedAt: nowISO(),
          };
          return {
            objects: state.objects.map((object) =>
              object.id === id ? updated : object,
            ),
            activity: withActivity(
              state.activity,
              makeActivity("updated", "object", id, updated.title),
            ),
          };
        });
        persist();
      }),

    // --- Connections ---
    addConnection: (fromId, toId, label) =>
      withHistory(`added a connection`, null, () => {
        if (fromId === toId) return null;
        const state = get();
        const exists = state.connections.some(
          (connection) =>
            (connection.fromId === fromId && connection.toId === toId) ||
            (connection.fromId === toId && connection.toId === fromId),
        );
        if (exists) return null;

        const connection: Connection = { id: uuid(), fromId, toId };
        if (label) connection.label = label;
        const source = state.objects.find((object) => object.id === fromId);

        set((current) => ({
          connections: [...current.connections, connection],
          activity: withActivity(
            current.activity,
            makeActivity(
              "connected",
              "object",
              fromId,
              source?.title ?? "Connection",
            ),
          ),
        }));
        persist();
        return connection;
      }),

    removeConnection: (id) =>
      withHistory(`removed a connection`, null, () => {
        set((state) => {
          const connection = state.connections.find(
            (candidate) => candidate.id === id,
          );
          if (!connection) return state;
          const source = state.objects.find(
            (object) => object.id === connection.fromId,
          );
          return {
            connections: state.connections.filter(
              (candidate) => candidate.id !== id,
            ),
            activity: withActivity(
              state.activity,
              makeActivity(
                "disconnected",
                "object",
                connection.fromId,
                source?.title ?? "Connection",
              ),
            ),
          };
        });
        persist();
      }),

    // --- Data lifecycle ---
    importData: (data) =>
      withHistory(`imported a palace`, null, () => {
        set({
          version: 1,
          rooms: data.rooms,
          objects: data.objects,
          connections: data.connections,
          activity: data.activity,
          settings: normalizeSettings(data.settings),
          hydrationState: "ready",
          hydrationError: null,
          activeObjectId: null,
        });
        persist();
      }),

    exportData: () => toPalaceData(get()),

    resetToSample: () =>
      withHistory(`reset to the sample palace`, null, () => {
        const seed = createSeedData();
        set({
          version: 1,
          rooms: seed.rooms,
          objects: seed.objects,
          connections: seed.connections,
          activity: seed.activity,
          settings: seed.settings,
          hydrationState: "ready",
          hydrationError: null,
          activeObjectId: null,
        });
        persist();
      }),

    clearAll: () =>
      withHistory(`cleared the palace`, null, () => {
        lastMoveLoggedAt.clear();
        lastUpdateLoggedAt.clear();
        set({
          version: 1,
          rooms: [],
          objects: [],
          connections: [],
          activity: [],
          settings: { ...DEFAULT_SETTINGS },
          hydrationState: "ready",
          hydrationError: null,
          activeObjectId: null,
          commandPaletteOpen: false,
          newRoomRequested: false,
        });
        // A write still queued would recreate the entry being removed.
        persistence.cancel();
        useSaveStatus.getState().setStatus("idle");
        void adapter.clear();
      }),

    updateSettings: (patch) => {
      set((state) => ({ settings: { ...state.settings, ...patch } }));
      persist();
    },

    // --- UI ---
    openObject: (id) => set({ activeObjectId: id }),
    closeObject: () => set({ activeObjectId: null }),
    setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
    requestNewRoom: () => set({ newRoomRequested: true }),
    clearNewRoomRequest: () => set({ newRoomRequested: false }),
  };
});

/** Follows saves made by other tabs. Returns an unsubscribe. */
export function followOtherTabs(): () => void {
  return adapter.subscribe(
    () => void usePalaceStore.getState().adoptExternalChange(),
  );
}
