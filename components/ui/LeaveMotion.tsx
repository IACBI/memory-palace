"use client";

import { useLayoutEffect, useRef } from "react";
import { playLeaving } from "@/lib/leaving";

/**
 * Gives the element it is placed in a way out.
 *
 * Render it as a direct child of a surface that is mounted while it is open.
 * When React removes that surface, a copy of it plays the departure that
 * `app/globals.css` declares for its `motion-*` class.
 */
export function LeaveMotion() {
  const markerRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const surface = markerRef.current?.parentElement;
    if (!surface) return;
    return () => playLeaving(surface);
  }, []);

  return <span ref={markerRef} hidden />;
}
