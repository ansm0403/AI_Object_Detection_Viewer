import { BOX_EDGES, boxCornersEgo } from './projection';
import type { QuatXYZW, Vec3 } from './transforms';

/**
 * (F10) The wireframe of a box as plain line segments, so that MANY boxes can
 * be put into ONE three.js object.
 *
 * `BBox3D` draws a label as its own object (a group, a wire, a click target):
 * one draw call per box. Model boxes come by the hundred — the public Megvii
 * result has up to 145 in a frame — and one object each took the frame from 74
 * draw calls to 215 (measured 2026-11-30). Written out as segments, all of them
 * are a single `LineSegments`: +1 draw call, whatever their number.
 *
 * Pure math (Immutable Rule #3). The box is taken in whatever frame its centre
 * and rotation are given in — here always the render frame of `Detection3D.bbox3D`.
 */

const IDENTITY: QuatXYZW = [0, 0, 0, 1];

export type WireBox = {
  center: Vec3;
  /** Extents along the box's own x, y, z axes (what a `boxGeometry` takes). */
  size: Vec3;
  /** [x, y, z, w]; absent = no rotation. */
  rotation?: QuatXYZW;
};

/**
 * The 12 edges of a box: 12 × 2 points × 3 numbers = 72 numbers, each edge as
 * [ax, ay, az, bx, by, bz]. Edge order is `BOX_EDGES`, corner order
 * `boxCornersEgo` — the same corners the camera view draws.
 */
export function boxWireSegments(box: WireBox): number[] {
  const corners = boxCornersEgo(box.center, box.size, box.rotation ?? IDENTITY);
  const out: number[] = [];
  for (const [a, b] of BOX_EDGES) {
    out.push(corners[a][0], corners[a][1], corners[a][2], corners[b][0], corners[b][1], corners[b][2]);
  }
  return out;
}

/** How long a dash and the gap after it are, in the units of the segments (metres). */
export type DashPattern = { dash: number; gap: number };

export const MODEL_BOX_DASH: DashPattern = { dash: 0.4, gap: 0.28 };

/**
 * Cut line segments into dashes.
 *
 * Every segment STARTS and ENDS with a dash, so a dashed box keeps its eight
 * corners — both for the eye (the corners are what gives a wire box its shape)
 * and for checking: each corner of the box is a vertex of the result. The
 * pattern is stretched or squeezed a little per segment to make that come out
 * even: a segment gets `n ≥ 2` dashes and `n − 1` gaps in the ratio of
 * `pattern`, where `n` is whatever number brings the dash closest to its
 * nominal length. A segment of zero length is dropped.
 *
 * (three.js has dashed lines of its own — `LineDashedMaterial` — but they need
 * a per-vertex distance and restart at every vertex, which leaves corners bare
 * on short edges. Dashes in the geometry keep one plain line material.)
 */
export function dashSegments(
  segments: ArrayLike<number>,
  pattern: DashPattern = MODEL_BOX_DASH,
): number[] {
  const { dash, gap } = pattern;
  const out: number[] = [];
  for (let i = 0; i + 5 < segments.length; i += 6) {
    const ax = segments[i];
    const ay = segments[i + 1];
    const az = segments[i + 2];
    const dx = segments[i + 3] - ax;
    const dy = segments[i + 4] - ay;
    const dz = segments[i + 5] - az;
    const length = Math.hypot(dx, dy, dz);
    if (!(length > 0)) continue;
    // n dashes + (n − 1) gaps fill the segment:  n·dash + (n − 1)·gap ≈ length.
    const count = Math.max(2, Math.round((length + gap) / (dash + gap)));
    const unit = 1 / (count * dash + (count - 1) * gap); // of the segment, per metre of pattern
    const dashT = dash * unit;
    const stepT = (dash + gap) * unit;
    for (let k = 0; k < count; k += 1) {
      const t0 = k * stepT;
      // The last dash ends exactly on the far corner (no rounding leftover).
      const t1 = k === count - 1 ? 1 : t0 + dashT;
      out.push(ax + dx * t0, ay + dy * t0, az + dz * t0, ax + dx * t1, ay + dy * t1, az + dz * t1);
    }
  }
  return out;
}
