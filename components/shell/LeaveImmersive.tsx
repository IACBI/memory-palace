"use client";

import { useEffect } from "react";
import { setImmersive } from "@/lib/immersive";

/**
 * Ends fullscreen mode with the canvas it was for.
 *
 * Landing on the library with no sidebar and no top bar would be a dead end
 * with nothing on screen explaining it. Tied to the canvas and not to the
 * button, which may change place while the mode is on.
 */
export function LeaveImmersive() {
  useEffect(() => () => setImmersive(false), []);
  return null;
}
