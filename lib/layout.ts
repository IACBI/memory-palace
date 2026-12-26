import type { Room, RoomPosition } from "@/lib/types";

export const GRID_COLS = 12;
export const GRID_ROWS = 8;

/**
 * Where the plan stops growing. No palace built by hand gets here; it keeps an
 * imported room at row nine million from making the plan that tall.
 */
export const MAX_GRID_ROWS = 1000;

function overlaps(a: RoomPosition, b: RoomPosition): boolean {
  return (
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  );
}

function scan(
  rooms: Room[],
  w: number,
  h: number,
  rows: number = GRID_ROWS,
): RoomPosition | null {
  for (let y = 0; y + h <= rows; y += 1) {
    for (let x = 0; x + w <= GRID_COLS; x += 1) {
      const candidate: RoomPosition = { x, y, w, h };
      if (!rooms.some((room) => overlaps(room.position, candidate))) {
        return candidate;
      }
    }
  }
  return null;
}

/**
 * Finds the first free grid slot (scanning top-to-bottom, left-to-right) that
 * fits a room of the requested size without overlapping existing rooms. If the
 * requested size does not fit, the size is progressively reduced so a new room
 * can still be placed whenever any cell is free. Falls back to {0,0} only when
 * the grid is completely full.
 */
export function findFreeSlot(
  rooms: Room[],
  w: number,
  h: number,
): RoomPosition {
  const sizes: Array<[number, number]> = [
    [w, h],
    [2, 2],
    [2, 1],
    [1, 2],
    [1, 1],
  ];
  for (const [cw, ch] of sizes) {
    const found = scan(rooms, cw, ch);
    if (found) return found;
  }
  return { x: 0, y: 0, w, h };
}

/** Rows the plan needs to show every room: the window's worth, or more. */
export function gridRows(rooms: Room[]): number {
  return rooms.reduce(
    (rows, { position }) => Math.max(rows, position.y + position.h),
    GRID_ROWS,
  );
}

/**
 * A slot no other room occupies, adding rows to the plan once it is full.
 *
 * {@link findFreeSlot} alone answers a full grid with the origin, which put
 * each new room on top of the first one with no way to move either.
 */
export function findOpenSlot(
  rooms: Room[],
  w: number,
  h: number,
): RoomPosition {
  const slot = findFreeSlot(rooms, w, h);
  if (!rooms.some((room) => overlaps(room.position, slot))) return slot;

  const rows = gridRows(rooms);
  return scan(rooms, w, h, rows + h) ?? { x: 0, y: rows, w, h };
}

/**
 * Smallest a room can be made, in cells each way. Any less and its name no
 * longer fits. A palace may hold smaller rooms; those can only grow.
 */
export const MIN_ROOM_SPAN = 2;

export type Direction = "left" | "right" | "up" | "down";

const STEP: Record<Direction, { x: number; y: number }> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function samePosition(a: RoomPosition, b: RoomPosition): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** `position` moved by whole cells, kept on a plan of `rows` rows. */
export function movedOnPlan(
  position: RoomPosition,
  dx: number,
  dy: number,
  rows: number = MAX_GRID_ROWS,
): RoomPosition {
  return {
    ...position,
    x: clamp(position.x + dx, 0, GRID_COLS - position.w),
    y: clamp(position.y + dy, 0, rows - position.h),
  };
}

/** `position` with its bottom-right corner moved by whole cells. */
export function resizedOnPlan(
  position: RoomPosition,
  dw: number,
  dh: number,
  rows: number = MAX_GRID_ROWS,
): RoomPosition {
  const { x, y, w, h } = position;
  return {
    x,
    y,
    w: clamp(w + dw, Math.min(MIN_ROOM_SPAN, w), GRID_COLS - x),
    h: clamp(h + dh, Math.min(MIN_ROOM_SPAN, h), Math.min(GRID_ROWS, rows - y)),
  };
}

/** Whether a position is made of whole cells, all of them on the plan. */
export function isOnPlan({ x, y, w, h }: RoomPosition): boolean {
  return (
    [x, y, w, h].every(Number.isInteger) &&
    x >= 0 &&
    y >= 0 &&
    w >= 1 &&
    h >= 1 &&
    h <= GRID_ROWS &&
    x + w <= GRID_COLS &&
    y + h <= MAX_GRID_ROWS
  );
}

/**
 * Whether a room may take `position`: on the plan, and over no other room.
 *
 * Shrinking is always allowed. Older palaces hold rooms that already overlap,
 * and refusing the smaller size there would refuse the way out.
 */
export function canPlace(
  rooms: Room[],
  room: Room,
  position: RoomPosition,
): boolean {
  const { x, y, w, h } = position;
  if (!isOnPlan(position)) return false;

  const now = room.position;
  const shrinks = x === now.x && y === now.y && w <= now.w && h <= now.h;
  return (
    shrinks ||
    !rooms.some(
      (other) => other.id !== room.id && overlaps(other.position, position),
    )
  );
}

/**
 * The nearest spot the room fits in, going one way in a straight line, or
 * `null` when there is none. A neighbour is stepped over rather than being the
 * end of the road: on a full plan that would leave the keyboard nowhere to go.
 */
export function nextSpot(
  rooms: Room[],
  room: Room,
  direction: Direction,
): RoomPosition | null {
  const step = STEP[direction];
  let position = room.position;
  for (;;) {
    const next = movedOnPlan(position, step.x, step.y);
    if (samePosition(next, position)) return null;
    if (canPlace(rooms, room, next)) return next;
    position = next;
  }
}

/** The room one cell larger or smaller, or `null` when it cannot be. */
export function nextSize(
  rooms: Room[],
  room: Room,
  direction: Direction,
): RoomPosition | null {
  const step = STEP[direction];
  const next = resizedOnPlan(room.position, step.x, step.y);
  if (samePosition(next, room.position)) return null;
  return canPlace(rooms, room, next) ? next : null;
}

/** A position in words, for the status line: "column 3, row 2, 3 by 2". */
export function describePosition({ x, y, w, h }: RoomPosition): string {
  return `column ${x + 1}, row ${y + 1}, ${w} by ${h}`;
}

/** How close to an edge a drag has to be before the plan scrolls, in px. */
const EDGE = 64;
/** How far into that a hand may drift without meaning it. */
const EDGE_SLACK = 16;

/**
 * How hard a drag pulls the plan along one axis, from -1 to 1.
 *
 * `reached` is the range the pointer has covered since the press. A room picked
 * up beside an edge has to be taken towards it from there, or a sideways move
 * would carry the plan along with every unsteady pixel.
 */
export function edgePull(
  at: number,
  reached: { min: number; max: number },
  start: number,
  end: number,
): number {
  const pull = (beyond: number, reach: number) =>
    clamp(
      (beyond - EDGE_SLACK) / (Math.max(reach, 2 * EDGE_SLACK) - EDGE_SLACK),
      0,
      1,
    );
  const low = Math.min(start + EDGE, reached.max);
  const high = Math.max(end - EDGE, reached.min);
  return pull(at - high, end - high) - pull(low - at, low - start);
}
