import { describe, expect, it } from "vitest";
import {
  drawnPosition,
  linkMidpoint,
  linkPath,
  movedBy,
  nearestEdgeDirection,
  stubEnd,
  toPixels,
} from "@/lib/canvas-links";

const SIZE = { width: 800, height: 400 };

describe("toPixels", () => {
  it("maps a percentage position onto the measured canvas", () => {
    expect(toPixels({ x: 50, y: 50 }, SIZE)).toEqual({ x: 400, y: 200 });
    expect(toPixels({ x: 0, y: 100 }, SIZE)).toEqual({ x: 0, y: 400 });
  });
});

describe("drawnPosition", () => {
  const canvas = { left: 100, top: 50, width: 800, height: 400 };
  const centredOn = (x: number, y: number) => ({
    left: 100 + x - 90,
    top: 50 + y - 60,
    width: 180,
    height: 120,
  });

  it("is the stored position, exactly, for a card drawn on it", () => {
    const stored = { x: 33.3, y: 50 };
    expect(drawnPosition(stored, centredOn(266.4, 200.4), canvas)).toEqual(
      stored,
    );
  });

  it("is where the card is held, on the axis it is held on", () => {
    const stored = { x: 50, y: 5 };
    expect(drawnPosition(stored, centredOn(400, 60), canvas)).toEqual({
      x: 50,
      y: 15,
    });
  });

  it("does not divide by a canvas that has not been laid out", () => {
    const stored = { x: 50, y: 5 };
    const nothing = { left: 0, top: 0, width: 0, height: 0 };
    expect(drawnPosition(stored, centredOn(0, 0), nothing)).toBe(stored);
  });
});

describe("linkPath", () => {
  it("starts and ends at the two objects", () => {
    const path = linkPath({ x: 10, y: 20 }, { x: 110, y: 220 });
    expect(path.startsWith("M 10 20 ")).toBe(true);
    expect(path.endsWith(" 110 220")).toBe(true);
  });

  it("bows off the straight line rather than drawing a chord", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    const straight = linkMidpoint(a, b, 0);
    const bowed = linkMidpoint(a, b);
    expect(straight).toEqual({ x: 50, y: 0 });
    expect(bowed.y).not.toBe(0);
    expect(bowed.x).toBeCloseTo(50);
  });

  it("is stable for identical endpoints instead of producing NaN", () => {
    const path = linkPath({ x: 5, y: 5 }, { x: 5, y: 5 });
    expect(path).not.toContain("NaN");
  });
});

describe("linkMidpoint", () => {
  it("sits on the curve, not on the chord", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 100 };
    const mid = linkMidpoint(a, b);
    // Bow is perpendicular, so a vertical link bows sideways.
    expect(mid.y).toBeCloseTo(50);
    expect(Math.abs(mid.x)).toBeGreaterThan(0);
  });
});

describe("nearestEdgeDirection", () => {
  it("points at whichever edge is closest", () => {
    expect(nearestEdgeDirection({ x: 10, y: 200 }, SIZE)).toEqual({
      x: -1,
      y: 0,
    });
    expect(nearestEdgeDirection({ x: 790, y: 200 }, SIZE)).toEqual({
      x: 1,
      y: 0,
    });
    expect(nearestEdgeDirection({ x: 400, y: 5 }, SIZE)).toEqual({
      x: 0,
      y: -1,
    });
    expect(nearestEdgeDirection({ x: 400, y: 395 }, SIZE)).toEqual({
      x: 0,
      y: 1,
    });
  });
});

describe("stubEnd", () => {
  it("extends from the object toward that edge", () => {
    expect(stubEnd({ x: 20, y: 200 }, SIZE, 30)).toEqual({ x: -10, y: 200 });
  });
});

describe("movedBy", () => {
  it("moves by the distance dragged, wherever the card was held", () => {
    expect(movedBy({ x: 50, y: 50 }, { x: 80, y: -40 }, SIZE)).toEqual({
      x: 60,
      y: 40,
    });
  });

  it("stops at the edge of the canvas", () => {
    expect(movedBy({ x: 50, y: 50 }, { x: -9999, y: 9999 }, SIZE)).toEqual({
      x: 3,
      y: 97,
    });
  });

  it("stays put on a canvas that has not been measured", () => {
    const at = { x: 50, y: 50 };
    expect(movedBy(at, { x: 10, y: 10 }, { width: 0, height: 0 })).toEqual(at);
  });
});
