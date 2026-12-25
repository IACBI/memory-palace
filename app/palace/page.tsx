import type { Metadata } from "next";
import { CanvasStage } from "@/components/shell/CanvasStage";
import { ArrangeButton } from "@/app/palace/ArrangeButton";
import { NewRoomButton } from "@/app/palace/NewRoomButton";
import { PalaceBody } from "@/app/palace/PalaceBody";

export const metadata: Metadata = {
  title: "The Palace",
  description:
    "Your rooms, laid out as a floor plan. Every topic gets a chamber.",
};

/**
 * A floor plan is a place, not a figure. It gets the window like the graph and
 * a room do, with its title floating over it rather than sitting above it — and
 * it keeps a real, visible `h1`, which `e2e/smoke.spec.ts` checks on every
 * route and `e2e/onboarding.spec.ts` checks with JavaScript disabled.
 */
export default function PalacePage() {
  return (
    <CanvasStage>
      {/* Solid behind the title, so a plan scrolled up beneath it does not show
          through the words. It ends where the plan starts. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[var(--z-raised)] flex bg-linear-to-b from-ground from-80% to-transparent items-start justify-between gap-3 px-4 py-4 max-sm:items-center sm:px-6 sm:py-5">
        <div className="min-w-0">
          {/* Smaller than other titles on a phone, to share one row with both
              buttons: a second row of them would cover the first rooms. */}
          <h1 className="font-display text-xl leading-tight font-bold tracking-tight text-text sm:text-3xl">
            The Palace
          </h1>
          <p className="mt-1.5 line-clamp-1 text-sm text-muted max-md:hidden">
            Your rooms, laid out as a floor plan. Open a chamber to enter.
          </p>
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          <ArrangeButton />
          <NewRoomButton />
        </div>
      </div>

      <PalaceBody />
    </CanvasStage>
  );
}
