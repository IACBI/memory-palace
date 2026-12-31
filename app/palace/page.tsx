import type { Metadata } from "next";
import { CanvasStage } from "@/components/shell/CanvasStage";
import { ArrangeButton } from "@/app/palace/ArrangeButton";
import { NewRoomButton } from "@/app/palace/NewRoomButton";
import { PlanFullscreen } from "@/app/palace/PlanFullscreen";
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
      {/*
        The header floats over the plan, which scrolls beneath it, so it is solid
        behind the title: a room showing through the words left neither readable.
        The plan starts where it ends. The placeholder follows it in the flow and
        needs no telling; `PalaceBody` measures it for the plan.
      */}
      <div className="flex h-full flex-col">
        <div
          id="palace-header"
          className="pointer-events-none relative z-[var(--z-raised)] flex min-h-20 shrink-0 items-start justify-between gap-3 bg-linear-to-b from-ground from-[calc(100%-0.5rem)] to-transparent px-4 pt-4 pb-2 max-sm:items-center sm:px-6 sm:pt-5 sm:pb-5"
        >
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
            <PlanFullscreen place="header" />
            <ArrangeButton />
            <NewRoomButton />
          </div>
        </div>

        <PalaceBody />
      </div>
    </CanvasStage>
  );
}
