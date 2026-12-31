import { describe, expect, it } from "vitest";
import { clampZoom, fitTransform, stepAround } from "@/lib/graph-view";

const CENTRE = { x: 480, y: 320 };
const VIEW = { w: 1024, h: 736 };

describe("fitTransform", () => {
  it("has nothing to frame in an empty graph", () => {
    expect(fitTransform([], VIEW, CENTRE)).toBeNull();
  });

  it("holds a layout the size a thousand objects settle into", () => {
    const points = [
      { x: -1450, y: -1610 },
      { x: 2410, y: 2250 },
    ];
    const { x, y, k } = fitTransform(points, VIEW, CENTRE)!;
    for (const point of points) {
      expect(Math.abs(point.x * k + x - CENTRE.x)).toBeLessThan(VIEW.w / 2);
      expect(Math.abs(point.y * k + y - CENTRE.y)).toBeLessThan(VIEW.h / 2);
    }
  });

  it("does not blow a single node up to fill the window", () => {
    expect(fitTransform([{ x: 0, y: 0 }], VIEW, CENTRE)!.k).toBe(2);
  });

  it("never fits at a zoom the zoom buttons would then jump away from", () => {
    const { k } = fitTransform([{ x: 0 }, { x: 3000 }], VIEW, CENTRE)!;
    expect(clampZoom(k)).toBe(k);
  });

  it("keeps clear of what floats over the canvas", () => {
    const points = [
      { x: -900, y: -500 },
      { x: 900, y: 500 },
    ];
    const insets = { top: 100, right: 250, bottom: 0, left: 0 };
    const { x, y, k } = fitTransform(points, VIEW, CENTRE, insets)!;
    for (const point of points) {
      const across = point.x * k + x - CENTRE.x;
      const down = point.y * k + y - CENTRE.y;
      expect(across).toBeGreaterThan(-VIEW.w / 2);
      expect(across).toBeLessThan(VIEW.w / 2 - insets.right);
      expect(down).toBeGreaterThan(-VIEW.h / 2 + insets.top);
      expect(down).toBeLessThan(VIEW.h / 2);
    }
  });
});

describe("stepAround", () => {
  const ids = ["a", "b", "c"];

  it("visits every id and comes back round", () => {
    const seen: (string | null)[] = [];
    let at: string | null = null;
    for (let i = 0; i < 4; i += 1) {
      at = stepAround(ids, at, 1);
      seen.push(at);
    }
    expect(seen).toEqual(["a", "b", "c", "a"]);
  });

  it("enters from the end when stepping backwards from outside", () => {
    expect(stepAround(ids, null, -1)).toBe("c");
    expect(stepAround(ids, "elsewhere", -1)).toBe("c");
    expect(stepAround(ids, "a", -1)).toBe("c");
  });

  it("has nowhere to go in an empty list", () => {
    expect(stepAround([], "a", 1)).toBeNull();
  });
});
