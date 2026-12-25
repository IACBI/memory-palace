import type { PalaceData } from "@/lib/types";

/** A palace read back from storage. */
export interface LoadResult {
  data: PalaceData;
  /**
   * What had to be changed or left out to read it. Empty for a clean document;
   * otherwise the adapter has already kept a copy of the original.
   */
  repairs: string[];
}

/**
 * Persistence contract for the palace document.
 *
 * The store depends only on this interface, so the current
 * {@link LocalStorageAdapter} can later be swapped for a database-backed
 * adapter (e.g. Postgres, IndexedDB, a REST API) without touching store code.
 */
export interface StorageAdapter {
  /** Returns the persisted palace, or `null` when nothing is stored. */
  load(): Promise<LoadResult | null>;
  /**
   * Persists the full palace document. Rejects with `StorageConflictError`
   * when someone else has saved since this adapter last read or wrote.
   */
  save(data: PalaceData): Promise<void>;
  /** Removes any persisted palace data. */
  clear(): Promise<void>;
  /**
   * Sets the stored document aside, unread, so a new one can replace it.
   * Resolves to `false` when the copy could not be made — the caller must not
   * go on to overwrite the original.
   */
  setAside(): Promise<boolean>;
  /** Keeps a copy of a document that could not be saved. Best effort. */
  keepCopy(data: PalaceData): Promise<void>;
  /** Calls back when another tab saves or clears. Returns an unsubscribe. */
  subscribe(onExternalChange: () => void): () => void;
}
