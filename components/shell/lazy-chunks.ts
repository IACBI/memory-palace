/**
 * The code that is split out of the first load, one loader per chunk.
 *
 * Both `next/dynamic` and the idle warm-up have to call the *same* function.
 * Two separate `import()` expressions for one module compile to two different
 * chunks, so a warm-up with its own copy fetched files the overlays never
 * used — and the ones they did use were missing the first time someone pressed
 * Ctrl+K with no network.
 */
export const loadCommandPalette = () =>
  import("@/components/command/CommandPalette").then((m) => m.CommandPalette);

export const loadObjectEditor = () =>
  import("@/components/editor/ObjectEditor").then((m) => m.ObjectEditor);

export const loadShortcutsDialog = () =>
  import("@/components/shortcuts/ShortcutsDialog").then(
    (m) => m.ShortcutsDialog,
  );

export const loadGraphView = () =>
  import("@/components/graph/GraphView").then((m) => m.GraphView);

/** Fetches all of them. Failures are left for the real use to report. */
export async function loadAllChunks(): Promise<void> {
  await Promise.allSettled([
    loadCommandPalette(),
    loadObjectEditor(),
    loadShortcutsDialog(),
    loadGraphView(),
  ]);
}
