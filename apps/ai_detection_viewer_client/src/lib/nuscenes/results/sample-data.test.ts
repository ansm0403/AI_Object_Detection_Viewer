import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseNuScenes } from '../parser';
import { parseSceneCatalog } from '../catalog';
import { publicFile, readPublicJson } from '../test-helpers';
import { DETECTION_CLASS_SET } from './classes';
import { placeModelBoxes } from './place';
import { buildResultFile, type KnownFrames } from './read-file';
import { createResultScanner } from './scanner';

/**
 * The shipped practice result (`sample-results/synthetic_3d_results.json`,
 * made from the labels by `scripts/make_sample_results.py`) read by the app's
 * own reader, against the shipped scenes. Locks what the file is to what the
 * screen will say about it: 162 frames, 5,000 boxes, the four validation
 * scenes, and "synthetic".
 */
const SAMPLE = '/sample-data/nuscenes/sample-results/synthetic_3d_results.json';
const bytes = new Uint8Array(readFileSync(publicFile(SAMPLE)));
const whole = JSON.parse(new TextDecoder().decode(bytes)) as {
  meta: Record<string, unknown>;
  results: Record<string, unknown[]>;
};

const catalog = parseSceneCatalog(readPublicJson('/sample-data/nuscenes/scenes.json'));
if (!catalog) throw new Error('scenes.json is not a catalog');
const framesByScene = catalog.scenes.map((scene) => ({
  scene,
  frames: parseNuScenes(readPublicJson(scene.framesUrl)),
}));
const known: KnownFrames = new Map(
  framesByScene.flatMap(({ scene, frames }) => frames.map((frame) => [frame.id, scene.name] as const)),
);

function scanIn(chunk: number) {
  const scanner = createResultScanner(new Set(known.keys()));
  for (let i = 0; i < bytes.length; i += chunk) scanner.push(bytes.subarray(i, i + chunk));
  return scanner.end();
}

describe('the shipped practice result file', () => {
  const scan = scanIn(64 * 1024);

  it('is scanned to exactly what JSON.parse reads, whatever the chunk size', () => {
    expect(scan.framesInFile).toBe(Object.keys(whole.results).length);
    expect(scan.frames.size).toBe(Object.keys(whole.results).length);
    for (const [token, boxes] of Object.entries(whole.results)) {
      expect(scan.frames.get(token)).toEqual(boxes);
    }
    expect(scan.meta).toEqual(whole.meta);
    const odd = scanIn(4099);
    expect([...odd.frames]).toEqual([...scan.frames]);
    expect(odd.boxesInFile).toBe(scan.boxesInFile);
  });

  it('is accepted whole: 162 frames, 5,000 boxes, nothing skipped or left out', () => {
    const outcome = buildResultFile(scan, known, DETECTION_CLASS_SET);
    if (outcome.status !== 'accepted') throw new Error(outcome.reason);
    const { summary, results } = outcome;
    expect(known.size).toBe(404);
    expect(summary.framesInFile).toBe(162);
    expect(summary.framesUsed).toBe(162);
    expect(summary.framesSkipped).toBe(0);
    expect(summary.framesNotCovered).toBe(242);
    expect(summary.boxesInFile).toBe(5000);
    expect(summary.boxesRead).toBe(5000);
    expect(summary.boxesLeftOut).toBe(0);
    expect(results.byFrame.size).toBe(162);
    expect(summary.scoreMin).toBeGreaterThanOrEqual(0);
    expect(summary.scoreMax).toBeLessThanOrEqual(1);
    for (const { name } of summary.classes) expect(DETECTION_CLASS_SET.has(name)).toBe(true);
  });

  it('covers exactly the scenes of the validation split, every frame of them', () => {
    const outcome = buildResultFile(scan, known);
    if (outcome.status !== 'accepted') throw new Error(outcome.reason);
    const splitOf = new Map(catalog.scenes.map((scene) => [scene.name, scene.split]));
    for (const coverage of outcome.summary.scenes) {
      if (splitOf.get(coverage.scene) === 'val') expect(coverage.framesUsed).toBe(coverage.frames);
      else expect(coverage.framesUsed).toBe(0);
    }
    expect(outcome.summary.scenes.filter((s) => s.framesUsed > 0).map((s) => s.scene).sort()).toEqual([
      'scene-0103',
      'scene-0553',
      'scene-0796',
      'scene-0916',
    ]);
  });

  it('says about itself that it is not a model’s output', () => {
    const outcome = buildResultFile(scan, known);
    if (outcome.status !== 'accepted') throw new Error(outcome.reason);
    expect(outcome.summary.synthetic).toBe(true);
  });

  it('places its boxes near the labels they were made from (the same conversion as the labels)', () => {
    const outcome = buildResultFile(scan, known);
    if (outcome.status !== 'accepted') throw new Error(outcome.reason);
    const frames = framesByScene.find(({ scene }) => scene.name === 'scene-0916')?.frames ?? [];
    let near = 0;
    let total = 0;
    for (const frame of frames) {
      const placed = placeModelBoxes(outcome.results.byFrame.get(frame.id) ?? [], frame);
      for (const { box, bbox3D } of placed) {
        if (box.score < 0.5) continue;
        total += 1;
        const hit = frame.detections3D.some(
          (label) =>
            Math.hypot(
              label.bbox3D.center[0] - bbox3D.center[0],
              label.bbox3D.center[1] - bbox3D.center[1],
              label.bbox3D.center[2] - bbox3D.center[2],
            ) < 2,
        );
        if (hit) near += 1;
      }
    }
    // The file was made by moving labels a little: a wrong frame, axis order or
    // quaternion order would leave almost none of them near a label.
    expect(total).toBeGreaterThan(300);
    expect(near / total).toBeGreaterThan(0.9);
  });
});
