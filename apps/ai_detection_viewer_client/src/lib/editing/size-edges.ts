import type { BevPoint, Footprint } from './bev';

/**
 * (usage finding #26) Which edges of the box a size field is about, so the
 * views can light them while the field is hovered or focused.
 *
 * A box's Length is front to back, its Width left to right — the box's own
 * axes, not the screen's (27% of the boxes are wider than they are long, and
 * a box can face any way). In the top view:
 *  - width:  the front (sky) edge and the back edge — each as long as the width;
 *  - length: the left and the right edge — each as long as the length.
 *
 * Pure math (Immutable Rule #3).
 */
export type SizeField = 'length' | 'width';

/** A place for the size's name: next to the middle of an edge, pushed out of the box. */
export type SizePlace = {
  /** The middle of the edge, in top-view points. */
  at: BevPoint;
  /** Unit vector, in the top view, from that edge out of the box: the name goes that way. */
  outward: BevPoint;
};

export type SizeEdges = {
  /** The two edges whose length is the size, in top-view points. */
  edges: readonly [readonly [BevPoint, BevPoint], readonly [BevPoint, BevPoint]];
  /**
   * Where the name may go, best first. The view takes the first one that is
   * clear of what else it shows (`placeSizeLabel`).
   */
  places: readonly SizePlace[];
};

const unit = (v: BevPoint, fallback: BevPoint): BevPoint => {
  const n = Math.hypot(v[0], v[1]);
  return n > 1e-9 ? [v[0] / n, v[1] / n] : fallback;
};

/**
 * The edges of `field` and where its name may go, best first.
 *  - width: next to the BACK edge (the rotate knob sits out of the front),
 *    then the front edge.
 *  - length: next to the side edge whose outside faces more to the right of
 *    the screen (the view's name tag and legend are on its left), then the
 *    other side.
 * The two remaining edges come last: a name beside the box beats one on top
 * of the legend.
 */
export function sizeEdgesOf(footprint: Footprint, field: SizeField): SizeEdges {
  const [frontLeft, frontRight, backRight, backLeft] = footprint.corners;
  const { center, sides, forward } = footprint;
  // Perpendicular to the front, as a fallback for a box with no width on screen.
  const sideways: BevPoint = [-forward[1], forward[0]];
  const leftOut = unit([sides.left[0] - center[0], sides.left[1] - center[1]], sideways);
  const rightOut = unit([sides.right[0] - center[0], sides.right[1] - center[1]], [-sideways[0], -sideways[1]]);
  const back: SizePlace = { at: sides.back, outward: [-forward[0] || 0, -forward[1] || 0] };
  const front: SizePlace = { at: sides.front, outward: forward };
  const right: SizePlace = { at: sides.right, outward: rightOut };
  const left: SizePlace = { at: sides.left, outward: leftOut };
  const [nearSide, farSide] = rightOut[0] >= leftOut[0] ? [right, left] : [left, right];
  if (field === 'width') {
    return {
      edges: [
        [frontLeft, frontRight],
        [backRight, backLeft],
      ],
      places: [back, front, nearSide, farSide],
    };
  }
  return {
    edges: [
      [frontRight, backRight],
      [backLeft, frontLeft],
    ],
    places: [nearSide, farSide, back, front],
  };
}

/** A rectangle in pixels of the view. */
export type PxRect = { left: number; top: number; right: number; bottom: number };

const overlaps = (a: PxRect, b: PxRect) =>
  !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);

const pointInPolygon = (x: number, y: number, polygon: readonly (readonly [number, number])[]) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** Do the segments p–q and r–s cross? */
const crosses = (
  p: readonly [number, number],
  q: readonly [number, number],
  r: readonly [number, number],
  s: readonly [number, number],
) => {
  const side = (a: readonly [number, number], b: readonly [number, number], c: readonly [number, number]) =>
    Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0;
};

/** Does the rectangle touch the polygon (lie inside it, hold it, or cross an edge)? */
function touchesPolygon(rect: PxRect, polygon: readonly (readonly [number, number])[]): boolean {
  if (polygon.length < 3) return false;
  const corners: [number, number][] = [
    [rect.left, rect.top],
    [rect.right, rect.top],
    [rect.right, rect.bottom],
    [rect.left, rect.bottom],
  ];
  if (corners.some(([x, y]) => pointInPolygon(x, y, polygon))) return true;
  if (polygon.some(([x, y]) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) return true;
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < polygon.length; j += 1) {
      if (crosses(corners[i], corners[(i + 1) % 4], polygon[j], polygon[(j + 1) % polygon.length])) return true;
    }
  }
  return false;
}

/**
 * Where the size's name goes, in pixels of the view (its CENTRE).
 *
 * Each place (already in pixels) is tried in turn: the name is pushed `gap`
 * beyond the edge plus half of its own extent in that direction, kept inside
 * the view, and taken if it is clear of every `keepOut` rectangle (the view's
 * name tag, legend, scale bar, knob…) and of the box itself. When none is
 * clear the first place is used — a name that covers something is still
 * better than none, and the box is always more than one place to look.
 */
export function placeSizeLabel(
  places: readonly { at: readonly [number, number]; outward: readonly [number, number] }[],
  label: { width: number; height: number },
  view: { width: number; height: number },
  keepOut: readonly PxRect[],
  box: readonly (readonly [number, number])[],
  { gap = 10, margin = 4 }: { gap?: number; margin?: number } = {},
): { x: number; y: number } | null {
  if (places.length === 0) return null;
  const clamp = (v: number, half: number, extent: number) =>
    Math.min(Math.max(v, half + margin), Math.max(half + margin, extent - half - margin));
  const centreOf = ({ at, outward: [ox, oy] }: (typeof places)[number]) => {
    const reach = gap + (Math.abs(ox) * label.width) / 2 + (Math.abs(oy) * label.height) / 2;
    return {
      x: clamp(at[0] + ox * reach, label.width / 2, view.width),
      y: clamp(at[1] + oy * reach, label.height / 2, view.height),
    };
  };
  for (const place of places) {
    const c = centreOf(place);
    const rect = {
      left: c.x - label.width / 2,
      right: c.x + label.width / 2,
      top: c.y - label.height / 2,
      bottom: c.y + label.height / 2,
    };
    if (!keepOut.some((k) => overlaps(rect, k)) && !touchesPolygon(rect, box)) return c;
  }
  return centreOf(places[0]);
}

/** The name written next to the lit edge: "Width 4.74 m". */
export function sizeEdgeLabel(field: SizeField, metres: number): string {
  return `${field === 'width' ? 'Width' : 'Length'} ${metres.toFixed(2)} m`;
}
