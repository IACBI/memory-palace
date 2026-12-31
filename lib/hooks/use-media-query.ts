"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether a media query matches; `null` on the server and while hydrating,
 * where the answer is not known.
 *
 * For choosing *where* a control is rendered. Anything that only changes how it
 * looks belongs in CSS, which knows before the first paint.
 */
export function useMediaQuery(query: string): boolean | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore<boolean | null>(
    subscribe,
    () => window.matchMedia(query).matches,
    () => null,
  );
}
