import type { QuatWXYZ, Vec3 } from './types';

/**
 * (F10 step B) The little quaternion math scoring needs, on plain tuples.
 *
 * Not three.js: scoring must not depend on a renderer (it is plain numbers and
 * could run in a Worker), and `lib/geometry/transforms` is built on three.js'
 * classes. Quaternions are [w, x, y, z] — the order of a result file.
 */

/** A quaternion scaled to length 1 (what every use as a rotation assumes). */
export function unitQuat(q: QuatWXYZ): QuatWXYZ {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/** The inverse rotation of a unit quaternion. */
export function conjugate(q: QuatWXYZ): QuatWXYZ {
  return [q[0], -q[1], -q[2], -q[3]];
}

/** `v` turned by the unit quaternion `q`:  v' = v + 2w(u × v) + 2u × (u × v), u = (x, y, z). */
export function rotateVec(q: QuatWXYZ, v: Vec3): Vec3 {
  const [w, x, y, z] = q;
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  const dx = y * cz - z * cy;
  const dy = z * cx - x * cz;
  const dz = x * cy - y * cx;
  return [v[0] + 2 * (w * cx + dx), v[1] + 2 * (w * cy + dy), v[2] + 2 * (w * cz + dz)];
}

/**
 * The heading of a box seen from above: the direction its front (local +x)
 * points in, as an angle in the ground plane. devkit `quaternion_yaw`: rotate
 * [1, 0, 0] and take `atan2(y, x)`.
 */
export function yawOf(q: QuatWXYZ): number {
  const front = rotateVec(unitQuat(q), [1, 0, 0]);
  return Math.atan2(front[1], front[0]);
}

/**
 * The signed smallest difference between two angles, for headings that repeat
 * after `period` (2π normally; π for a box with no front, e.g. a barrier).
 * devkit `angle_diff`, line for line — including Python's `%`, which never
 * returns a negative number (JavaScript's does).
 */
export function angleDiff(x: number, y: number, period: number): number {
  const shifted = x - y + period / 2;
  let diff = (((shifted % period) + period) % period) - period / 2;
  if (diff > Math.PI) diff -= 2 * Math.PI;
  return diff;
}

/** Whether `point` is inside the oriented box (faces included). devkit `points_in_box`. */
export function pointInBox(
  box: { center: Vec3; size: Vec3; rotation: QuatWXYZ },
  point: Vec3,
): boolean {
  const local = rotateVec(conjugate(unitQuat(box.rotation)), [
    point[0] - box.center[0],
    point[1] - box.center[1],
    point[2] - box.center[2],
  ]);
  const [width, length, height] = box.size;
  return (
    Math.abs(local[0]) <= length / 2 && Math.abs(local[1]) <= width / 2 && Math.abs(local[2]) <= height / 2
  );
}
