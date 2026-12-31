import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followOtherTabs, usePalaceStore } from "@/lib/store";
import { useSaveStatus } from "@/lib/persistence";
import { EMPTY_HISTORY } from "@/lib/history";
import { isOnPlan, MAX_GRID_ROWS } from "@/lib/layout";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { useToastStore } from "@/lib/toast-store";
import {
  BACKUP_KEY,
  backupKeys,
  LocalStorageAdapter,
  salvagePalaceData,
  STORAGE_KEY,
} from "@/lib/storage/local-storage";
import {
  StorageConflictError,
  StorageUnavailableError,
} from "@/lib/storage/errors";
import type { PalaceData } from "@/lib/types";
import {
  makeActivity,
  makeConnection,
  makeObject,
  makePalaceData,
  makeRoom,
} from "../factories";

const store = () => usePalaceStore.getState();
const stored = () =>
  JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as PalaceData;
const put = (data: unknown) =>
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
const settle = () => vi.advanceTimersByTimeAsync(400);

/** What another tab's save looks like from here. */
async function saveFromAnotherTab(data: PalaceData) {
  put(data);
  window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  useToastStore.setState({ toasts: [] });
  useSaveStatus.setState({ status: "idle", lastSavedAt: null, failure: null });
  usePalaceStore.setState({
    ...makePalaceData(),
    hydrationState: "loading",
    hydrationError: null,
    repairs: [],
    activeObjectId: null,
    history: EMPTY_HISTORY,
  });
});

afterEach(async () => {
  await settle();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("two tabs on one palace", () => {
  const room = makeRoom({ name: "Shared" });
  let stopFollowing = () => {};

  beforeEach(async () => {
    put(makePalaceData({ rooms: [room] }));
    await store().hydrate();
  });
  afterEach(() => {
    stopFollowing();
    stopFollowing = () => {};
  });

  it("shows what the other tab saved", async () => {
    stopFollowing = followOtherTabs();
    await saveFromAnotherTab(
      makePalaceData({
        rooms: [room],
        objects: [makeObject({ roomId: room.id, title: "From tab A" })],
      }),
    );
    expect(store().objects.map((o) => o.title)).toEqual(["From tab A"]);
    expect(useToastStore.getState().toasts).toEqual([]);
  });

  it("does not erase the other tab's note when only this tab's theme changes", async () => {
    // No `storage` event: a frozen tab never receives it.
    put(
      makePalaceData({
        rooms: [room],
        objects: [makeObject({ roomId: room.id, title: "From tab A" })],
      }),
    );
    store().updateSettings({ theme: "parchment" });
    await settle();

    expect(stored().objects.map((o) => o.title)).toEqual(["From tab A"]);
    expect(store().objects.map((o) => o.title)).toEqual(["From tab A"]);
  });

  it("offers this tab's version back after a conflict", async () => {
    put(makePalaceData({ rooms: [makeRoom({ name: "Theirs" })] }));
    store().createRoom({ name: "Mine" });
    await settle();
    expect(store().rooms.map((r) => r.name)).toEqual(["Theirs"]);

    const [notice] = useToastStore.getState().toasts;
    notice.action?.onClick();
    await settle();
    expect(stored().rooms.map((r) => r.name)).toEqual(["Shared", "Mine"]);
  });

  it("cannot undo back past the other tab's work", async () => {
    stopFollowing = followOtherTabs();
    store().createRoom({ name: "Mine" });
    await settle();
    const shared = stored();
    await saveFromAnotherTab({
      ...shared,
      rooms: [...shared.rooms, makeRoom()],
    });

    expect(store().undo()).toBeNull();
    expect(store().rooms).toHaveLength(3);
  });

  it("offers back work that a stale tab wrote over", async () => {
    // A tab still on a build that saves without looking.
    stopFollowing = followOtherTabs();
    store().createObject({ roomId: room.id, title: "Fresh work" });
    await settle();
    await saveFromAnotherTab(makePalaceData({ rooms: [room] }));
    expect(store().objects).toEqual([]);

    expect(useToastStore.getState().toasts).toHaveLength(1);
    store().undo();
    expect(store().objects.map((o) => o.title)).toEqual(["Fresh work"]);
  });

  it("offers back an edit that a stale tab reverted", async () => {
    stopFollowing = followOtherTabs();
    const note = makeObject({ roomId: room.id, content: "old" });
    const before = makePalaceData({ rooms: [room], objects: [note] });
    put(before);
    await store().hydrate();
    store().updateObject(note.id, { content: "an hour of writing" });
    await settle();

    await saveFromAnotherTab({
      ...before,
      settings: { ...before.settings, theme: "parchment" },
    });

    expect(store().objects[0].content).toBe("old");
    expect(useToastStore.getState().toasts).toHaveLength(1);
    store().undo();
    expect(store().objects[0].content).toBe("an hour of writing");
  });

  it("offers back an edit when a stale tab then edits the same note", async () => {
    stopFollowing = followOtherTabs();
    const note = makeObject({ roomId: room.id, content: "old" });
    const before = makePalaceData({ rooms: [room], objects: [note] });
    put(before);
    await store().hydrate();
    store().updateObject(note.id, { content: "an hour of writing" });
    await settle();

    await saveFromAnotherTab({
      ...before,
      objects: [{ ...note, pinned: true, updatedAt: new Date().toISOString() }],
      activity: [makeActivity({ targetId: note.id })],
    });

    expect(useToastStore.getState().toasts).toHaveLength(1);
    store().undo();
    expect(store().objects[0].content).toBe("an hour of writing");
  });

  it("keeps both originals when the other tab repaired one in between", async () => {
    stopFollowing = followOtherTabs();
    const damaged = (mark: string) =>
      ({
        ...makePalaceData({ rooms: [room] }),
        activity: [{ kind: "future", mark }],
      }) as unknown as PalaceData;
    await saveFromAnotherTab(damaged("first"));
    await saveFromAnotherTab(makePalaceData({ rooms: [room] }));
    await saveFromAnotherTab(damaged("second"));

    const copies = backupKeys().map((key) => window.localStorage.getItem(key));
    expect(copies).toHaveLength(2);
    expect(copies[0]).toContain("first");
    expect(copies[1]).toContain("second");
  });

  it("offers back a connection that a stale tab never knew about", async () => {
    stopFollowing = followOtherTabs();
    const [a, b] = [
      makeObject({ roomId: room.id }),
      makeObject({ roomId: room.id }),
    ];
    const before = makePalaceData({ rooms: [room], objects: [a, b] });
    put(before);
    await store().hydrate();
    store().addConnection(a.id, b.id);
    await settle();
    const linked = stored();

    await saveFromAnotherTab({ ...linked, connections: [], activity: [] });
    expect(useToastStore.getState().toasts).toHaveLength(1);
    store().undo();
    expect(store().connections).toHaveLength(1);
  });

  it("keeps one copy, not one per save, while following unreadable entries", async () => {
    stopFollowing = followOtherTabs();
    window.localStorage.setItem(BACKUP_KEY, "an earlier copy");
    for (let i = 0; i < 5; i += 1) {
      const data = makePalaceData({ rooms: [room] });
      await saveFromAnotherTab({
        ...data,
        activity: [{ kind: "future", i }],
      } as unknown as PalaceData);
    }

    const copies = backupKeys().map((key) => window.localStorage.getItem(key));
    expect(copies).toHaveLength(2);
    expect(copies[0]).toBe("an earlier copy");
    expect(copies[1]).toContain('"i":4');
  });

  it("never saves over a document it could not read", async () => {
    stopFollowing = followOtherTabs();
    store().createRoom({ name: "Mine" });
    window.localStorage.setItem(STORAGE_KEY, "{ from a newer build");
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await settle();
    // Something behind the recovery screen that is still open.
    store().updateRoom(room.id, { name: "Late" });
    await settle();

    expect(store().hydrationState).toBe("error");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(
      "{ from a newer build",
    );
    expect(
      backupKeys().some((key) =>
        window.localStorage.getItem(key)!.includes('"Mine"'),
      ),
    ).toBe(true);
  });

  it("does not take fifty changes in the other tab for lost work", async () => {
    stopFollowing = followOtherTabs();
    store().updateRoom(room.id, { name: "Before" });
    await settle();
    const later = (minutes: number) =>
      new Date(Date.now() + minutes * 60_000).toISOString();
    await saveFromAnotherTab({
      ...stored(),
      rooms: [{ ...store().rooms[0], updatedAt: later(60) }],
      activity: Array.from({ length: 50 }, (_, i) =>
        makeActivity({ at: later(60 - i) }),
      ),
    });
    expect(useToastStore.getState().toasts).toEqual([]);
  });

  it("takes a real deletion in the other tab without comment", async () => {
    stopFollowing = followOtherTabs();
    await saveFromAnotherTab(
      makePalaceData({
        activity: [
          makeActivity({
            kind: "deleted",
            targetType: "room",
            targetId: room.id,
          }),
        ],
      }),
    );
    expect(store().rooms).toEqual([]);
    expect(useToastStore.getState().toasts).toEqual([]);
  });

  it("ignores a late event about a document it has already taken", async () => {
    stopFollowing = followOtherTabs();
    put(makePalaceData({ rooms: [makeRoom({ name: "Theirs" })] }));
    store().createRoom({ name: "Mine" });
    await settle();
    expect(store().canUndo()).toBe(true);

    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await vi.advanceTimersByTimeAsync(0);
    expect(store().canUndo()).toBe(true);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it("keeps a copy of an edit that conflicts while the page is closing", async () => {
    put(makePalaceData({ rooms: [makeRoom({ name: "Theirs" })] }));
    store().createRoom({ name: "Last thing I did" });
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(window.localStorage.getItem(BACKUP_KEY)).toContain(
      "Last thing I did",
    );
    expect(stored().rooms.map((r) => r.name)).toEqual(["Theirs"]);
    // Otherwise the next test would start on a page that is going away.
    window.dispatchEvent(new Event("pageshow"));
  });

  it("leaves the first-run screen when another tab has made the choice", async () => {
    window.localStorage.clear();
    usePalaceStore.setState({ hydrationState: "loading" });
    await store().hydrate();
    expect(store().hydrationState).toBe("first-run");

    stopFollowing = followOtherTabs();
    await saveFromAnotherTab(makePalaceData({ rooms: [room] }));
    expect(store().hydrationState).toBe("ready");
    expect(store().rooms).toHaveLength(1);
  });

  it("keeps saving normally when nobody else has written", async () => {
    store().createRoom({ name: "One" });
    await settle();
    store().createRoom({ name: "Two" });
    await settle();
    expect(stored().rooms.map((r) => r.name)).toEqual(["Shared", "One", "Two"]);
  });
});

describe("a damaged palace", () => {
  it("opens everything readable when one activity entry is not", async () => {
    const room = makeRoom();
    const damaged = {
      ...makePalaceData({
        rooms: [room],
        objects: [makeObject({ roomId: room.id })],
      }),
      activity: [makeActivity(), { ...makeActivity(), kind: "teleported" }],
    };
    put(damaged);

    await store().hydrate();
    expect(store().hydrationState).toBe("ready");
    expect(store().objects).toHaveLength(1);
    expect(store().activity).toHaveLength(1);
    expect(store().repairs).toHaveLength(1);
  });

  it("keeps the original before the repaired one replaces it", async () => {
    const raw = JSON.stringify({
      ...makePalaceData({ rooms: [makeRoom()] }),
      activity: "gone",
    });
    window.localStorage.setItem(STORAGE_KEY, raw);

    await store().hydrate();
    await settle();
    expect(window.localStorage.getItem(BACKUP_KEY)).toBe(raw);
    expect(stored().activity).toEqual([]);
  });

  it.each([
    ["twelve rows tall", { x: 0, y: 0, w: 3, h: 12 }],
    ["between two columns", { x: 4.5, y: 0, w: 2, h: 2 }],
    ["past the last column", { x: 11, y: 0, w: 4, h: 2 }],
  ])("puts a room %s back on the grid, once", async (_, position) => {
    const raw = JSON.stringify(
      makePalaceData({ rooms: [makeRoom({ position })] }),
    );
    window.localStorage.setItem(STORAGE_KEY, raw);

    await store().hydrate();
    await settle();
    expect(store().repairs).toHaveLength(1);
    expect(isOnPlan(stored().rooms[0].position)).toBe(true);
    expect(backupKeys().map((key) => localStorage.getItem(key))).toEqual([raw]);

    await store().hydrate();
    expect(store().repairs).toEqual([]);
  });

  it("neither reports nor rewrites a sound palace, crowded or not", async () => {
    const position = { x: 0, y: MAX_GRID_ROWS - 8, w: 12, h: 8 };
    const raw = JSON.stringify(
      makePalaceData({
        rooms: [makeRoom({ position }), makeRoom({ position })],
      }),
    );
    window.localStorage.setItem(STORAGE_KEY, raw);

    await store().hydrate();
    await settle();
    expect(store().repairs).toEqual([]);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    expect(backupKeys()).toEqual([]);
  });

  it("separates two objects that share an id, which would go together", async () => {
    const room = makeRoom();
    const twin = makeObject({ roomId: room.id, title: "One" });
    put(
      makePalaceData({
        rooms: [room],
        objects: [twin, { ...twin, title: "Two" }],
      }),
    );
    await store().hydrate();
    expect(backupKeys()).toHaveLength(1);
    store().deleteObject(store().objects[0].id);
    expect(store().objects.map(({ title }) => title)).toEqual(["Two"]);
  });

  it("refuses to open a palace it could not first copy", async () => {
    const raw = JSON.stringify({
      ...makePalaceData({ rooms: [makeRoom()] }),
      activity: "gone",
    });
    window.localStorage.setItem(STORAGE_KEY, raw);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    await store().hydrate();
    expect(store().hydrationState).toBe("error");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("keeps the note itself when only its details are unreadable", () => {
    const room = makeRoom();
    const note = makeObject({ roomId: room.id, content: "Irreplaceable" });
    const result = salvagePalaceData({
      ...makePalaceData({ rooms: [room] }),
      objects: [{ ...note, type: "hologram", createdAt: 5 }],
    });
    expect(result!.data.objects[0]).toMatchObject({
      id: note.id,
      type: "note",
      content: "Irreplaceable",
    });
    expect(result!.repairs).toHaveLength(1);
  });

  it("still refuses something that is not a palace", () => {
    expect(salvagePalaceData({ version: 1 })).toBeNull();
    expect(salvagePalaceData({ ...makePalaceData(), version: 2 })).toBeNull();
    expect(salvagePalaceData([])).toBeNull();
  });
});

describe("starting over from the recovery screen", () => {
  beforeEach(async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    await store().hydrate();
  });

  it("sets the unreadable entry aside before replacing it", async () => {
    expect(await store().startOver(false)).toBe(true);
    await settle();
    expect(store().hydrationState).toBe("ready");
    expect(window.localStorage.getItem(BACKUP_KEY)).toBe("{not json");
    expect(stored().rooms).toEqual([]);
  });

  it("never overwrites an earlier copy", async () => {
    await store().startOver(false);
    await settle();
    window.localStorage.setItem(STORAGE_KEY, "{broken again");
    await store().hydrate();
    await store().startOver(false);

    const [first, second] = backupKeys();
    expect(window.localStorage.getItem(first)).toBe("{not json");
    expect(window.localStorage.getItem(second)).toBe("{broken again");
  });

  it("changes nothing when no copy could be made", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(await store().startOver(false)).toBe(false);
    expect(store().hydrationState).toBe("error");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("{not json");
  });
});

describe("a browser that blocks storage", () => {
  it("does not claim to have saved", async () => {
    store().completeFirstRun("empty");
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    await settle();
    expect(useSaveStatus.getState()).toMatchObject({
      status: "error",
      failure: "unavailable",
    });
    await expect(
      new LocalStorageAdapter().save(makePalaceData()),
    ).rejects.toBeInstanceOf(StorageUnavailableError);
  });
});

describe("adapter conflicts", () => {
  it("rejects a save over a document it has not seen, and writes nothing", async () => {
    const mine = new LocalStorageAdapter();
    const theirs = new LocalStorageAdapter();
    await mine.save(makePalaceData());
    await theirs.load();
    await theirs.save(makePalaceData({ rooms: [makeRoom()] }));

    await expect(mine.save(makePalaceData())).rejects.toBeInstanceOf(
      StorageConflictError,
    );
    expect(stored().rooms).toHaveLength(1);
  });
});

describe("undo and what it leaves alone", () => {
  beforeEach(() => usePalaceStore.setState({ hydrationState: "ready" }));

  it("keeps preferences changed since the undone step", () => {
    store().createRoom({ name: "Oops" });
    store().updateSettings({ theme: "parchment", textSize: "large" });

    store().undo();
    expect(store().rooms).toEqual([]);
    expect(store().settings).toMatchObject({
      theme: "parchment",
      textSize: "large",
    });
    store().redo();
    expect(store().rooms).toHaveLength(1);
    expect(store().settings.theme).toBe("parchment");
  });

  it("brings the preferences back when undoing a clear", async () => {
    store().createRoom({ name: "First" });
    store().createRoom({ name: "Last edit" });
    store().updateSettings({ accent: "sage" });

    store().clearAll();
    await settle();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(store().settings).toEqual(DEFAULT_SETTINGS);

    store().undo();
    expect(store().rooms.map((r) => r.name)).toEqual(["First", "Last edit"]);
    expect(store().settings.accent).toBe("sage");
  });
});

describe("restoring a deleted object", () => {
  beforeEach(() => usePalaceStore.setState({ hydrationState: "ready" }));

  it("refuses when its room has gone since", () => {
    const room = store().createRoom({});
    const object = store().createObject({ roomId: room.id });
    store().deleteObject(object.id);
    store().deleteRoom(room.id);

    expect(store().restoreObject(object, [])).toBe(false);
    expect(store().objects).toEqual([]);
  });

  it("leaves out connections whose other end has gone", () => {
    const room = store().createRoom({});
    const a = store().createObject({ roomId: room.id });
    const link = makeConnection({ fromId: a.id, toId: "long-gone" });
    store().deleteObject(a.id);

    expect(store().restoreObject(a, [link])).toBe(true);
    expect(store().objects).toHaveLength(1);
    expect(store().connections).toEqual([]);
  });
});

describe("repairing connections", () => {
  it("gives two connections sharing an id separate ones", () => {
    const room = makeRoom();
    const [a, b, c] = [0, 1, 2].map(() => makeObject({ roomId: room.id }));
    const { data } = salvagePalaceData(
      makePalaceData({
        rooms: [room],
        objects: [a, b, c],
        connections: [
          { id: "same", fromId: a.id, toId: b.id },
          { id: "same", fromId: b.id, toId: c.id },
        ],
      }),
    )!;
    expect(new Set(data.connections.map((link) => link.id)).size).toBe(2);
  });
});
