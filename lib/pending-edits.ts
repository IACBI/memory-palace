/**
 * Text still sitting in a field's buffer, not yet in the store.
 *
 * Whoever is about to replace the document needs those edits to land first, or
 * they are committed to an object that no longer exists and vanish.
 */
const flushers = new Set<() => void>();

/** Registers a buffer. Returns an unregister function. */
export function registerPendingEdit(flush: () => void): () => void {
  flushers.add(flush);
  return () => {
    flushers.delete(flush);
  };
}

/** Commits every buffered edit now. */
export function flushPendingEdits(): void {
  for (const flush of [...flushers]) flush();
}
