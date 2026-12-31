"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Ban } from "lucide-react";
import { RoomChamber } from "@/components/palace/RoomChamber";
import { Button } from "@/components/ui/Button";
import { ARRANGE_TOGGLE_ID, useArrangeStore } from "@/lib/arrange-store";
import { useDismissable } from "@/lib/hooks/use-dismissable";
import { usePlanDrag, type DragKind } from "@/lib/hooks/use-plan-drag";
import {
  describePosition,
  GRID_COLS,
  GRID_ROWS,
  gridRows,
  MAX_GRID_ROWS,
  nextSize,
  nextSpot,
  type Direction,
} from "@/lib/layout";
import { cn } from "@/lib/cn";
import { usePalaceStore } from "@/lib/store";
import type { KnowledgeObject, Room, RoomPosition } from "@/lib/types";

/** Shortest the window's worth of rows may get, in rem. */
const MIN_PLAN_HEIGHT = 26.25;

/** How many rooms the stagger runs over before the rest share a delay. */
const STAGGER_CAP = 6;

/** Empty rows shown below the last room while arranging, to move one into. */
const SPARE_ROWS = 2;

const NO_SPOT: Record<Direction, string> = {
  left: "to the left of",
  right: "to the right of",
  up: "above",
  down: "below",
};

const NO_SIZE: Record<Direction, string> = {
  left: "narrower",
  right: "wider",
  up: "shorter",
  down: "taller",
};

function cells({ x, y, w, h }: RoomPosition): React.CSSProperties {
  return {
    gridColumn: `${x + 1} / span ${w}`,
    gridRow: `${y + 1} / span ${h}`,
  };
}

/** The rooms, laid out, and the mode in which they can be moved and resized. */
export function FloorPlan({
  rooms,
  objectsFor,
  onEdit,
  onDelete,
}: {
  rooms: Room[];
  objectsFor: (roomId: string) => KnowledgeObject[];
  onEdit: (room: Room) => void;
  onDelete: (room: Room) => void;
}) {
  const placeRoom = usePalaceStore((s) => s.placeRoom);
  const { arranging, startWith, startArranging, stopArranging } =
    useArrangeStore();
  const helpId = useId();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const floorRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  /** The room whose focus has to survive its link and its surface swapping. */
  const refocusRef = useRef<string | null>(null);
  /** The room just moved, which may have gone past the edge of the window. */
  const followRef = useRef<string | null>(null);
  const [status, setStatus] = useState("");
  const [wasArranging, setWasArranging] = useState(arranging);
  if (arranging !== wasArranging) {
    setWasArranging(arranging);
    setStatus("");
  }

  // A live region speaks only when its text changes, and the same answer to two
  // presses has to be heard twice.
  const say = (text: string) =>
    setStatus((last) => (last === text ? `${text}\u00a0` : text));
  const sayPosition = (room: Room, position: RoomPosition) =>
    say(`${room.name}, ${describePosition(position)}`);

  const { drag, beginDrag, cancelDrag, justDragged } = usePlanDrag({
    active: arranging,
    floor: floorRef,
    scroller: scrollerRef,
    onDrop: (room, landing) => {
      if (placeRoom(room.id, landing, "drag")) {
        followRef.current = room.id;
        sayPosition(room, landing);
      } else say(`That spot is taken now, so ${room.name} stays where it was`);
    },
    onLost: (room) =>
      say(`${room.name} changed while you were moving it, so it was let go`),
  });

  const step = (room: Room, direction: Direction, kind: DragKind) => {
    if (drag) return;
    const next = (kind === "move" ? nextSpot : nextSize)(
      rooms,
      room,
      direction,
    );
    if (next && placeRoom(room.id, next, "key")) {
      followRef.current = room.id;
      return sayPosition(room, next);
    }
    say(
      kind === "move"
        ? `No free spot ${NO_SPOT[direction]} ${room.name}`
        : `${room.name} can't get any ${NO_SIZE[direction]} here`,
    );
  };

  const focusToggle = () => document.getElementById(ARRANGE_TOGGLE_ID)?.focus();

  const finish = () => {
    const focused = document.activeElement;
    if (barRef.current?.contains(focused)) focusToggle();
    refocusRef.current =
      focused?.closest<HTMLElement>("[data-room-focus]")?.dataset.roomFocus ??
      null;
    stopArranging();
  };

  // The first Escape puts a carried room back. Asked here as well as below,
  // because the entry for the drag is missing until the drag has been rendered.
  useDismissable(arranging, () => {
    if (!cancelDrag()) finish();
  });
  // On top of full screen, which may have been entered while arranging.
  useDismissable(drag !== null, cancelDrag);

  const surfaceOf = (roomId: string) =>
    floorRef.current?.querySelector<HTMLElement>(
      `[data-room-focus="${CSS.escape(roomId)}"]`,
    );

  useEffect(() => {
    const roomId = startWith ?? refocusRef.current;
    refocusRef.current = null;
    if (!roomId) return;
    const target = surfaceOf(roomId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [arranging, startWith]);

  useEffect(() => {
    if (!followRef.current) return;
    const target = surfaceOf(followRef.current);
    followRef.current = null;
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [rooms]);

  // Covers leaving the page and losing the last room alike.
  useEffect(() => stopArranging, [stopArranging]);

  const spare = drag ? GRID_ROWS : arranging ? SPARE_ROWS : 0;
  const rows = Math.min(MAX_GRID_ROWS, gridRows(rooms) + spare);
  /** Windowfuls of plan. Past one, it scrolls; rows never get thinner. */
  const pages = rows / GRID_ROWS;

  return (
    <>
      {/*
        The plan takes the window rather than a 3:2 card in a reading column
        — a floor plan of a place should read as the floor of a place. It
        still scrolls sideways below its minimum width; squeezing 12 columns
        onto a phone makes every chamber unreadable instead. `minHeight` keeps
        a usable plan on a short window, where the stage alone would flatten
        the chambers into strips. `isolate` keeps a carried room under the
        header, which has the same z-index and comes first.
      */}
      <div
        ref={scrollerRef}
        className="absolute inset-0 isolate overflow-auto px-4 pt-(--plan-header) pb-4 sm:px-6 sm:pb-6"
      >
        <div
          ref={floorRef}
          // Inside it a screen reader hands the arrow keys to the page rather
          // than reading with them.
          role={arranging ? "application" : undefined}
          aria-label={arranging ? "Floor plan, arranging rooms" : undefined}
          className={cn(
            "palace-floor relative grid w-full min-w-[680px] gap-2 rounded-xl border border-border-hair p-3",
            arranging && "select-none",
          )}
          style={{
            gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            height: `${pages * 100}%`,
            minHeight: `${pages * MIN_PLAN_HEIGHT}rem`,
          }}
        >
          {rooms.map((room, index) => (
            <RoomChamber
              key={room.id}
              index={Math.min(index, STAGGER_CAP)}
              room={room}
              objects={objectsFor(room.id)}
              onEdit={() => onEdit(room)}
              onDelete={() => onDelete(room)}
              onArrange={() => startArranging(room.id)}
              drag={drag?.roomId === room.id ? drag : null}
              arrange={
                arranging
                  ? {
                      helpId,
                      onPress: beginDrag,
                      onStep: step,
                      onAsk: (asked) => {
                        // The drop has just said it.
                        if (justDragged.current) return;
                        sayPosition(asked, asked.position);
                      },
                    }
                  : null
              }
            />
          ))}

          {drag ? (
            <div
              aria-hidden
              data-landing
              className="pointer-events-none z-[var(--z-raised)] rounded-lg border-2 border-dashed border-accent bg-accent/10"
              style={cells(drag.landing)}
            />
          ) : null}
          {drag?.taken ? (
            <>
              <div
                aria-hidden
                data-taken
                className="plan-taken pointer-events-none z-[var(--z-raised)] rounded-lg border-2 border-danger"
                style={cells(drag.taken)}
              />
              {/* Apart from the hatching, to stay above the room being carried
                  while that stays below it. */}
              <span
                aria-hidden
                className="pointer-events-none z-[var(--z-drawer)] flex items-center gap-1.5 place-self-center rounded-full border border-danger bg-surface px-2.5 py-1 text-xs font-medium text-danger"
                style={cells(drag.taken)}
              >
                <Ban size={14} strokeWidth={2} />
                Taken
              </span>
            </>
          ) : null}
        </div>
        {/* Room for the bar below, so it never covers the last row for good. */}
        {arranging ? <div className="h-16" /> : null}
      </div>

      {arranging ? (
        <div
          ref={barRef}
          className="motion-toast-in absolute right-18 bottom-3 left-3 sm:right-3 z-[var(--z-raised)] mx-auto flex w-fit max-w-full items-center gap-3 rounded-lg border border-border-strong bg-surface py-1.5 pr-1.5 pl-4 shadow-overlay"
        >
          <p aria-live="polite" className="min-w-0 text-sm text-text">
            {status || (
              <>
                <span className="pointer-coarse:hidden">
                  Drag a room to move it, or its corner to resize it.
                </span>
                <span className="hidden pointer-coarse:inline">
                  Hold a room, then drag it. Drag its corner to resize.
                </span>
              </>
            )}
          </p>
          <Button
            onClick={() => {
              // Safari does not focus a button it is clicked on.
              focusToggle();
              finish();
            }}
          >
            Done
          </Button>
          <p id={helpId} className="sr-only">
            Arrow keys move the room, Shift and an arrow key resize it. Escape
            when you are done.
          </p>
        </div>
      ) : null}
    </>
  );
}
