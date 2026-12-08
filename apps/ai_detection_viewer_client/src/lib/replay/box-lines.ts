/**
 * F14 — the twelve edges of a 3D box as line-segment vertices, written into a
 * caller-owned Float32Array.
 *
 * The keyframe view draws each box as its own object (one draw call per box).
 * The stream redraws every box 20 times a second, so all boxes go into ONE
 * line-segments object whose vertex buffer is rewritten in place: one draw call,
 * no objects created per box per sweep.
 *
 * A box is `Detection3D['bbox3D']`: centre, size along its own axes, and a
 * rotation quaternion [x, y, z, w] — already in the render frame.
 *
 * Pure, no three.js.
 */

/** Floats one box occupies: 12 edges x 2 ends x 3 coordinates. */
export const FLOATS_PER_BOX = 72;
/** Vertices one box occupies. */
export const VERTICES_PER_BOX = 24;

/** Corner signs, and the 12 pairs of corners that share an edge. */
const SIGNS: readonly (readonly [number, number, number])[] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const corners = new Float64Array(24); // scratch: 8 corners x 3

/**
 * Writes one box's 24 edge vertices at `out[offset…offset + 72)`.
 * @returns false (and writes nothing) when the box does not fit in `out`.
 */
export function writeBoxEdges(
  center: readonly [number, number, number],
  size: readonly [number, number, number],
  rotation: readonly [number, number, number, number] | undefined,
  out: Float32Array,
  offset: number,
): boolean {
  if (offset < 0 || offset + FLOATS_PER_BOX > out.length) return false;
  const [qx, qy, qz, qw] = rotation ?? [0, 0, 0, 1];
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  for (let c = 0; c < 8; c += 1) {
    const x = SIGNS[c][0] * hx;
    const y = SIGNS[c][1] * hy;
    const z = SIGNS[c][2] * hz;
    // v' = v + 2w (q × v) + 2 q × (q × v)
    const cx = qy * z - qz * y;
    const cy = qz * x - qx * z;
    const cz = qx * y - qy * x;
    corners[c * 3] = center[0] + x + 2 * (qw * cx + (qy * cz - qz * cy));
    corners[c * 3 + 1] = center[1] + y + 2 * (qw * cy + (qz * cx - qx * cz));
    corners[c * 3 + 2] = center[2] + z + 2 * (qw * cz + (qx * cy - qy * cx));
  }
  let o = offset;
  for (const [a, b] of EDGES) {
    out[o] = corners[a * 3];
    out[o + 1] = corners[a * 3 + 1];
    out[o + 2] = corners[a * 3 + 2];
    out[o + 3] = corners[b * 3];
    out[o + 4] = corners[b * 3 + 1];
    out[o + 5] = corners[b * 3 + 2];
    o += 6;
  }
  return true;
}
