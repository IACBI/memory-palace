"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  canPlace,
  edgePull,
  GRID_COLS,
  GRID_ROWS,
  gridRows,
  MAX_GRID_ROWS,
  movedOnPlan,
  resizedOnPlan,
  samePosition,
} from "@/lib/layout";
import { usePalaceStore } from "@/lib/store";
import type { Room, RoomPosition } from "@/lib/types";

const DRAG_THRESHOLD = 4; // px before a press becomes a drag
/** How far a finger may stray while it holds a room, before it is a scroll. */
const HOLD_SLOP = 8;
const HOLD_MS = 250;
const SCROLL_SPEED = 0.7; // px per ms, at the very edge

export type DragKind = "move" | "resize";

export interface PlanDrag {
  roomId: string;
  kind: DragKind;
  /** How far the room has been carried, in px. */
  offset: { x: number; y: number };
  /** Where it will be when let go: the last free spot it was over. */
  landing: RoomPosition;
  /** The spot it is over now, when another room has it. */
  taken: RoomPosition | null;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** The distance from one cell to the next, gap included. */
function cellSize(floor: HTMLElement): { x: number; y: number } {
  const style = getComputedStyle(floor);
  return {
    x: parseFloat(style.gridTemplateColumns) + parseFloat(style.columnGap),
    y: parseFloat(style.gridTemplateRows) + parseFloat(style.rowGap),
  };
}

/**
 * Dragging rooms around the floor plan, and dragging their corners.
 *
 * A mouse picks a room up at once. A finger has to hold it for a moment first,
 * because on a full plan there is nothing but rooms to put a finger on: if any
 * touch moved one, the plan could never be scrolled on a phone.
 */
export function usePlanDrag({
  active,
  floor,
  scroller,
  onDrop,
  onLost,
}: {
  active: boolean;
  floor: React.RefObject<HTMLElement | null>;
  scroller: React.RefObject<HTMLElement | null>;
  onDrop: (room: Room, landing: RoomPosition) => void;
  /** The room was moved, resized or deleted by something else meanwhile. */
  onLost: (room: Room) => void;
}) {
  const [drag, setDrag] = useState<PlanDrag | null>(null);
  /** The press in progress, whether or not it has become a drag yet. */
  const press = useRef<{ lifted: boolean; cancel: () => void } | null>(null);

  /** True from the end of a drag until the click its release causes is past. */
  const justDragged = useRef(false);

  /** Lets go of the room being carried. False if there was none. */
  const cancelDrag = useCallback(() => {
    const carrying = press.current?.lifted ?? false;
    press.current?.cancel();
    return carrying;
  }, []);

  useEffect(() => {
    const element = floor.current;
    if (!active || !element) return;

    // Only `preventDefault` on `touchmove` stops the browser from scrolling
    // once a finger is down, and Safari honours it only from a listener that
    // was there before the touch began.
    const onTouchMove = (event: TouchEvent) => {
      if (press.current?.lifted) event.preventDefault();
    };
    // Holding a finger still is also how a phone opens its own menu. And a
    // press on selected text drags that text instead, and the pointer's own
    // events stop: in Safari even the one that would have ended this drag.
    const onNativeGesture = (event: Event) => {
      if (press.current) event.preventDefault();
    };
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    element.addEventListener("contextmenu", onNativeGesture);
    element.addEventListener("dragstart", onNativeGesture);
    return () => {
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("contextmenu", onNativeGesture);
      element.removeEventListener("dragstart", onNativeGesture);
      cancelDrag();
    };
  }, [active, floor, cancelDrag]);

  const beginDrag = (
    event: React.PointerEvent<HTMLElement>,
    room: Room,
    kind: DragKind,
  ) => {
    const plan = floor.current;
    const view = scroller.current;
    if (event.button !== 0 || press.current || !plan || !view) return;

    const { pointerId } = event;
    // The handle opts out of touch scrolling, so it needs no hold.
    const holds = event.pointerType !== "mouse" && kind === "move";
    const from = { x: event.clientX, y: event.clientY };
    const rows = Math.min(
      MAX_GRID_ROWS,
      gridRows(usePalaceStore.getState().rooms) + GRID_ROWS,
    );
    // Measured from the plan, so the distance includes whatever has scrolled.
    const toPlan = (point: { x: number; y: number }) => {
      const box = plan.getBoundingClientRect();
      return { x: point.x - box.left, y: point.y - box.top };
    };
    const grabbed = toPlan(from);

    let at = from;
    const reached = {
      x: { min: from.x, max: from.x },
      y: { min: from.y, max: from.y },
    };
    const reach = (point: PointerEvent) => {
      at = { x: point.clientX, y: point.clientY };
      for (const axis of ["x", "y"] as const) {
        reached[axis].min = Math.min(reached[axis].min, at[axis]);
        reached[axis].max = Math.max(reached[axis].max, at[axis]);
      }
    };
    let landing = room.position;
    let moved = false;
    let frame = 0;
    let lastFrame = 0;

    const update = () => {
      const now = toPlan(at);
      const cell = cellSize(plan);
      const { x, y, w, h } = room.position;
      let offset = { x: now.x - grabbed.x, y: now.y - grabbed.y };
      if (kind === "move") {
        // Carried past the plan's edge it would stretch what can be scrolled,
        // and the plan would slide away under it for ever.
        offset = {
          x: clamp(offset.x, -x * cell.x, (GRID_COLS - w - x) * cell.x),
          y: clamp(offset.y, -y * cell.y, (rows - h - y) * cell.y),
        };
      }
      const wanted = (kind === "move" ? movedOnPlan : resizedOnPlan)(
        room.position,
        Math.round(offset.x / cell.x),
        Math.round(offset.y / cell.y),
        rows,
      );
      const free = canPlace(usePalaceStore.getState().rooms, room, wanted);
      if (free) landing = wanted;
      setDrag({
        roomId: room.id,
        kind,
        offset,
        landing,
        taken: free ? null : wanted,
      });
    };

    const tick = (time: number) => {
      const elapsed = lastFrame ? Math.min(50, time - lastFrame) : 0;
      lastFrame = time;
      const box = view.getBoundingClientRect();
      const pull = {
        x: edgePull(at.x, reached.x, box.left, box.right),
        y: edgePull(at.y, reached.y, box.top, box.bottom),
      };
      if (pull.x || pull.y) {
        const by = SCROLL_SPEED * elapsed;
        view.scrollBy(pull.x * by, pull.y * by);
      }
      if (moved) update();
      moved = false;
      frame = requestAnimationFrame(tick);
    };

    const lift = () => {
      if (!press.current) return;
      press.current.lifted = true;
      update();
      frame = requestAnimationFrame(tick);
    };
    const hold = holds ? setTimeout(lift, HOLD_MS) : undefined;

    // Auto-scroll, a wheel or a second hand: the plan moves under the pointer.
    const onScroll = () => {
      moved = true;
    };
    const stopWatching = usePalaceStore.subscribe(({ rooms }) => {
      const now = rooms.find(({ id }) => id === room.id);
      if (now && samePosition(now.position, room.position)) {
        moved = true;
        return;
      }
      // Dropping it now would write back a position it no longer has.
      const lifted = press.current?.lifted;
      end(false);
      if (lifted) onLost(room);
    });

    const end = (dropped: boolean, released = dropped) => {
      const lifted = press.current?.lifted;
      press.current = null;
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      view.removeEventListener("scroll", onScroll);
      stopWatching();
      if (lifted) {
        justDragged.current = true;
        const clear = () => setTimeout(() => (justDragged.current = false));
        if (released) clear();
        else {
          window.addEventListener("pointerup", clear, { once: true });
          window.addEventListener("pointercancel", clear, { once: true });
        }
      }
      setDrag(null);
      if (dropped && lifted && !samePosition(landing, room.position)) {
        onDrop(room, landing);
      }
    };

    const onMove = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      reach(next);
      moved = true;
      if (press.current?.lifted) return;
      const distance = Math.hypot(at.x - from.x, at.y - from.y);
      if (holds) {
        if (distance > HOLD_SLOP) end(false);
      } else if (distance >= DRAG_THRESHOLD) lift();
    };
    const onUp = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      if (press.current?.lifted) {
        reach(next);
        update();
      }
      end(true);
    };
    const onCancel = (next: PointerEvent) => {
      if (next.pointerId === pointerId) end(false, true);
    };

    justDragged.current = false;
    press.current = { lifted: false, cancel: () => end(false) };
    event.currentTarget.setPointerCapture(pointerId);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    view.addEventListener("scroll", onScroll);
  };

  return { drag, beginDrag, cancelDrag, justDragged };
}
