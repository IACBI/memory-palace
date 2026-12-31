import { create } from "zustand";
import type { PalaceData } from "@/lib/types";
import type { StorageAdapter } from "@/lib/storage/adapter";
import {
  isQuotaError,
  StorageConflictError,
  StorageUnavailableError,
} from "@/lib/storage/errors";

const SAVE_DEBOUNCE_MS = 300;

export type SaveStatus = "idle" | "pending" | "saved" | "error";

/** Why the last write failed, so the warning can name the right remedy. */
export type SaveFailure = "quota" | "unavailable" | "unknown";

interface SaveState {
  status: SaveStatus;
  /** Epoch ms of the last successful write, or null if nothing saved yet. */
  lastSavedAt: number | null;
  /** Kept through `pending`, and cleared only by a write that lands. */
  failure: SaveFailure | null;
  setStatus: (status: SaveStatus, lastSavedAt?: number) => void;
  fail: (failure: SaveFailure) => void;
}

/** Save state, kept separate from the palace document it describes. */
export const useSaveStatus = create<SaveState>((set) => ({
  status: "idle",
  lastSavedAt: null,
  failure: null,
  setStatus: (status, lastSavedAt) =>
    set((prev) => ({
      status,
      lastSavedAt: lastSavedAt ?? prev.lastSavedAt,
      failure: status === "saved" || status === "idle" ? null : prev.failure,
    })),
  fail: (failure) => set({ status: "error", failure }),
}));

export interface Persistence {
  /** Queues a debounced write. Safe to call on every mutation. */
  schedule: () => void;
  /** Cancels any pending write and saves immediately. */
  flush: () => Promise<void>;
  /** Drops a queued write. For when the document it described is gone. */
  cancel: () => void;
  /**
   * Runs `change` without letting it write, or queue a write. The caller
   * decides afterwards what becomes of it.
   */
  hold: (change: () => void) => void;
  /** Removes the page-lifecycle listeners. Only needed in tests. */
  dispose: () => void;
}

/**
 * Debounced persistence with a guaranteed flush on page hide.
 *
 * A bare debounce loses whatever changed in the last few hundred milliseconds
 * before the tab closes. `pagehide` and `visibilitychange` are used rather than
 * `beforeunload`, which does not fire reliably on mobile Safari or Chrome for
 * Android.
 */
export function createPersistence(
  adapter: StorageAdapter,
  snapshot: () => PalaceData,
  /**
   * Another tab saved first; nothing was written. `leaving` is set when the
   * page may be gone before anyone can be asked about it.
   */
  onConflict: (leaving: boolean) => void = () => {},
): Persistence {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let held = false;
  /** Between `pagehide` and a return from the back-forward cache. */
  let leaving = false;

  const write = async (last = false): Promise<void> => {
    try {
      await adapter.save(snapshot());
      useSaveStatus.getState().setStatus("saved", Date.now());
    } catch (error) {
      // Never rethrown: writes are fire-and-forget from every mutation, so a
      // throw here would surface as an unhandled rejection with no handler.
      // The status is the channel the UI listens on.
      if (error instanceof StorageConflictError) {
        onConflict(last);
        return;
      }
      const failure = isQuotaError(error)
        ? "quota"
        : error instanceof StorageUnavailableError
          ? "unavailable"
          : "unknown";
      useSaveStatus.getState().fail(failure);
      if (failure === "unknown") console.error("Palace save failed", error);
    }
  };

  const cancel = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const flush = async (): Promise<void> => {
    cancel();
    await write();
  };

  const schedule = (): void => {
    useSaveStatus.getState().setStatus("pending");
    if (held) return;
    // The editor commits its last keystrokes from its own page-hide listener,
    // which runs after ours. A hidden page may be killed before a timer fires.
    if (
      leaving ||
      (typeof document !== "undefined" && document.visibilityState === "hidden")
    ) {
      cancel();
      void write(true);
      return;
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void write();
    }, SAVE_DEBOUNCE_MS);
  };

  const hold = (change: () => void): void => {
    held = true;
    try {
      change();
    } finally {
      held = false;
    }
  };

  const flushOnHide = () => {
    if (!timer) return;
    cancel();
    void write(true);
  };
  const onPageHide = () => {
    // Not every browser calls a page hidden by the time it unloads one.
    leaving = true;
    flushOnHide();
  };
  const onPageShow = () => {
    leaving = false;
  };
  const flushIfHidden = () => {
    if (document.visibilityState === "hidden") flushOnHide();
  };

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    // Fired at the document; reaches window because it bubbles.
    window.addEventListener("visibilitychange", flushIfHidden);
  }

  const dispose = (): void => {
    if (typeof window === "undefined") return;
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    window.removeEventListener("visibilitychange", flushIfHidden);
  };

  return {
    schedule,
    flush,
    cancel,
    hold,
    dispose,
  };
}
