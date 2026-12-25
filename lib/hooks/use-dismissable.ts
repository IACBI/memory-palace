"use client";

import { useLayoutEffect, useRef } from "react";
import { pushOverlay } from "@/lib/overlay-stack";

/**
 * Dismisses an overlay on Escape, but only while it is the topmost one.
 *
 * @param active Whether the overlay is currently open.
 * @param onDismiss Called when Escape reaches this overlay.
 */
export function useDismissable(active: boolean, onDismiss: () => void): void {
  const latest = useRef(onDismiss);

  // Before paint, not after it: an overlay whose code has only just arrived is
  // on screen for a moment before its passive effects run, up to a tenth of a
  // second in Safari, and an Escape in that moment went nowhere.
  useLayoutEffect(() => {
    latest.current = onDismiss;
  });

  useLayoutEffect(() => {
    if (!active) return;
    return pushOverlay(() => latest.current());
  }, [active]);
}
