"use client";

import { ImmersiveToggle } from "@/components/shell/ImmersiveToggle";
import { useMediaQuery } from "@/lib/hooks/use-media-query";

/**
 * The plan's full screen button, in whichever of two places has room for it.
 *
 * In a corner it covers part of the last room, so it sits in the header. A
 * phone's header has no space left, but there the plan scrolls out from under
 * the corner. Rendered in one place only, not hidden in the other, because the
 * button also listens for its shortcut.
 */
export function PlanFullscreen({ place }: { place: "header" | "corner" }) {
  const wide = useMediaQuery("(min-width: 40rem)");
  if (wide === null || wide !== (place === "header")) return null;

  if (place === "header") return <ImmersiveToggle variant="ghost" />;
  return (
    <div className="absolute right-3 bottom-3 z-[var(--z-raised)] rounded-md border border-border-hair bg-surface/90 p-1 backdrop-blur-md">
      <ImmersiveToggle />
    </div>
  );
}
