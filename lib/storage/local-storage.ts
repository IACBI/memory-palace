import {
  ACTIVITY_KINDS,
  OBJECT_TYPE_KEYS,
  PALETTE_KEYS,
  TARGET_TYPES,
  type ActivityEvent,
  type Connection,
  type KnowledgeObject,
  type PalaceData,
  type PalaceSettings,
  type Room,
} from "@/lib/types";
import { normalizeSettings } from "@/lib/settings";
import { isOnPlan } from "@/lib/layout";
import { FALLBACK_ROOM_ICON, isRoomIconName } from "@/lib/icon-set";
import {
  CorruptPalaceError,
  isQuotaError,
  StorageConflictError,
  StorageQuotaError,
  StorageUnavailableError,
} from "./errors";
import { repairPalaceData } from "./repair";
import type { LoadResult, StorageAdapter } from "./adapter";

/** The localStorage key under which the palace document is stored. */
export const STORAGE_KEY = "memory-palace-data:v1";

/**
 * Where the original goes when a document has to be repaired or replaced. More
 * than one gets a numbered key: an earlier copy may be the only one of a palace
 * that was never recovered, so it is not the app's to overwrite.
 */
export const BACKUP_KEY = `${STORAGE_KEY}:backup`;

/** The keys of every copy kept so far, oldest first. */
export function backupKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(BACKUP_KEY)) keys.push(key);
    }
  } catch {
    return [];
  }
  return keys.sort((a, b) => backupNumber(a) - backupNumber(b));
}

function backupNumber(key: string): number {
  return Number(key.slice(BACKUP_KEY.length + 1)) || 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isOneOf<T extends readonly string[]>(
  value: unknown,
  options: T,
): value is T[number] {
  return isString(value) && (options as readonly string[]).includes(value);
}

function hasUniqueIds(items: readonly { id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

function validateRoom(value: unknown): Room | null {
  if (!isRecord(value)) return null;
  const pos = value.position;
  if (!isRecord(pos)) return null;
  if (
    !isNumber(pos.x) ||
    !isNumber(pos.y) ||
    !isNumber(pos.w) ||
    !isNumber(pos.h)
  ) {
    return null;
  }
  if (
    !isString(value.id) ||
    !isString(value.name) ||
    !isString(value.description) ||
    !isString(value.icon) ||
    !isOneOf(value.palette, PALETTE_KEYS) ||
    !isString(value.createdAt) ||
    !isString(value.updatedAt)
  ) {
    return null;
  }
  return {
    id: value.id,
    name: value.name,
    description: value.description,
    // An icon name this build does not ship is coerced rather than rejected:
    // a palette exported from a newer version should still import.
    icon: isRoomIconName(value.icon) ? value.icon : FALLBACK_ROOM_ICON,
    palette: value.palette,
    position: { x: pos.x, y: pos.y, w: pos.w, h: pos.h },
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function validateObject(value: unknown): KnowledgeObject | null {
  if (!isRecord(value)) return null;
  const pos = value.position;
  if (!isRecord(pos) || !isNumber(pos.x) || !isNumber(pos.y)) return null;
  if (!Array.isArray(value.tags) || !value.tags.every(isString)) return null;
  if (
    !isString(value.id) ||
    !isString(value.roomId) ||
    !isOneOf(value.type, OBJECT_TYPE_KEYS) ||
    !isString(value.title) ||
    !isString(value.content) ||
    !isString(value.createdAt) ||
    !isString(value.updatedAt)
  ) {
    return null;
  }
  if (value.url !== undefined && !isString(value.url)) return null;
  if (value.fileName !== undefined && !isString(value.fileName)) return null;
  if (value.pinned !== undefined && typeof value.pinned !== "boolean")
    return null;

  const object: KnowledgeObject = {
    id: value.id,
    roomId: value.roomId,
    type: value.type,
    title: value.title,
    content: value.content,
    tags: [...(value.tags as string[])],
    position: { x: pos.x, y: pos.y },
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
  if (isString(value.url)) object.url = value.url;
  if (isString(value.fileName)) object.fileName = value.fileName;
  if (typeof value.pinned === "boolean") object.pinned = value.pinned;
  return object;
}

function validateConnection(value: unknown): Connection | null {
  if (!isRecord(value)) return null;
  if (!isString(value.id) || !isString(value.fromId) || !isString(value.toId)) {
    return null;
  }
  if (value.label !== undefined && !isString(value.label)) return null;
  const connection: Connection = {
    id: value.id,
    fromId: value.fromId,
    toId: value.toId,
  };
  if (isString(value.label)) connection.label = value.label;
  return connection;
}

function validateActivity(value: unknown): ActivityEvent | null {
  if (!isRecord(value)) return null;
  if (
    !isString(value.id) ||
    !isOneOf(value.kind, ACTIVITY_KINDS) ||
    !isOneOf(value.targetType, TARGET_TYPES) ||
    !isString(value.targetId) ||
    !isString(value.targetTitle) ||
    !isString(value.at)
  ) {
    return null;
  }
  return {
    id: value.id,
    kind: value.kind,
    targetType: value.targetType,
    targetId: value.targetId,
    targetTitle: value.targetTitle,
    at: value.at,
  };
}

/**
 * Preferences are non-critical, so we never fail an import over them: unknown
 * or missing fields (including older exports without `accent`/`textSize`) fall
 * back to their defaults rather than rejecting the whole document.
 */
function validateSettings(value: unknown): PalaceSettings {
  return normalizeSettings(
    isRecord(value) ? (value as Partial<PalaceSettings>) : null,
  );
}

/**
 * Structurally validates an unknown value as {@link PalaceData}.
 *
 * Returns a fresh, well-typed copy when valid, or `null` when the shape is
 * wrong. Exported for reuse by the import feature.
 */
export function validatePalaceData(value: unknown): PalaceData | null {
  if (!isRecord(value)) return null;
  if (value.version !== 1) return null;
  if (
    !Array.isArray(value.rooms) ||
    !Array.isArray(value.objects) ||
    !Array.isArray(value.connections) ||
    !Array.isArray(value.activity)
  ) {
    return null;
  }

  const rooms: Room[] = [];
  for (const raw of value.rooms) {
    const room = validateRoom(raw);
    if (!room) return null;
    rooms.push(room);
  }

  const objects: KnowledgeObject[] = [];
  for (const raw of value.objects) {
    const object = validateObject(raw);
    if (!object) return null;
    objects.push(object);
  }

  const connections: Connection[] = [];
  for (const raw of value.connections) {
    const connection = validateConnection(raw);
    if (!connection) return null;
    connections.push(connection);
  }

  const activity: ActivityEvent[] = [];
  for (const raw of value.activity) {
    const event = validateActivity(raw);
    if (!event) return null;
    activity.push(event);
  }

  const settings = validateSettings(value.settings);

  return { version: 1, rooms, objects, connections, activity, settings };
}

export interface SalvageResult {
  data: PalaceData;
  /** One sentence per record that was altered or left out. */
  repairs: string[];
}

const EPOCH = new Date(0).toISOString();

/** Restores the fields a record can lose without losing its meaning. */
function withDefaults(
  raw: unknown,
  defaults: Record<string, { ok: (value: unknown) => boolean; use: unknown }>,
): unknown {
  if (!isRecord(raw)) return raw;
  const next: Record<string, unknown> = { ...raw };
  for (const [key, { ok, use }] of Object.entries(defaults)) {
    if (!ok(next[key])) next[key] = use;
  }
  return next;
}

const isOptional = (check: (value: unknown) => boolean) => (value: unknown) =>
  value === undefined || check(value);

const ROOM_DEFAULTS = {
  name: { ok: isString, use: "Untitled Room" },
  description: { ok: isString, use: "" },
  icon: { ok: isString, use: FALLBACK_ROOM_ICON },
  palette: {
    ok: (value: unknown) => isOneOf(value, PALETTE_KEYS),
    use: "brass",
  },
  position: {
    ok: (value: unknown) =>
      isRecord(value) &&
      [value.x, value.y, value.w, value.h].every((n) => isNumber(n)),
    use: { x: 0, y: 0, w: 2, h: 2 },
  },
  createdAt: { ok: isString, use: EPOCH },
  updatedAt: { ok: isString, use: EPOCH },
};

const OBJECT_DEFAULTS = {
  roomId: { ok: isString, use: "" },
  type: {
    ok: (value: unknown) => isOneOf(value, OBJECT_TYPE_KEYS),
    use: "note",
  },
  title: { ok: isString, use: "Untitled" },
  content: { ok: isString, use: "" },
  tags: {
    ok: (value: unknown) => Array.isArray(value) && value.every(isString),
    use: [],
  },
  position: {
    ok: (value: unknown) =>
      isRecord(value) && isNumber(value.x) && isNumber(value.y),
    use: { x: 50, y: 50 },
  },
  url: { ok: isOptional(isString), use: undefined },
  fileName: { ok: isOptional(isString), use: undefined },
  pinned: {
    ok: isOptional((value) => typeof value === "boolean"),
    use: undefined,
  },
  createdAt: { ok: isString, use: EPOCH },
  updatedAt: { ok: isString, use: EPOCH },
};

/**
 * Reads as much of a damaged document as can be read, reporting the rest.
 *
 * {@link validatePalaceData} answers "is this exactly right?"; refusing to open
 * a palace on its `null` meant one unknown activity kind cost the reader every
 * note they had. Only an unknown version or a document that is not a palace at
 * all returns `null` here.
 */
export function salvagePalaceData(value: unknown): SalvageResult | null {
  const exact = validatePalaceData(value);
  if (!exact) {
    if (!isRecord(value) || value.version !== 1) return null;
    if (!Array.isArray(value.rooms) || !Array.isArray(value.objects)) {
      return null;
    }
  }

  const notes: string[] = [];
  const read = <T>(
    raw: unknown,
    noun: string,
    validate: (item: unknown) => T | null,
    defaults?: Parameters<typeof withDefaults>[1],
  ): T[] => {
    if (!Array.isArray(raw)) {
      notes.push(`The list of ${noun}s was unreadable and was left out.`);
      return [];
    }
    const kept: T[] = [];
    let dropped = 0;
    for (const item of raw) {
      const valid = validate(item);
      if (valid) {
        kept.push(valid);
        continue;
      }
      const patched = defaults ? validate(withDefaults(item, defaults)) : null;
      if (patched) {
        kept.push(patched);
        const name = isRecord(item) ? (item.title ?? item.name) : null;
        notes.push(
          `Unreadable details of ${noun} "${isString(name) ? name : "Untitled"}" were reset.`,
        );
      } else {
        dropped += 1;
      }
    }
    if (dropped > 0) {
      notes.push(
        `${dropped} unreadable ${noun} ${dropped === 1 ? "entry was" : "entries were"} left out.`,
      );
    }
    return kept;
  };

  const source = value as Record<string, unknown>;
  const document: PalaceData = exact ?? {
    version: 1,
    rooms: read(source.rooms, "room", validateRoom, ROOM_DEFAULTS),
    objects: read(source.objects, "object", validateObject, OBJECT_DEFAULTS),
    connections: read(source.connections, "connection", validateConnection),
    activity: read(source.activity, "activity", validateActivity),
    settings: validateSettings(source.settings),
  };

  const { data, repairs } = repairPalaceData(document);
  return { data, repairs: [...notes, ...repairs.map((r) => r.detail)] };
}

/** Persists the palace document to the browser's localStorage. */
export class LocalStorageAdapter implements StorageAdapter {
  private readonly key: string;

  /**
   * The document as this tab last read or wrote it, which is what makes a save
   * by another tab detectable without adding a revision to the stored format.
   */
  private lastSeen: string | null = null;

  /**
   * The copy made while following another tab. Replaced by the next one until
   * this tab saves, or every save over there would leave a copy here.
   */
  private followingCopy: { key: string; raw: string } | null = null;

  constructor(key: string = STORAGE_KEY) {
    this.key = key;
  }

  private get storage(): Storage | null {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  /**
   * Reads the stored palace.
   *
   * `null` means "nothing saved here yet" and only that. Content that exists
   * but cannot be read throws instead, so the app can warn the user before
   * offering to start over — treating it as an empty palace would invite them
   * to overwrite data they may still want.
   */
  async load(): Promise<LoadResult | null> {
    const storage = this.storage;
    if (!storage) return null;
    const raw = storage.getItem(this.key);
    const following = this.lastSeen !== null;
    this.lastSeen = raw;
    if (!raw) return null;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new CorruptPalaceError(
        "The saved palace is not valid JSON.",
        error,
      );
    }

    const data = validatePalaceData(parsed);
    // Readable is not enough for a room: one off the grid cannot be arranged,
    // and every later save would carry it along.
    if (
      data?.rooms.every((room) => isOnPlan(room.position)) &&
      // Every change is made by id: two that share one change, and go, together.
      [data.rooms, data.objects, data.connections].every(hasUniqueIds)
    ) {
      // The damage has been repaired over there, and that copy may be the only
      // original left.
      this.followingCopy = null;
      return { data, repairs: [] };
    }

    const salvaged = salvagePalaceData(parsed);
    if (!salvaged) {
      throw new CorruptPalaceError(
        "The saved palace does not match the expected format.",
      );
    }
    // The next save replaces the original, so opening a repaired palace is only
    // allowed once a copy of it exists.
    if (!this.keepOriginal(storage, raw, following)) {
      throw new CorruptPalaceError(
        "The saved palace is damaged, and there was no room to keep a copy before repairing it.",
      );
    }
    return salvaged;
  }

  private keepOriginal(
    storage: Storage,
    raw: string,
    following: boolean,
  ): boolean {
    try {
      const last = this.followingCopy;
      // Compared, because the reader may have discarded that copy and another
      // tab may have used its number since.
      if (following && last && storage.getItem(last.key) === last.raw) {
        storage.setItem(last.key, raw);
        this.followingCopy = { key: last.key, raw };
      } else {
        const key = this.keep(storage, raw);
        if (following) this.followingCopy = key ? { key, raw } : null;
      }
      return true;
    } catch {
      return false;
    }
  }

  async setAside(): Promise<boolean> {
    const storage = this.storage;
    if (!storage) return false;
    try {
      const raw = storage.getItem(this.key);
      if (raw !== null) this.keep(storage, raw);
      return true;
    } catch {
      return false;
    }
  }

  async keepCopy(data: PalaceData): Promise<void> {
    const storage = this.storage;
    if (!storage) return;
    try {
      this.keep(storage, JSON.stringify(data));
    } catch {
      // No room for it. The stored palace itself is unharmed.
    }
  }

  /** Returns the key of a new copy, or `null` if there already was one. */
  private keep(storage: Storage, raw: string): string | null {
    const keys = backupKeys();
    if (keys.some((key) => storage.getItem(key) === raw)) return null;
    const last = keys.at(-1);
    const key = last ? `${BACKUP_KEY}:${backupNumber(last) + 1}` : BACKUP_KEY;
    storage.setItem(key, raw);
    return key;
  }

  subscribe(onExternalChange: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    // `storage` fires only in the *other* tabs. A null key is a full
    // `localStorage.clear()`.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== this.key && event.key !== null) return;
      // Late news: a refused save already led this tab to read that document.
      if (this.storage?.getItem(this.key) === this.lastSeen) return;
      onExternalChange();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }

  async save(data: PalaceData): Promise<void> {
    const storage = this.storage;
    if (!storage) {
      if (typeof window === "undefined") return;
      throw new StorageUnavailableError();
    }
    const stored = storage.getItem(this.key);
    // An entry that has vanished is not a conflict: there is nothing to erase.
    if (stored !== null && stored !== this.lastSeen) {
      throw new StorageConflictError();
    }
    const raw = JSON.stringify(data);
    try {
      storage.setItem(this.key, raw);
      this.lastSeen = raw;
      this.followingCopy = null;
    } catch (error) {
      // Never swallowed: a user whose quota is full would otherwise keep
      // editing an app that silently stopped saving.
      if (isQuotaError(error)) throw new StorageQuotaError(error);
      throw error;
    }
  }

  async clear(): Promise<void> {
    const storage = this.storage;
    if (!storage) return;
    try {
      storage.removeItem(this.key);
      this.lastSeen = null;
    } catch {
      // Ignore — nothing else to do.
    }
  }
}
