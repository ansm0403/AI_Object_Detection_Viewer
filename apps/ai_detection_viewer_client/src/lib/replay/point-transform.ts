/**
 * F14 — one LiDAR sweep from the wire (int16, sensor frame) to what the 3D view
 * draws (float32 positions in the render frame + one colour per point).
 *
 * Why not reuse `lib/nuscenes/parser`'s `buildLidarPoints`? That path makes one
 * `{x, y, z}` object and several short arrays PER POINT. Measured on real sweeps
 * (34,724 points): 7.7 ms for the objects alone, 14.3 ms for the whole path, and
 * about 690,000 objects a second at 20 sweeps a second
 * (docs/plan-feature/assets/F14/2026-12-08_step0/result.md). Here the same math
 * runs over typed arrays that are allocated once and reused: no object per point.
 *
 * The math is the same as the app's (tests compare the two):
 *   p_ego    = R_calib · p_sensor + t_calib      sensor → car (lib/geometry `sensorToGlobal`, first hop)
 *   p_render = (-y, z, -x) of p_ego              car → the y-up render frame (`egoToThree`)
 * Both are fixed for a scene, so they are folded into one 3x4 matrix up front.
 *
 * The render frame is the car AT THE MOMENT OF THIS SWEEP (the car sits at the
 * origin). Boxes are brought into the same frame with that sweep's ego pose
 * (`box-track.ts`), so points and boxes agree without a detour through the map
 * frame.
 *
 * Pure, no three.js (it runs in the Web Worker).
 */
import { depthToColor } from '@/lib/geometry/depth-color';
import type { Pose } from './types';

/** A 3x4 matrix, row by row: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]. */
export type SensorToRender = Float64Array;

/**
 * Folds "sensor → car" (the calibration) and "car → render frame" (the axis
 * flip) into one matrix. `unitM` (metres per int16 step) is folded in too, so
 * the hot loop multiplies the raw integers directly.
 */
export function makeSensorToRender(calibratedSensor: Pose, unitM: number): SensorToRender {
  const [w, x, y, z] = calibratedSensor.rotation;
  const [tx, ty, tz] = calibratedSensor.translation;
  // Rotation matrix of a unit quaternion (rows of R_calib).
  const r00 = 1 - 2 * (y * y + z * z);
  const r01 = 2 * (x * y - z * w);
  const r02 = 2 * (x * z + y * w);
  const r10 = 2 * (x * y + z * w);
  const r11 = 1 - 2 * (x * x + z * z);
  const r12 = 2 * (y * z - x * w);
  const r20 = 2 * (x * z - y * w);
  const r21 = 2 * (y * z + x * w);
  const r22 = 1 - 2 * (x * x + y * y);
  // egoToThree: render = (-ego.y, ego.z, -ego.x). Row 0 of the result is -(row 1 of R), and so on.
  const m = new Float64Array(12);
  m[0] = -r10 * unitM; m[1] = -r11 * unitM; m[2] = -r12 * unitM; m[3] = -ty;
  m[4] = r20 * unitM; m[5] = r21 * unitM; m[6] = r22 * unitM; m[7] = tz;
  m[8] = -r00 * unitM; m[9] = -r01 * unitM; m[10] = -r02 * unitM; m[11] = -tx;
  return m;
}

/** How many steps the colour ramp has. Each point's colour is looked up, not computed. */
const RAMP_STEPS = 256;

/**
 * The app's depth ramp (`depthToColor`) as a table of RAMP_STEPS x RGB bytes.
 * Built once; the colours are the ones the keyframe view uses.
 */
export function makeColorRamp(): Uint8Array {
  const ramp = new Uint8Array(RAMP_STEPS * 3);
  for (let i = 0; i < RAMP_STEPS; i += 1) {
    const [r, g, b] = depthToColor(i / (RAMP_STEPS - 1), 0, 1);
    ramp[i * 3] = Math.round(r * 255);
    ramp[i * 3 + 1] = Math.round(g * 255);
    ramp[i * 3 + 2] = Math.round(b * 255);
  }
  return ramp;
}

export type TransformResult = {
  /** Points written (the sweep's count, or the buffers' capacity if that is smaller). */
  count: number;
  /** Points that did not fit the buffers and were left out. 0 in normal use. */
  truncated: number;
  /** The range of render z the colours were fit to (same rule as the keyframe view: this sweep's own range). */
  minZ: number;
  maxZ: number;
};

/**
 * Transforms one sweep into caller-owned buffers. Allocates nothing.
 *
 * @param points     the wire payload: `pointCount` x 3 little-endian int16. It is a slice of the
 *                   decoded message and starts at an ODD byte there (byte 83 in a real sweep
 *                   message), where an Int16Array cannot look.
 * @param positions  out: x, y, z per point in the render frame (capacity = length / 3)
 * @param colors     out: r, g, b bytes per point (capacity = length / 3)
 * @param scratch    a reusable buffer (at an even offset, at least 6 bytes per point) that an
 *                   odd-offset payload is copied into — one memcpy instead of a fresh 208 KB
 *                   allocation per sweep. Without it (or if it is too small) a copy is allocated.
 */
export function transformSweep(
  points: Uint8Array,
  pointCount: number,
  matrix: SensorToRender,
  ramp: Uint8Array,
  positions: Float32Array,
  colors: Uint8Array,
  scratch?: Uint8Array,
): TransformResult {
  const available = Math.min(pointCount, Math.floor(points.byteLength / 6));
  const capacity = Math.min(Math.floor(positions.length / 3), Math.floor(colors.length / 3));
  const count = Math.min(available, capacity);
  if (count === 0) return { count: 0, truncated: available, minZ: 0, maxZ: 1 };

  // An Int16Array view needs an even byte offset.
  let aligned = points;
  if (points.byteOffset % 2 !== 0) {
    const bytes = points.subarray(0, count * 6);
    if (scratch && scratch.byteOffset % 2 === 0 && scratch.byteLength >= bytes.byteLength) {
      scratch.set(bytes);
      aligned = scratch;
    } else {
      aligned = new Uint8Array(bytes);
    }
  }
  const ints = new Int16Array(aligned.buffer, aligned.byteOffset, count * 3);

  const m0 = matrix[0], m1 = matrix[1], m2 = matrix[2], m3 = matrix[3];
  const m4 = matrix[4], m5 = matrix[5], m6 = matrix[6], m7 = matrix[7];
  const m8 = matrix[8], m9 = matrix[9], m10 = matrix[10], m11 = matrix[11];

  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0, o = 0; i < count; i += 1, o += 3) {
    const x = ints[o];
    const y = ints[o + 1];
    const z = ints[o + 2];
    positions[o] = m0 * x + m1 * y + m2 * z + m3;
    positions[o + 1] = m4 * x + m5 * y + m6 * z + m7;
    positions[o + 2] = m8 * x + m9 * y + m10 * z + m11;
    // Read the value back: the range must be that of the float32 numbers that are drawn.
    const rz = positions[o + 2];
    if (rz < minZ) minZ = rz;
    if (rz > maxZ) maxZ = rz;
  }

  // Colour by render z, fit to this sweep's own range — `depthToColor(z, minZ, maxZ)`, via the table.
  const span = maxZ - minZ;
  const scale = span > 0 ? (RAMP_STEPS - 1) / span : 0;
  const flat = span > 0 ? -1 : Math.round((RAMP_STEPS - 1) / 2) * 3;
  for (let i = 0, o = 0; i < count; i += 1, o += 3) {
    const step = flat >= 0 ? flat : Math.round((positions[o + 2] - minZ) * scale) * 3;
    colors[o] = ramp[step];
    colors[o + 1] = ramp[step + 1];
    colors[o + 2] = ramp[step + 2];
  }
  return { count, truncated: available - count, minZ, maxZ };
}
