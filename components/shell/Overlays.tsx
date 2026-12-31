"use client";

import { Component, useEffect } from "react";
import dynamic from "next/dynamic";
import { usePalaceStore } from "@/lib/store";
import { useShortcutsStore } from "@/lib/shortcuts-store";
import { isEditingText, isHelpKey } from "@/lib/shortcuts";
import { Toaster } from "@/components/ui/Toaster";
import { toast } from "@/lib/toast-store";
import { warmOfflineCache } from "@/lib/offline";
import {
  loadAllChunks,
  loadCommandPalette,
  loadObjectEditor,
  loadShortcutsDialog,
} from "@/components/shell/lazy-chunks";
import { FirstRun } from "@/components/onboarding/FirstRun";
import { UndoShortcuts } from "@/components/providers/UndoShortcuts";
import { ServiceWorkerManager } from "@/components/providers/ServiceWorkerManager";

/**
 * The three heavy overlays, fetched the first time they are actually opened.
 *
 * The shell mounts these on *every* route, so before this split the command
 * palette, the object editor and the shortcut sheet were part of the first
 * load of the dashboard — roughly a thousand lines, plus the search index and
 * the whole shortcut table, for a reader who had not yet pressed anything.
 *
 * Route-level splitting could not help: they are chrome, not a route. What
 * makes the split safe is that the *listeners* stay here, in code that is
 * always loaded, so Ctrl+K and `?` still work on the very first press — they
 * flip a store flag, and the chunk arrives behind it.
 */
const CommandPalette = dynamic(loadCommandPalette, { ssr: false });
const ObjectEditor = dynamic(loadObjectEditor, { ssr: false });
const ShortcutsDialog = dynamic(loadShortcutsDialog, { ssr: false });

/**
 * Contains an overlay whose chunk will not load — offline before the shell was
 * cached, or a deploy that replaced the file.
 *
 * These render in the root layout, above `app/error.tsx`, so without this a
 * dropped connection took down the whole app and landed on the last-resort
 * screen. A reload is the only way back: `React.lazy` keeps a rejection.
 */
class OverlayBoundary extends Component<
  { onFail: () => void; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
    this.props.onFail();
    toast({
      message:
        "That part of the app couldn't be loaded. Your palace is safe — check the connection and reload.",
      variant: "error",
      duration: Number.POSITIVE_INFINITY,
      action: { label: "Reload", onClick: () => window.location.reload() },
    });
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Whether the palace still waits for a decision: how to start, or what to do
 * about one that cannot be read. There is nothing to search then, and an
 * overlay would open behind that question, with the focus in it.
 */
function isUndecided(): boolean {
  const { hydrationState } = usePalaceStore.getState();
  return hydrationState === "first-run" || hydrationState === "error";
}

/**
 * Global behaviour and overlays, mounted once by `AppShell`.
 *
 * A client island so `AppShell` itself can stay a Server Component: every
 * route's static HTML keeps containing the real interface.
 */
export function Overlays() {
  const paletteOpen = usePalaceStore((s) => s.commandPaletteOpen);
  const setPaletteOpen = usePalaceStore((s) => s.setCommandPaletteOpen);
  const activeObjectId = usePalaceStore((s) => s.activeObjectId);
  const shortcutsOpen = useShortcutsStore((s) => s.open);

  /**
   * Warms the three lazy chunks once the page has gone quiet.
   *
   * Splitting them keeps them out of the first load — they are not referenced
   * by the document, so nothing blocks first paint on them. But it also put a
   * network fetch between the first `?` press and the sheet appearing, which
   * `shortcuts.spec.ts` caught on the slower static server. Fetching on idle
   * gets both: the critical path stays small, and by the time anyone presses
   * anything the module is already in the cache and the overlay opens
   * synchronously.
   *
   * The graph is warmed too, although it is a route: its code is named by no
   * document, so without this it was the one screen missing offline.
   */
  useEffect(() => {
    const warm = () => void loadAllChunks().then(warmOfflineCache);

    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(warm, { timeout: 2000 });
      return () => window.cancelIdleCallback?.(handle);
    }
    const timer = setTimeout(warm, 1200);
    return () => clearTimeout(timer);
  }, []);

  // Ctrl/Cmd+K toggles the palette.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (isUndecided()) return;
        setPaletteOpen(!usePalaceStore.getState().commandPaletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPaletteOpen]);

  // `?` toggles the cheatsheet, unless the reader is typing one.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isHelpKey(event) || isEditingText(event.target)) return;
      event.preventDefault();
      if (isUndecided()) return;
      useShortcutsStore.getState().toggleShortcuts();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <UndoShortcuts />
      <ServiceWorkerManager />
      {/* Not split: this is the first thing a new visitor sees, so it has no
          interaction to hide a fetch behind. */}
      <FirstRun />
      {shortcutsOpen ? (
        <OverlayBoundary
          onFail={() => useShortcutsStore.getState().setShortcutsOpen(false)}
        >
          <ShortcutsDialog />
        </OverlayBoundary>
      ) : null}
      {activeObjectId ? (
        <OverlayBoundary onFail={() => usePalaceStore.getState().closeObject()}>
          <ObjectEditor />
        </OverlayBoundary>
      ) : null}
      {paletteOpen ? (
        <OverlayBoundary onFail={() => setPaletteOpen(false)}>
          <CommandPalette />
        </OverlayBoundary>
      ) : null}
      <Toaster />
    </>
  );
}
