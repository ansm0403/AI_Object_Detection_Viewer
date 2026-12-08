import { describe, expect, it } from 'vitest';
import { depthToColor } from '@/lib/geometry/depth-color';
import { egoToThree, sensorToGlobal, type Pose as GeometryPose } from '@/lib/geometry/transforms';
import { makeColorRamp, makeSensorToRender, transformSweep } from './point-transform';
import type { Pose } from './types';

// The LIDAR_TOP calibration of nuScenes-mini scene-0916 (from the recording bundle's index.json).
const CALIB: Pose = {
  translation: [0.943713, 0.0, 1.84023],
  rotation: [0.7077955119163518, -0.006492242056004365, 0.010646214713995808, -0.7063073142877817],
};
const IDENTITY: GeometryPose = { translation: [0, 0, 0], rotation: [1, 0, 0, 0] };

/** Deterministic pseudo-random int16 points. */
function sweep(count: number, seed = 1): Int16Array {
  const out = new Int16Array(count * 3);
  let s = seed;
  for (let i = 0; i < out.length; i += 1) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    out[i] = (s % 20001) - 10000; // ±100 m at 1 cm
  }
  return out;
}
const bytes = (ints: Int16Array) => new Uint8Array(ints.buffer, ints.byteOffset, ints.byteLength);

/** The app's own path for one point: sensor → car (ego at the origin) → render frame. */
function reference(x: number, y: number, z: number, unit: number): [number, number, number] {
  return egoToThree(sensorToGlobal([x * unit, y * unit, z * unit], CALIB as GeometryPose, IDENTITY));
}

describe('transformSweep', () => {
  const ramp = makeColorRamp();

  it('puts every point where the app\'s own transform puts it', () => {
    const ints = sweep(500);
    const positions = new Float32Array(500 * 3);
    const colors = new Uint8Array(500 * 3);
    const result = transformSweep(bytes(ints), 500, makeSensorToRender(CALIB, 0.01), ramp, positions, colors);

    expect(result.count).toBe(500);
    expect(result.truncated).toBe(0);
    let worst = 0;
    for (let i = 0; i < 500; i += 1) {
      const want = reference(ints[i * 3], ints[i * 3 + 1], ints[i * 3 + 2], 0.01);
      for (let a = 0; a < 3; a += 1) worst = Math.max(worst, Math.abs(positions[i * 3 + a] - want[a]));
    }
    // float32 holds about 7 digits: at 100 m that is well under a tenth of a millimetre.
    expect(worst).toBeLessThan(1e-4);
  });

  it('applies the unit: the same integers at 5 cm steps land five times as far from the sensor', () => {
    const ints = new Int16Array([100, 0, 0]);
    const a = new Float32Array(3);
    const b = new Float32Array(3);
    const noOffset: Pose = { translation: [0, 0, 0], rotation: CALIB.rotation };
    transformSweep(bytes(ints), 1, makeSensorToRender(noOffset, 0.01), ramp, a, new Uint8Array(3));
    transformSweep(bytes(ints), 1, makeSensorToRender(noOffset, 0.05), ramp, b, new Uint8Array(3));
    for (let i = 0; i < 3; i += 1) expect(b[i]).toBeCloseTo(a[i] * 5, 5);
  });

  it('with an identity calibration it is exactly the axis flip (x, y, z) → (-y, z, -x)', () => {
    const ints = new Int16Array([100, 200, 300]);
    const positions = new Float32Array(3);
    transformSweep(bytes(ints), 1, makeSensorToRender({ translation: [0, 0, 0], rotation: [1, 0, 0, 0] }, 0.01), ramp, positions, new Uint8Array(3));
    expect(Array.from(positions)).toEqual([-2, 3, -1].map((v) => Math.fround(v)));
  });

  it('colours each point like the keyframe view does: depthToColor over this sweep\'s own z range', () => {
    const ints = sweep(300, 7);
    const positions = new Float32Array(900);
    const colors = new Uint8Array(900);
    const { minZ, maxZ } = transformSweep(bytes(ints), 300, makeSensorToRender(CALIB, 0.01), ramp, positions, colors);

    let zMin = Infinity;
    let zMax = -Infinity;
    for (let i = 0; i < 300; i += 1) {
      zMin = Math.min(zMin, positions[i * 3 + 2]);
      zMax = Math.max(zMax, positions[i * 3 + 2]);
    }
    expect(minZ).toBe(zMin);
    expect(maxZ).toBe(zMax);
    for (let i = 0; i < 300; i += 1) {
      const want = depthToColor(positions[i * 3 + 2], minZ, maxZ);
      for (let a = 0; a < 3; a += 1) {
        // A 256-step table: at most one step of the ramp plus rounding to a byte.
        expect(Math.abs(colors[i * 3 + a] - want[a] * 255)).toBeLessThanOrEqual(2);
      }
    }
  });

  it('all points at the same depth get the ramp\'s middle colour (no division by zero)', () => {
    const ints = new Int16Array([0, 100, 0, 0, 200, 0]); // same sensor x → same render z with an identity calibration
    const colors = new Uint8Array(6);
    transformSweep(bytes(ints), 2, makeSensorToRender({ translation: [0, 0, 0], rotation: [1, 0, 0, 0] }, 0.01), ramp, new Float32Array(6), colors);
    const middle = depthToColor(0.5, 0, 1).map((v) => v * 255);
    for (let a = 0; a < 3; a += 1) {
      expect(Math.abs(colors[a] - middle[a])).toBeLessThanOrEqual(2);
      expect(colors[a + 3]).toBe(colors[a]);
    }
  });

  it('reads a payload that starts at an odd byte offset (a slice of a decoded message)', () => {
    const ints = sweep(50, 3);
    const shifted = new Uint8Array(1 + ints.byteLength);
    shifted.set(bytes(ints), 1);
    const odd = shifted.subarray(1);
    expect(odd.byteOffset % 2).toBe(1);

    const even = new Float32Array(150);
    const fromOdd = new Float32Array(150);
    const m = makeSensorToRender(CALIB, 0.01);
    transformSweep(bytes(ints), 50, m, ramp, even, new Uint8Array(150));
    transformSweep(odd, 50, m, ramp, fromOdd, new Uint8Array(150));
    expect(Array.from(fromOdd)).toEqual(Array.from(even));
  });

  it('given a scratch buffer, an odd-offset payload is copied into it instead of into new memory', () => {
    const ints = sweep(50, 3);
    const shifted = new Uint8Array(1 + ints.byteLength);
    shifted.set(bytes(ints), 1);
    const odd = shifted.subarray(1);
    const scratch = new Uint8Array(50 * 6);
    const m = makeSensorToRender(CALIB, 0.01);

    const plain = new Float32Array(150);
    const viaScratch = new Float32Array(150);
    transformSweep(bytes(ints), 50, m, ramp, plain, new Uint8Array(150));
    transformSweep(odd, 50, m, ramp, viaScratch, new Uint8Array(150), scratch);

    expect(Array.from(viaScratch)).toEqual(Array.from(plain));
    // The scratch buffer now holds the payload: it was the one that was read.
    expect(Array.from(scratch)).toEqual(Array.from(bytes(ints)));

    // A scratch buffer that is too small is not used (and nothing is written past it).
    const small = new Uint8Array(12).fill(9);
    const again = new Float32Array(150);
    transformSweep(odd, 50, m, ramp, again, new Uint8Array(150), small);
    expect(Array.from(again)).toEqual(Array.from(plain));
    expect(Array.from(small)).toEqual(new Array(12).fill(9));
  });

  it('never writes past the buffers: extra points are left out and counted', () => {
    const ints = sweep(10);
    const positions = new Float32Array(4 * 3 + 3).fill(-1);
    const colors = new Uint8Array(4 * 3);
    const result = transformSweep(bytes(ints), 10, makeSensorToRender(CALIB, 0.01), ramp, positions.subarray(0, 12), colors);
    expect(result).toMatchObject({ count: 4, truncated: 6 });
    expect(Array.from(positions.subarray(12))).toEqual([-1, -1, -1]);
  });

  it('does not trust the declared count over the bytes that are really there', () => {
    const ints = sweep(3);
    const result = transformSweep(bytes(ints), 1000, makeSensorToRender(CALIB, 0.01), ramp, new Float32Array(3000), new Uint8Array(3000));
    expect(result.count).toBe(3);
  });

  it('an empty sweep is not an error', () => {
    expect(transformSweep(new Uint8Array(0), 0, makeSensorToRender(CALIB, 0.01), ramp, new Float32Array(3), new Uint8Array(3))).toEqual({ count: 0, truncated: 0, minZ: 0, maxZ: 1 });
  });
});

describe('makeColorRamp', () => {
  it('starts and ends on the palette of the keyframe view', () => {
    const ramp = makeColorRamp();
    const near = depthToColor(0, 0, 1).map((v) => Math.round(v * 255));
    const far = depthToColor(1, 0, 1).map((v) => Math.round(v * 255));
    expect(Array.from(ramp.subarray(0, 3))).toEqual(near);
    expect(Array.from(ramp.subarray(ramp.length - 3))).toEqual(far);
    expect(ramp.length).toBe(256 * 3);
  });
});
