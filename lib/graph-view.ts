/** Framing and traversal rules for the knowledge graph. */

export interface Transform {
  x: number;
  y: number;
  k: number;
}

/**
 * How far out the graph zooms. Low enough to hold a few thousand nodes: at the
 * old floor of 0.4, "Fit everything" left half of a thousand-node palace
 * outside the window.
 */
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 3;

/** Closest that fitting zooms in, so three nodes do not fill the screen. */
const MAX_FIT_ZOOM = 2;
const FIT_PADDING = 48;

export function clampZoom(k: number, max: number = MAX_ZOOM): number {
  return Math.min(max, Math.max(MIN_ZOOM, k));
}

/** The transform that centres every point on `centre` inside `view`. */
export function fitTransform(
  points: readonly { x?: number; y?: number }[],
  view: { w: number; h: number },
  centre: { x: number; y: number },
): Transform | null {
  if (points.length === 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const { x = 0, y = 0 } of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }

  const k = clampZoom(
    Math.min(
      view.w / (maxX - minX + FIT_PADDING * 2),
      view.h / (maxY - minY + FIT_PADDING * 2),
    ),
    MAX_FIT_ZOOM,
  );
  return {
    k,
    x: centre.x - ((minX + maxX) / 2) * k,
    y: centre.y - ((minY + maxY) / 2) * k,
  };
}

/**
 * The next id when stepping `delta` around `ids`, wrapping at both ends.
 *
 * `current` may be absent from the list — standing on the hub itself, about to
 * visit its neighbours — in which case stepping enters from the near end.
 */
export function stepAround(
  ids: readonly string[],
  current: string | null,
  delta: 1 | -1,
): string | null {
  if (ids.length === 0) return null;
  const index = current === null ? -1 : ids.indexOf(current);
  if (index === -1) return delta === 1 ? ids[0] : ids[ids.length - 1];
  return ids[(index + delta + ids.length) % ids.length];
}
