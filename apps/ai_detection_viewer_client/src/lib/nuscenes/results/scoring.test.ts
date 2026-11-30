import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { matchFrames } from '@/lib/detection3d/match';
import { scoreMatching } from '@/lib/detection3d/metrics';
import { countOutcomes, countsByFrame } from '@/lib/detection3d/outcomes';
import type { ModelBox3D } from '@/lib/detection3d';
import { parseSceneCatalog } from '../catalog';
import { parseNuScenes } from '../parser';
import { publicFile, readPublicJson } from '../test-helpers';
import { DETECTION_CLASSES } from './classes';
import { buildResultFile } from './read-file';
import { NUSCENES_DETECTION_RULES, NUSCENES_ERROR_NAMES } from './rules';
import { createResultScanner } from './scanner';
import { labelVelocity, scoringFramesOf } from './scoring-input';

describe('the nuScenes rule table', () => {
  const rules = NUSCENES_DETECTION_RULES;

  it('is detection_cvpr_2019.json: ranges, thresholds, cut-offs, limit, weight', () => {
    expect(rules.classRange).toEqual({
      car: 50,
      truck: 50,
      bus: 50,
      trailer: 50,
      construction_vehicle: 50,
      pedestrian: 40,
      motorcycle: 40,
      bicycle: 40,
      traffic_cone: 30,
      barrier: 30,
    });
    expect(rules.matchThresholds).toEqual([0.5, 1, 2, 4]);
    expect(rules.errorThreshold).toBe(2);
    expect(rules.minRecall).toBe(0.1);
    expect(rules.minPrecision).toBe(0.1);
    expect(rules.maxBoxesPerFrame).toBe(500);
    expect(rules.meanApWeight).toBe(5);
  });

  it('covers every class, in the benchmark’s order, and measures its errors at one of its thresholds', () => {
    expect(rules.classes).toEqual(DETECTION_CLASSES);
    expect(Object.keys(rules.classRange).sort()).toEqual([...rules.classes].sort());
    expect(rules.matchThresholds).toContain(rules.errorThreshold);
  });

  it('reports the five errors in the benchmark’s order, with its exceptions', () => {
    expect(rules.errors).toEqual(['trans', 'scale', 'orient', 'vel', 'attr']);
    expect(rules.errorsNotScored).toEqual({ traffic_cone: ['attr', 'vel', 'orient'], barrier: ['attr', 'vel'] });
    expect(rules.headingPeriod).toEqual({ barrier: Math.PI });
    expect(Object.keys(NUSCENES_ERROR_NAMES)).toEqual([...rules.errors]);
  });

  it('measures distance between centres over the ground only', () => {
    const at = (x: number, y: number, z: number) => ({ center: [x, y, z] as [number, number, number], size: [1, 1, 1] as [number, number, number], rotation: [1, 0, 0, 0] as [number, number, number, number] });
    expect(rules.distance(at(0, 0, 0), at(3, 4, 100))).toBe(5);
  });

  it('drops pointless labels and bikes in racks', () => {
    expect(rules.dropLabelsWithoutPoints).toBe(true);
    expect(rules.regionExcludedClasses).toEqual(['bicycle', 'motorcycle']);
  });
});

describe('labelVelocity (devkit box_velocity)', () => {
  const at = (frameIndex: number, x: number, seconds: number | undefined) => ({
    frameIndex,
    center: [x, 2 * x, 0] as [number, number, number],
    time: seconds === undefined ? undefined : seconds * 1e6,
  });

  it('between the frame before and the frame after, when both exist', () => {
    const v = labelVelocity([at(0, 0, 10), at(1, 5, 10.5), at(2, 4, 11)], 1);
    expect(v?.[0]).toBeCloseTo(4, 9);
    expect(v?.[1]).toBeCloseTo(8, 9);
  });

  it('from this frame to the one neighbour it has', () => {
    expect(labelVelocity([at(0, 0, 10), at(1, 5, 10.5)], 0)?.[0]).toBeCloseTo(10, 9);
    expect(labelVelocity([at(0, 0, 10), at(1, 5, 10.5)], 1)?.[0]).toBeCloseTo(10, 9);
  });

  it('is unknown for an object seen once', () => {
    expect(labelVelocity([at(3, 1, 10)], 0)).toBeNull();
  });

  it('is unknown when the frames are too far apart: 1.5 s one-sided, 3 s across both', () => {
    expect(labelVelocity([at(0, 0, 10), at(1, 5, 11.5)], 0)).not.toBeNull(); // exactly 1.5 s is allowed
    expect(labelVelocity([at(0, 0, 10), at(1, 5, 11.51)], 0)).toBeNull();
    expect(labelVelocity([at(0, 0, 10), at(1, 5, 11.4), at(2, 9, 13)], 1)).not.toBeNull();
    expect(labelVelocity([at(0, 0, 10), at(1, 5, 11.4), at(2, 9, 13.01)], 1)).toBeNull();
  });

  it('is unknown without timestamps', () => {
    expect(labelVelocity([at(0, 0, undefined), at(1, 5, 10.5)], 1)).toBeNull();
  });
});

// ---- the shipped scenes and the shipped practice result
const catalog = parseSceneCatalog(readPublicJson('/sample-data/nuscenes/scenes.json'));
if (!catalog) throw new Error('scenes.json is not a catalog');
const rawScenes = catalog.scenes.map((scene) => ({ name: scene.name, raw: readPublicJson(scene.framesUrl) as { frames: RawFrame[] } }));
type RawFrame = { token: string; timestamp: number; lidar: { egoPose: { translation: number[] } }; annotations: { instanceToken: string; category: string; translation: number[]; size: number[]; rotation: number[]; numLidarPts: number; numRadarPts: number; attribute: string | null }[] };
const scenes = rawScenes.map(({ name, raw }) => ({ name, frames: parseNuScenes(raw) }));
const known = new Map(scenes.flatMap((scene) => scene.frames.map((frame) => [frame.id, scene.name] as const)));
const scanner = createResultScanner(new Set(known.keys()));
scanner.push(new Uint8Array(readFileSync(publicFile('/sample-data/nuscenes/sample-results/synthetic_3d_results.json'))));
const outcome = buildResultFile(scanner.end(), known);
if (outcome.status !== 'accepted') throw new Error(outcome.reason);
const results = outcome.results;
const scoringFrames = scoringFramesOf(scenes.map((scene) => scene.frames), results);

describe('scoringFramesOf', () => {
  it('gives the covered frames, in the file’s order', () => {
    expect(scoringFrames).toHaveLength(162);
    expect(scoringFrames.map((frame) => frame.id)).toEqual([...results.byFrame.keys()]);
  });

  it('takes every label back to the file’s own global values', () => {
    const scene = rawScenes.find((s) => s.name === 'scene-0916');
    const raw = scene?.raw.frames[18] as RawFrame;
    const built = scoringFrames.find((frame) => frame.id === raw.token);
    expect(built?.labels).toHaveLength(raw.annotations.length);
    let worst = 0;
    raw.annotations.forEach((annotation, index) => {
      const made = built?.labels[index];
      expect(made?.id).toBe(annotation.instanceToken);
      for (let k = 0; k < 3; k += 1) {
        worst = Math.max(worst, Math.abs((made?.center[k] ?? 0) - annotation.translation[k]));
        expect(made?.size[k]).toBe(annotation.size[k]);
      }
      // the same rotation: q and −q are one rotation
      const dot = annotation.rotation.reduce((sum, value, k) => sum + value * (made?.rotation[k] ?? 0), 0);
      expect(Math.abs(dot)).toBeCloseTo(1, 9);
      expect(made?.points).toBe(annotation.numLidarPts + annotation.numRadarPts);
      expect(made?.attribute).toBe(annotation.attribute);
    });
    expect(worst).toBeLessThan(1e-9);
    expect(built?.ego).toEqual([raw.lidar.egoPose.translation[0], raw.lidar.egoPose.translation[1]]);
  });

  it('names each label by its detection class, and turns bicycle racks into regions', () => {
    const racks = rawScenes.flatMap((s) => s.raw.frames).filter((frame) => results.byFrame.has(frame.token));
    const rackCount = racks.reduce((sum, frame) => sum + frame.annotations.filter((a) => a.category === 'static_object.bicycle_rack').length, 0);
    expect(scoringFrames.reduce((sum, frame) => sum + frame.regions.length, 0)).toBe(rackCount);
    const classes = new Set(scoringFrames.flatMap((frame) => frame.labels.map((label) => label.class)));
    for (const name of classes) expect(name === null || DETECTION_CLASSES.includes(name as never)).toBe(true);
    expect(classes.has('pedestrian')).toBe(true);
    expect(classes.has(null)).toBe(true);
  });

  it('gives a label its velocity from the frames around it, within its scene', () => {
    const scene = rawScenes.find((s) => s.name === 'scene-0916')?.raw.frames as RawFrame[];
    // an object that is in frames 9, 10 and 11
    const id = scene[9].annotations.find((a) => scene[8].annotations.some((b) => b.instanceToken === a.instanceToken) && scene[10].annotations.some((b) => b.instanceToken === a.instanceToken))?.instanceToken as string;
    const before = scene[8].annotations.find((a) => a.instanceToken === id) as RawFrame['annotations'][number];
    const after = scene[10].annotations.find((a) => a.instanceToken === id) as RawFrame['annotations'][number];
    const seconds = (scene[10].timestamp - scene[8].timestamp) * 1e-6;
    const made = scoringFrames.find((frame) => frame.id === scene[9].token)?.labels.find((label) => label.id === id);
    expect(made?.velocity?.[0]).toBeCloseTo((after.translation[0] - before.translation[0]) / seconds, 6);
    expect(made?.velocity?.[1]).toBeCloseTo((after.translation[1] - before.translation[1]) / seconds, 6);
  });

  it('skips scenes the file does not cover, and hands every model box of a frame on', () => {
    const covered = new Set(scoringFrames.map((frame) => known.get(frame.id)));
    expect([...covered].sort()).toEqual(['scene-0103', 'scene-0553', 'scene-0796', 'scene-0916']);
    const boxes = scoringFrames.reduce((sum, frame) => sum + frame.boxes.length, 0);
    expect(boxes).toBe(5000);
    expect(scoringFrames.every((frame) => frame.boxes === (results.byFrame.get(frame.id) as readonly ModelBox3D[]))).toBe(true);
  });
});

/**
 * The shipped practice file scored by the app, against the REFERENCE
 * calculation (`docs/plan-feature/assets/F10/checks/reference_eval2.js`): a
 * separate script that reads the ORIGINAL nuScenes tables, not the app's
 * files, and shares no code with the app. Its output for this file is
 * `assets/F10/2026-11-30_stepB/reference2_synthetic.txt`; the numbers below
 * are copied from there.
 *
 * (The file is synthetic — made from the labels. The numbers mean nothing
 * about any model; they pin the CALCULATION.)
 */
describe('the practice file, scored by the benchmark’s rules', () => {
  const matching = matchFrames(scoringFrames, NUSCENES_DETECTION_RULES);
  const frameIdsOf = (scene: string) => new Set(scenes.find((s) => s.name === scene)?.frames.map((frame) => frame.id));

  it('scores the same boxes as the reference: 4,831 labels and 4,634 model boxes of 162 frames', () => {
    const labels = matching.frames.reduce((sum, frame) => sum + frame.labels.length, 0);
    const boxes = matching.frames.reduce((sum, frame) => sum + frame.boxes.length, 0);
    const left = { class: 0, range: 0, points: 0, region: 0 };
    const boxesLeft = { class: 0, range: 0, points: 0, region: 0 };
    for (const frame of matching.frames) {
      for (const why of frame.labelExclusions.values()) left[why] += 1;
      for (const why of frame.boxExclusions.values()) boxesLeft[why] += 1;
    }
    expect(labels).toBe(4831);
    expect(left).toEqual({ class: 114, range: 1740, points: 536, region: 0 });
    expect(boxes).toBe(4634);
    expect(boxesLeft).toEqual({ class: 0, range: 366, points: 0, region: 0 });
  });

  it('counts at 2 m: 3,446 found / 1,385 missed / 392 false alarms at 0.30; 3,509 / 1,322 / 1,125 at 0.10', () => {
    expect(countOutcomes(countsByFrame(matching, 2, 0.3))).toMatchObject({ found: 3446, missed: 1385, falseAlarm: 392, frames: 162 });
    expect(countOutcomes(countsByFrame(matching, 2, 0.1))).toMatchObject({ found: 3509, missed: 1322, falseAlarm: 1125 });
  });

  it('AP per class, mAP 0.6178 (0.6864 over the 9 labelled classes)', () => {
    const scores = scoreMatching(matching);
    const expected: Record<string, [number, number, number]> = {
      // class: [labels, boxes, mean AP]
      car: [2424, 2296, 0.616],
      truck: [172, 214, 0.667],
      bus: [86, 93, 0.802],
      trailer: [41, 47, 0.889],
      construction_vehicle: [0, 0, 0],
      pedestrian: [1427, 1302, 0.689],
      motorcycle: [227, 206, 0.622],
      bicycle: [50, 50, 0.522],
      traffic_cone: [35, 31, 0.544],
      barrier: [369, 395, 0.827],
    };
    for (const score of scores.classes) {
      const [labels, boxes, ap] = expected[score.class];
      expect(score.labels).toBe(labels);
      expect(score.boxes).toBe(boxes);
      expect(Math.abs(score.meanAp - ap)).toBeLessThan(0.0005);
    }
    expect(scores.meanAp.toFixed(4)).toBe('0.6178');
    expect(scores.meanApLabelled?.toFixed(4)).toBe('0.6864');
    expect(scores.labelledClasses).toBe(9);
  });

  it('the five errors and NDS 0.6188', () => {
    const scores = scoreMatching(matching);
    expect(scores.errors.trans.toFixed(4)).toBe('0.2964');
    expect(scores.errors.scale.toFixed(4)).toBe('0.2013');
    expect(scores.errors.orient.toFixed(4)).toBe('0.2221');
    expect(scores.errors.vel.toFixed(4)).toBe('1.6606');
    expect(scores.errors.attr.toFixed(4)).toBe('0.1816');
    expect(scores.combined.toFixed(4)).toBe('0.6188');
    // a velocity error above 1 m/s gives no credit, not a negative one
    expect(scores.errorScores.vel).toBe(0);
  });

  it('one scene (scene-0916): the classes it has no label of pull mAP down to 0.3576; 0.5960 over its 6 classes', () => {
    const scope = frameIdsOf('scene-0916');
    const scores = scoreMatching(matching, scope);
    expect(scores.meanAp.toFixed(4)).toBe('0.3576');
    expect(scores.meanApLabelled?.toFixed(4)).toBe('0.5960');
    expect(scores.labelledClasses).toBe(6);
    expect(scores.combined.toFixed(4)).toBe('0.4278');
    expect(scores.errors.vel.toFixed(4)).toBe('0.7623');
    expect(scores.errors.attr.toFixed(4)).toBe('0.3269');
    expect(countOutcomes(countsByFrame(matching, 2, 0.3), scope)).toMatchObject({ found: 1343, missed: 561, falseAlarm: 153, frames: 41 });
  });
});
