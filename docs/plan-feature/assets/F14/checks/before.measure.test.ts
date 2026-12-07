// F14 step 0 — the "before" number.
//
// Question: what does TODAY's way of showing a point cloud cost if it is fed full LiDAR sweeps
// (about 34,700 points, 20 per second) instead of thinned keyframes (about 5,400 points, 2 per second)?
//
// It runs the app's own functions, in the order the app runs them for one frame:
//   1. JSON.parse of a points file                          (lib/data/fetch-json: response.json())
//   2. parseNuScenesPoints → one {x, y, z} object per point  (lib/nuscenes/parser)
//   3. the body of PointCloud's useMemo: selectVisiblePoints, depthRange, two new Float32Array,
//      depthToColor per point                                (components/viewer-3d/PointCloud.tsx)
// Not measured here: creating the THREE.BufferGeometry and uploading it to the GPU, and React.
//
// This is a measurement, not a test of behaviour. It is kept in docs/plan-feature/assets/F14/checks/
// and copied into src/lib/replay/ only to run it (vitest resolves the `@/` imports):
//   npx vitest run src/lib/replay/before.measure.test.ts
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { expect, it } from 'vitest';
import { depthRange, depthToColor } from '@/lib/geometry';
import { parseNuScenesPoints } from '@/lib/nuscenes/parser';
import { selectVisiblePoints } from '@/lib/selectors/visible-detections';

const BUNDLE = process.env.REPLAY_BUNDLE ?? 'C:/data/sets/nuscenes_replay/scene-0916';
const SWEEPS = 100;

function stats(values: number[]): string {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  return `median ${at(0.5).toFixed(2)} ms, p95 ${at(0.95).toFixed(2)} ms, max ${sorted[sorted.length - 1].toFixed(2)} ms`;
}

it('measures today\'s per-frame point path on full sweeps', () => {
  const index = JSON.parse(readFileSync(`${BUNDLE}/index.json`, 'utf8'));
  const lidar = index.messages.filter((m: { channel: string }) => m.channel === 'lidar').slice(0, SWEEPS);
  const fd = openSync(`${BUNDLE}/data.bin`, 'r');

  const parseJson: number[] = [];
  const toObjects: number[] = [];
  const toArrays: number[] = [];
  const total: number[] = [];
  let jsonBytes = 0;
  let points = 0;

  for (const entry of lidar) {
    const buffer = Buffer.alloc(entry.length);
    readSync(fd, buffer, 0, entry.length, entry.offset);
    const ints = new Int16Array(buffer.buffer, buffer.byteOffset, entry.length / 2);
    // Today's file format: metres with 3 decimals, as a flat JSON array.
    const flat = Array.from(ints, (v) => Math.round(v * 10) / 1000);
    const pose = { translation: entry.egoPose.translation, rotation: entry.egoPose.rotation };
    const text = JSON.stringify({
      token: 't',
      frameEgoPose: pose,
      lidar: { points: flat, egoPose: pose, calibratedSensor: index.lidar.calibratedSensor },
    });
    jsonBytes += text.length;

    const t0 = performance.now();
    const raw = JSON.parse(text);
    const t1 = performance.now();
    const parsed = parseNuScenesPoints(raw, 't');
    const t2 = performance.now();
    if (!parsed) throw new Error('points file was rejected');
    const visible = selectVisiblePoints(parsed, undefined);
    const [zMin, zMax] = depthRange(parsed);
    const positions = new Float32Array(visible.length * 3);
    const colors = new Float32Array(visible.length * 3);
    for (let i = 0; i < visible.length; i += 1) {
      positions[i * 3] = visible[i].x;
      positions[i * 3 + 1] = visible[i].y;
      positions[i * 3 + 2] = visible[i].z;
      const [r, g, b] = depthToColor(visible[i].z, zMin, zMax);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }
    const t3 = performance.now();

    parseJson.push(t1 - t0);
    toObjects.push(t2 - t1);
    toArrays.push(t3 - t2);
    total.push(t3 - t0);
    points += parsed.length;
    expect(positions.length).toBe(parsed.length * 3);
  }
  closeSync(fd);

  const mean = total.reduce((a, b) => a + b, 0) / total.length;
  console.log(
    [
      `sweeps measured: ${lidar.length}, points per sweep: ${(points / lidar.length).toFixed(0)}`,
      `the same sweep as today's JSON: ${(jsonBytes / lidar.length / 1024).toFixed(0)} KB (binary int16 on the wire: ${(lidar[0].length / 1024).toFixed(0)} KB)`,
      `1 JSON.parse              ${stats(parseJson)}`,
      `2 objects + coordinates   ${stats(toObjects)}`,
      `3 arrays + colours        ${stats(toArrays)}`,
      `  whole path per sweep    ${stats(total)}`,
      `at 20 sweeps per second: ${(mean * 20).toFixed(0)} ms of every 1000 ms on the screen's thread (mean ${mean.toFixed(2)} ms per sweep)`,
      `objects created per second: ${(points / lidar.length * 20).toFixed(0)} point objects (plus as many 3-number arrays in the conversions)`,
    ].join('\n'),
  );
});
