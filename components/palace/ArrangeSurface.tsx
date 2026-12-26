"use client";

import { useEffect, useId, useRef } from "react";
import { MoveDiagonal2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { describePosition, type Direction } from "@/lib/layout";
import { hasCommandModifier, isModalOpen } from "@/lib/shortcuts";
import type { DragKind } from "@/lib/hooks/use-plan-drag";
import type { Room } from "@/lib/types";

const ARROWS: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export interface ArrangeControls {
  /** Id of the plan-level element describing the controls. */
  helpId: string;
  onPress: (
    event: React.PointerEvent<HTMLElement>,
    room: Room,
    kind: DragKind,
  ) => void;
  onStep: (room: Room, direction: Direction, kind: DragKind) => void;
  /** Says where the room is, for a press that moves nothing. */
  onAsk: (room: Room) => void;
}

/**
 * What covers a chamber while rooms are being arranged, in place of its link.
 *
 * The handle is a pointer affordance inside it rather than a second control,
 * for the reason `ObjectCard`'s link handle is: a button may not hold another.
 * The keyboard resizes with Shift instead.
 */
export function ArrangeSurface({
  room,
  lifted,
  helpId,
  onPress,
  onStep,
  onAsk,
}: ArrangeControls & { room: Room; lifted: boolean }) {
  const placeId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const steppedRef = useRef(false);

  // A key can send a room past the edge of the window; follow it there.
  useEffect(() => {
    if (!steppedRef.current) return;
    steppedRef.current = false;
    ref.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [room.position]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (hasCommandModifier(event) || isModalOpen()) return;
    const direction = ARROWS[event.key];
    if (direction) {
      event.preventDefault();
      steppedRef.current = true;
      onStep(room, direction, event.shiftKey ? "resize" : "move");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onAsk(room);
    }
  };

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={room.name}
      aria-roledescription="movable room"
      aria-describedby={`${placeId} ${helpId}`}
      data-room-focus={room.id}
      onPointerDown={(event) => onPress(event, room, "move")}
      onKeyDown={onKeyDown}
      onClick={() => onAsk(room)}
      // The ring goes inside: the chamber clips whatever leaves its box.
      className={cn(
        "absolute inset-0 z-[var(--z-raised)] scroll-mt-(--plan-header) scroll-mb-24 rounded-lg select-none [-webkit-touch-callout:none] focus-visible:rounded-lg! focus-visible:-outline-offset-2!",
        lifted ? "cursor-grabbing" : "cursor-grab",
      )}
    >
      <span id={placeId} className="sr-only">
        {describePosition(room.position)}.
      </span>
      {/* Half the room at most, so a one-cell room can still be picked up. */}
      <span
        aria-hidden
        data-resize-handle
        onPointerDown={(event) => {
          event.stopPropagation();
          onPress(event, room, "resize");
        }}
        className="absolute right-0 bottom-0 flex h-11 max-h-1/2 w-11 max-w-1/2 cursor-nwse-resize touch-none items-end justify-end p-1"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-md border border-border-strong bg-surface text-muted transition-quiet group-hover:text-text">
          <MoveDiagonal2 size={14} strokeWidth={1.75} />
        </span>
      </span>
    </div>
  );
}
