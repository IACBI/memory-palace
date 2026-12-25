"use client";

import { LayoutGrid } from "lucide-react";
import { usePalaceStore } from "@/lib/store";
import { ARRANGE_TOGGLE_ID, useArrangeStore } from "@/lib/arrange-store";
import { Button } from "@/components/ui/Button";

/** Header action that turns moving and resizing rooms on and off. */
export function ArrangeButton() {
  const hasRooms = usePalaceStore((s) => s.rooms.length > 0);
  const { arranging, startArranging, stopArranging } = useArrangeStore();

  return (
    <Button
      id={ARRANGE_TOGGLE_ID}
      aria-pressed={arranging}
      disabled={!hasRooms}
      onClick={() => (arranging ? stopArranging() : startArranging())}
      className="aria-pressed:border-accent aria-pressed:bg-surface-2 aria-pressed:text-accent max-sm:px-3"
    >
      <LayoutGrid
        size={16}
        strokeWidth={1.75}
        className="max-sm:hidden"
        aria-hidden
      />
      Arrange
    </Button>
  );
}
