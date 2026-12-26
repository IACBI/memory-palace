import { describe, expect, it } from "vitest";
import {
  canPlace,
  describePosition,
  edgePull,
  findFreeSlot,
  findOpenSlot,
  GRID_COLS,
  GRID_ROWS,
  gridRows,
  MAX_GRID_ROWS,
  MIN_ROOM_SPAN,
  movedOnPlan,
  nextSize,
  nextSpot,
  resizedOnPlan,
} from "@/lib/layout";
import { makeRoom } from "../factories";

/** Fills the whole grid with 1x1 rooms. */
function fullGrid() {
  const rooms = [];
  for (let y = 0; y < GRID_ROWS; y += 1) {
    for (let x = 0; x < GRID_COLS; x += 1) {
      rooms.push(makeRoom({ position: { x, y, w: 1, h: 1 } }));
    }
  }
  return rooms;
}

describe("findFreeSlot", () => {
  it("places the first room at the origin", () => {
    expect(findFreeSlot([], 2, 2)).toEqual({ x: 0, y: 0, w: 2, h: 2 });
  });

  it("scans left-to-right before moving down a row", () => {
    const rooms = [makeRoom({ position: { x: 0, y: 0, w: 2, h: 2 } })];
    expect(findFreeSlot(rooms, 2, 2)).toEqual({ x: 2, y: 0, w: 2, h: 2 });
  });

  it("moves to the next row once the first is full", () => {
    const rooms = [];
    for (let x = 0; x < GRID_COLS; x += 2) {
      rooms.push(makeRoom({ position: { x, y: 0, w: 2, h: 2 } }));
    }
    expect(findFreeSlot(rooms, 2, 2)).toEqual({ x: 0, y: 2, w: 2, h: 2 });
  });

  it("never overlaps an existing room", () => {
    const rooms = [makeRoom({ position: { x: 1, y: 0, w: 3, h: 3 } })];
    const slot = findFreeSlot(rooms, 2, 2);
    const overlaps =
      slot.x < 4 && slot.x + slot.w > 1 && slot.y < 3 && slot.y + slot.h > 0;
    expect(overlaps).toBe(false);
  });

  it("degrades through the size chain when the requested size will not fit", () => {
    // Leave exactly one free column on the right, so only a 1-wide room fits.
    const rooms = [];
    for (let y = 0; y < GRID_ROWS; y += 1) {
      rooms.push(makeRoom({ position: { x: 0, y, w: GRID_COLS - 1, h: 1 } }));
    }
    const slot = findFreeSlot(rooms, 4, 4);
    expect(slot.w).toBe(1);
    expect(slot.x).toBe(GRID_COLS - 1);
  });

  it("prefers 2x2 over smaller sizes when the request does not fit", () => {
    // Occupy the top three rows, leaving five — too few for a 6-tall room,
    // but plenty for the 2x2 next in the size chain.
    const rooms = [];
    for (let x = 0; x < GRID_COLS; x += 1) {
      rooms.push(makeRoom({ position: { x, y: 0, w: 1, h: 3 } }));
    }
    const slot = findFreeSlot(rooms, 6, 6);
    expect(slot).toEqual({ x: 0, y: 3, w: 2, h: 2 });
  });

  it("falls back to the origin at the requested size when the grid is full", () => {
    expect(findFreeSlot(fullGrid(), 3, 3)).toEqual({ x: 0, y: 0, w: 3, h: 3 });
  });

  it("keeps every slot inside the grid bounds", () => {
    const rooms = [makeRoom({ position: { x: 0, y: 0, w: 10, h: 8 } })];
    const slot = findFreeSlot(rooms, 2, 2);
    expect(slot.x + slot.w).toBeLessThanOrEqual(GRID_COLS);
    expect(slot.y + slot.h).toBeLessThanOrEqual(GRID_ROWS);
  });
});

describe("findOpenSlot", () => {
  it("agrees with findFreeSlot while the grid has room", () => {
    expect(findOpenSlot([], 2, 2)).toEqual({ x: 0, y: 0, w: 2, h: 2 });
  });

  it("adds a row to a full grid instead of covering the first room", () => {
    expect(findOpenSlot(fullGrid(), 2, 2)).toEqual({
      x: 0,
      y: GRID_ROWS,
      w: 2,
      h: 2,
    });
  });

  it("keeps placing rooms side by side past the first window", () => {
    const rooms = fullGrid();
    for (let i = 0; i < 20; i += 1) {
      const slot = findOpenSlot(rooms, 2, 2);
      const taken = rooms.some(
        ({ position: p }) =>
          slot.x < p.x + p.w &&
          slot.x + slot.w > p.x &&
          slot.y < p.y + p.h &&
          slot.y + slot.h > p.y,
      );
      expect(taken).toBe(false);
      expect(slot.x + slot.w).toBeLessThanOrEqual(GRID_COLS);
      rooms.push(makeRoom({ position: slot }));
    }
    // Six to a row of two: twenty rooms need four, not twenty.
    expect(gridRows(rooms)).toBe(GRID_ROWS + 8);
  });
});

describe("gridRows", () => {
  it("is never less than a window's worth", () => {
    expect(gridRows([])).toBe(GRID_ROWS);
  });
});

const at = (x: number, y: number, w = 2, h = 2) =>
  makeRoom({ position: { x, y, w, h } });

describe("movedOnPlan", () => {
  it("stops at every edge without changing the size", () => {
    const position = { x: 5, y: 3, w: 4, h: 3 };
    expect(movedOnPlan(position, -99, -99)).toEqual({ x: 0, y: 0, w: 4, h: 3 });
    expect(movedOnPlan(position, 99, 99, 12)).toEqual({
      x: GRID_COLS - 4,
      y: 9,
      w: 4,
      h: 3,
    });
  });

  it("never goes past the last row the plan can have", () => {
    const { y, h } = movedOnPlan({ x: 0, y: 0, w: 2, h: 2 }, 0, 1e9);
    expect(y + h).toBe(MAX_GRID_ROWS);
  });
});

describe("resizedOnPlan", () => {
  it("keeps the top-left corner and stops at the plan's edge", () => {
    expect(resizedOnPlan({ x: 9, y: 1, w: 2, h: 2 }, 99, 99)).toEqual({
      x: 9,
      y: 1,
      w: 3,
      h: GRID_ROWS,
    });
  });

  it("does not grow past the rows it is given", () => {
    expect(resizedOnPlan({ x: 0, y: 5, w: 2, h: 2 }, 0, 99, 8).h).toBe(3);
  });

  it("does not shrink below the smallest useful room", () => {
    const { w, h } = resizedOnPlan({ x: 0, y: 0, w: 5, h: 5 }, -99, -99);
    expect([w, h]).toEqual([MIN_ROOM_SPAN, MIN_ROOM_SPAN]);
  });

  it("leaves a room that is already smaller as it is", () => {
    const tiny = { x: 0, y: 0, w: 1, h: 1 };
    expect(resizedOnPlan(tiny, -1, -1)).toEqual(tiny);
    expect(resizedOnPlan(tiny, 1, 0)).toEqual({ x: 0, y: 0, w: 2, h: 1 });
  });
});

describe("canPlace", () => {
  it("refuses a spot another room touches, and allows one beside it", () => {
    const room = at(0, 0);
    const rooms = [room, at(4, 0)];
    expect(canPlace(rooms, room, { x: 3, y: 1, w: 2, h: 2 })).toBe(false);
    expect(canPlace(rooms, room, { x: 2, y: 0, w: 2, h: 2 })).toBe(true);
  });

  it("does not count the room's own cells against it", () => {
    const room = at(0, 0, 4, 4);
    expect(canPlace([room], room, { x: 1, y: 1, w: 4, h: 4 })).toBe(true);
  });

  it.each([
    [{ x: -1, y: 0, w: 2, h: 2 }],
    [{ x: 11, y: 0, w: 2, h: 2 }],
    [{ x: 0, y: MAX_GRID_ROWS - 1, w: 2, h: 2 }],
    [{ x: 0, y: 0, w: 2, h: GRID_ROWS + 1 }],
    [{ x: 0, y: 0, w: 0, h: 2 }],
    [{ x: 4.5, y: 0, w: 2, h: 2 }],
  ])("refuses a position off the plan: %o", (position) => {
    const room = at(0, 0);
    expect(canPlace([room], room, position)).toBe(false);
  });

  it("lets overlapping rooms shrink or leave, but not overlap elsewhere", () => {
    const room = at(0, 0, 4, 4);
    const rooms = [room, at(0, 0, 4, 4)];
    expect(canPlace(rooms, room, { x: 0, y: 0, w: 3, h: 4 })).toBe(true);
    expect(canPlace(rooms, room, { x: 4, y: 0, w: 4, h: 4 })).toBe(true);
    expect(canPlace(rooms, room, { x: 1, y: 0, w: 4, h: 4 })).toBe(false);
    expect(canPlace(rooms, room, { x: 0, y: 0, w: 5, h: 4 })).toBe(false);
  });
});

describe("nextSpot", () => {
  it("moves one cell when nothing is in the way", () => {
    const room = at(3, 3);
    expect(nextSpot([room], room, "left")).toMatchObject({ x: 2, y: 3 });
    expect(nextSpot([room], room, "up")).toMatchObject({ x: 3, y: 2 });
  });

  it("jumps over a neighbour to the first spot past it", () => {
    const room = at(0, 0);
    const rooms = [room, at(2, 0, 3, 2)];
    expect(nextSpot(rooms, room, "right")).toMatchObject({ x: 5, y: 0 });
  });

  it("passes over a gap too small for the room", () => {
    const room = at(0, 0);
    const rooms = [room, at(2, 0), at(5, 0)];
    expect(nextSpot(rooms, room, "right")).toMatchObject({ x: 7, y: 0 });
  });

  it("answers null when no spot is left that way", () => {
    const room = at(0, 0);
    const rooms = [room, at(2, 0, 10, 2)];
    expect(nextSpot(rooms, room, "right")).toBeNull();
    expect(nextSpot(rooms, room, "left")).toBeNull();
  });

  it("always finds room below, on a new row if need be", () => {
    const rooms = fullGrid();
    expect(nextSpot(rooms, rooms[0], "down")).toMatchObject({
      x: 0,
      y: GRID_ROWS,
    });
  });

  it("separates two rooms in the same place", () => {
    const room = at(0, 0);
    expect(nextSpot([room, at(0, 0)], room, "right")).toMatchObject({ x: 2 });
  });
});

describe("nextSize", () => {
  it("grows and shrinks by one cell", () => {
    const room = at(0, 0, 3, 3);
    expect(nextSize([room], room, "right")).toMatchObject({ w: 4, h: 3 });
    expect(nextSize([room], room, "up")).toMatchObject({ w: 3, h: 2 });
  });

  it("answers null at a neighbour, an edge or the smallest size", () => {
    const room = at(0, 0);
    expect(nextSize([room, at(2, 0)], room, "right")).toBeNull();
    expect(nextSize([room], room, "left")).toBeNull();
    const wide = at(0, 0, GRID_COLS, GRID_ROWS);
    expect(nextSize([wide], wide, "right")).toBeNull();
    expect(nextSize([wide], wide, "down")).toBeNull();
  });
});

describe("describePosition", () => {
  it("counts from one, as people do", () => {
    expect(describePosition({ x: 2, y: 1, w: 3, h: 2 })).toBe(
      "column 3, row 2, 3 by 2",
    );
  });
});

describe("edgePull", () => {
  /** The pull at the last of a drag's points, on a view from 0 to 1000. */
  const pull = (...points: number[]) =>
    edgePull(
      points.at(-1)!,
      { min: Math.min(...points), max: Math.max(...points) },
      0,
      1000,
    );

  it("pulls towards the edge a drag has reached, harder the closer it is", () => {
    expect(pull(300, 500)).toBeCloseTo(0);
    expect(pull(300, 970)).toBeGreaterThan(0);
    expect(pull(300, 990)).toBeGreaterThan(pull(300, 970));
    expect(pull(300, 1200)).toBe(1);
    expect(pull(300, -5)).toBe(-1);
  });

  it("ignores a hand that drifts beside the edge it started from", () => {
    expect(pull(960, 970)).toBeCloseTo(0);
    expect(pull(40, 30)).toBeCloseTo(0);
    expect(pull(960, 1000)).toBe(1);
  });

  it("stays still for a drag that began at an edge and left it", () => {
    expect(pull(990, 980)).toBeCloseTo(0);
    expect(pull(10, 20)).toBeCloseTo(0);
  });

  it("counts a drag that left the edge and came back in full", () => {
    expect(pull(990, 700, 990)).toBeCloseTo(pull(300, 990));
  });
});
