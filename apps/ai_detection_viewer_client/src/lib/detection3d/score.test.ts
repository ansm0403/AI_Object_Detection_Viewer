import { describe, expect, it } from 'vitest';
import { labelKey, matchClass, matchFrames, matchFramesInSteps } from './match';
import { accumulate, averagePrecision, cumulativeMean, interp, meanError, scoreMatching } from './metrics';
import { countOutcomes, countsByFrame, frameOutcomes } from './outcomes';
import { prepareFrame } from './prepare';
import { angleDiff, pointInBox, yawOf } from './quat';
import { centerGroundDistance, type ScoringFrame, type ScoringLabel, type ScoringRules } from './rules';
import type { ModelBox3D, QuatWXYZ } from './types';

// A small rule table of its own — the scorer must work from the table alone.
const RULES: ScoringRules = {
  classes: ['car', 'cone', 'bike'],
  classRange: { car: 50, cone: 30, bike: 40 },
  distance: centerGroundDistance,
  matchThresholds: [1, 2],
  errorThreshold: 2,
  minRecall: 0.1,
  minPrecision: 0.1,
  dropLabelsWithoutPoints: true,
  regionExcludedClasses: ['bike'],
  errors: ['trans', 'scale', 'orient', 'vel', 'attr'],
  errorsNotScored: { cone: ['orient', 'vel', 'attr'] },
  headingPeriod: {},
  meanApWeight: 5,
  maxBoxesPerFrame: 500,
};

const yaw = (angle: number): QuatWXYZ => [Math.cos(angle / 2), 0, 0, Math.sin(angle / 2)];

const label = (id: string, x: number, y: number, over: Partial<ScoringLabel> = {}): ScoringLabel => ({
  id,
  class: 'car',
  center: [x, y, 1],
  size: [2, 4, 1.5],
  rotation: yaw(0),
  velocity: [0, 0],
  attribute: 'parked',
  points: 10,
  ...over,
});

const box = (id: string, x: number, y: number, score: number, over: Partial<ModelBox3D> = {}): ModelBox3D => ({
  id,
  frameId: 'f',
  class: 'car',
  score,
  center: [x, y, 1],
  size: [2, 4, 1.5],
  rotation: yaw(0),
  velocity: [0, 0],
  attribute: 'parked',
  ...over,
});

const frame = (id: string, labels: ScoringLabel[], boxes: ModelBox3D[], over: Partial<ScoringFrame> = {}): ScoringFrame => ({
  id,
  ego: [0, 0],
  labels,
  boxes: boxes.map((b) => ({ ...b, frameId: id })),
  regions: [],
  ...over,
});

describe('quaternion helpers', () => {
  it('yawOf is the direction of the box front seen from above', () => {
    expect(yawOf(yaw(0))).toBeCloseTo(0, 12);
    expect(yawOf(yaw(Math.PI / 2))).toBeCloseTo(Math.PI / 2, 12);
    expect(yawOf(yaw(-2))).toBeCloseTo(-2, 12);
    expect(yawOf([2, 0, 0, 0])).toBeCloseTo(0, 12); // not unit length: scaled first
  });

  it('angleDiff is the smallest signed difference, also across ±π (Python’s modulo)', () => {
    expect(angleDiff(0.1, -0.1, 2 * Math.PI)).toBeCloseTo(0.2, 12);
    expect(angleDiff(-3.1, 3.1, 2 * Math.PI)).toBeCloseTo(2 * Math.PI - 6.2, 12);
    expect(angleDiff(3.1, -3.1, 2 * Math.PI)).toBeCloseTo(6.2 - 2 * Math.PI, 12);
    // a heading that repeats after π: opposite directions are the same
    expect(Math.abs(angleDiff(Math.PI, 0, Math.PI))).toBeCloseTo(0, 12);
    expect(Math.abs(angleDiff(Math.PI / 2 + 0.1, 0, Math.PI))).toBeCloseTo(Math.PI / 2 - 0.1, 12);
  });

  it('pointInBox follows the box’s own axes and includes its faces', () => {
    const rack = { center: [10, 0, 1] as [number, number, number], size: [2, 6, 2] as [number, number, number], rotation: yaw(Math.PI / 2) };
    // length 6 lies along y after the quarter turn
    expect(pointInBox(rack, [10, 2.9, 1])).toBe(true);
    expect(pointInBox(rack, [12.9, 0, 1])).toBe(false);
    expect(pointInBox(rack, [11, 0, 1])).toBe(true); // exactly on the face (width 2 → ±1)
    expect(pointInBox(rack, [10, 0, 2.01])).toBe(false);
  });
});

describe('prepareFrame — what is left out before scoring', () => {
  it('keeps a box inside its class range and drops it AT the limit (labels and model boxes)', () => {
    const prepared = prepareFrame(
      frame('f', [label('in', 49.99, 0), label('at', 50, 0), label('out', 30, 40.01)], [box('b-in', 0, 49.99, 0.5), box('b-at', 30, 40, 0.5)]),
      RULES,
    );
    expect(prepared.labels.map((l) => l.id)).toEqual(['in']);
    expect(prepared.labelExclusions.get('at')).toBe('range');
    expect(prepared.labelExclusions.get('out')).toBe('range');
    expect(prepared.boxes.map((b) => b.id)).toEqual(['b-in']);
    expect(prepared.boxExclusions.get('b-at')).toBe('range');
  });

  it('measures the range from the vehicle, over the ground only', () => {
    const f = frame('f', [label('a', 140, 100, { center: [140, 100, 30] })], [], { ego: [100, 100] });
    expect(prepareFrame(f, RULES).labels).toHaveLength(1); // 40 m away; the 30 m of height do not count
  });

  it('uses each class’s own range', () => {
    const prepared = prepareFrame(frame('f', [label('cone', 35, 0, { class: 'cone' }), label('car', 35, 0)], []), RULES);
    expect(prepared.labels.map((l) => l.id)).toEqual(['car']);
  });

  it('drops a label with 0 points, keeps one whose points are unknown, and never drops a model box for points', () => {
    const prepared = prepareFrame(frame('f', [label('zero', 5, 0, { points: 0 }), label('unknown', 6, 0, { points: null })], [box('b', 5, 0, 0.5)]), RULES);
    expect(prepared.labels.map((l) => l.id)).toEqual(['unknown']);
    expect(prepared.labelExclusions.get('zero')).toBe('points');
    expect(prepared.boxes).toHaveLength(1);
  });

  it('drops a label of a class the table does not score', () => {
    const prepared = prepareFrame(frame('f', [label('animal', 5, 0, { class: null }), label('odd', 5, 0, { class: 'tram' })], []), RULES);
    expect([...prepared.labelExclusions.values()]).toEqual(['class', 'class']);
  });

  it('drops only the region classes inside a region — on both sides', () => {
    const region = { center: [10, 0, 1] as [number, number, number], size: [4, 4, 4] as [number, number, number], rotation: yaw(0) };
    const prepared = prepareFrame(
      frame('f', [label('bike-in', 10, 0, { class: 'bike' }), label('car-in', 10, 0), label('bike-out', 20, 0, { class: 'bike' })], [box('b-bike', 11, 1, 0.9, { class: 'bike' }), box('b-car', 11, 1, 0.9)], { regions: [region] }),
      RULES,
    );
    expect(prepared.labels.map((l) => l.id)).toEqual(['car-in', 'bike-out']);
    expect(prepared.labelExclusions.get('bike-in')).toBe('region');
    expect(prepared.boxExclusions.get('b-bike')).toBe('region');
    expect(prepared.boxes.map((b) => b.id)).toEqual(['b-car']);
  });

  it('files a box that breaks two rules under the first (range before points)', () => {
    expect(prepareFrame(frame('f', [label('x', 60, 0, { points: 0 })], []), RULES).labelExclusions.get('x')).toBe('range');
  });
});

describe('matchClass — the benchmark’s pairing', () => {
  const prepared = (labels: ScoringLabel[], boxes: ModelBox3D[]) => [prepareFrame(frame('f', labels, boxes), RULES)];

  it('lets the highest score choose first, and each box takes the nearest free label', () => {
    // two labels 1.5 m apart; the weaker box is nearer to "a" but the stronger one takes it first
    const records = matchClass(prepared([label('a', 10, 0), label('b', 11.5, 0)], [box('weak', 10.1, 0, 0.4), box('strong', 10.6, 0, 0.9)]), 'car', 2, RULES);
    expect(records.map((r) => [r.boxId, r.labelId])).toEqual([
      ['strong', 'a'],
      ['weak', 'b'],
    ]);
  });

  it('matches only BELOW the threshold, and does not go on to a farther label', () => {
    const at = matchClass(prepared([label('a', 10, 0)], [box('x', 12, 0, 0.9)]), 'car', 2, RULES);
    expect(at[0].labelId).toBeNull();
    expect(at[0].nearestLabelId).toBe('a');
    expect(at[0].nearestDistance).toBeCloseTo(2, 12);
    const below = matchClass(prepared([label('a', 10, 0)], [box('x', 11.999, 0, 0.9)]), 'car', 2, RULES);
    expect(below[0].labelId).toBe('a');
  });

  it('a second box on a taken label is a false alarm, with nothing free to point at', () => {
    const records = matchClass(prepared([label('a', 10, 0)], [box('first', 10, 0, 0.9), box('second', 10.1, 0, 0.8)]), 'car', 2, RULES);
    expect(records[1]).toMatchObject({ boxId: 'second', labelId: null, nearestLabelId: null, nearestDistance: Infinity, errors: null });
  });

  it('never pairs across classes or across frames', () => {
    const frames = [
      prepareFrame(frame('f1', [label('a', 10, 0, { class: 'cone' })], [box('car-box', 10, 0, 0.9)]), RULES),
      prepareFrame(frame('f2', [label('a', 10, 0)], []), RULES),
    ];
    expect(matchClass(frames, 'car', 2, RULES)[0].labelId).toBeNull();
  });

  it('of two labels at the same distance the earlier one wins', () => {
    const records = matchClass(prepared([label('left', 9, 0), label('right', 11, 0)], [box('x', 10, 0, 0.9)]), 'car', 2, RULES);
    expect(records[0].labelId).toBe('left');
  });

  it('breaks a tie in score like the devkit: the box that comes later goes first', () => {
    const records = matchClass(prepared([label('a', 10, 0)], [box('early', 10.5, 0, 0.5), box('late', 10.6, 0, 0.5)]), 'car', 2, RULES);
    expect(records.map((r) => r.boxId)).toEqual(['late', 'early']);
    expect(records[0].labelId).toBe('a');
  });

  it('measures the five errors of a matched pair', () => {
    const records = matchClass(
      prepared(
        [label('a', 10, 0, { velocity: [3, 0], attribute: 'moving', rotation: yaw(0.5), size: [2, 4, 1] })],
        [box('x', 10.3, 0.4, 0.9, { velocity: [0, 4], attribute: 'parked', rotation: yaw(0.2), size: [2, 2, 1] })],
      ),
      'car',
      2,
      RULES,
    );
    const errors = records[0].errors;
    expect(errors?.trans).toBeCloseTo(0.5, 12);
    expect(errors?.scale).toBeCloseTo(0.5, 12); // volumes 8 and 4, overlap 4 → IoU 4 / 8
    expect(errors?.orient).toBeCloseTo(0.3, 12);
    expect(errors?.vel).toBeCloseTo(5, 12);
    expect(errors?.attr).toBe(1);
  });

  it('cannot say a velocity or attribute error when the label (or the box) has none', () => {
    const noLabelFacts = matchClass(prepared([label('a', 10, 0, { velocity: null, attribute: null })], [box('x', 10, 0, 0.9)]), 'car', 2, RULES);
    expect(noLabelFacts[0].errors?.vel).toBeNaN();
    expect(noLabelFacts[0].errors?.attr).toBeNaN();
    const noBoxVelocity = matchClass(prepared([label('a', 10, 0)], [box('x', 10, 0, 0.9, { velocity: null, attribute: null })]), 'car', 2, RULES);
    expect(noBoxVelocity[0].errors?.vel).toBeNaN();
    expect(noBoxVelocity[0].errors?.attr).toBe(1); // the label HAS an attribute; the model named none
  });

  it('uses the heading period of the class', () => {
    const rules = { ...RULES, headingPeriod: { car: Math.PI } };
    const records = matchClass(prepared([label('a', 10, 0, { rotation: yaw(0) })], [box('x', 10, 0, 0.9, { rotation: yaw(Math.PI - 0.1) })]), 'car', 2, rules);
    expect(records[0].errors?.orient).toBeCloseTo(0.1, 12);
  });
});

describe('interp and cumulativeMean (numpy’s behaviour)', () => {
  it('interpolates, and outside the points returns the ends (or the given values)', () => {
    expect(interp([0, 0.5, 1, 1.5, 2, 3], [1, 2], [10, 20])).toEqual([10, 10, 10, 15, 20, 20]);
    expect(interp([0, 3], [1, 2], [10, 20], -1, 0)).toEqual([-1, 0]);
  });

  it('on repeated x takes the LAST point at that x, and does not interpolate on a point', () => {
    // recall stays 0.5 while false alarms come in
    expect(interp([0.5], [0.5, 0.5, 1], [1, 0.5, 0.7])).toEqual([0.5]);
    expect(interp([0.75], [0.5, 0.5, 1], [1, 0.5, 0.7])[0]).toBeCloseTo(0.6, 12);
    expect(interp([1], [0.5, 0.5, 1], [1, 0.5, 0.7])).toEqual([0.7]);
  });

  it('cumulativeMean skips NaN; all NaN is the worst error everywhere', () => {
    expect(cumulativeMean([2, 4, 6])).toEqual([2, 3, 4]);
    expect(cumulativeMean([2, Number.NaN, 6])).toEqual([2, 2, 4]);
    expect(cumulativeMean([Number.NaN, 4])).toEqual([0, 4]);
    expect(cumulativeMean([Number.NaN, Number.NaN])).toEqual([1, 1]);
  });
});

describe('AP and the errors', () => {
  const record = (score: number, matched: boolean, trans = 0.5) => ({
    boxId: `b${score}`,
    frameId: 'f',
    score,
    labelId: matched ? `l${score}` : null,
    nearestLabelId: null,
    nearestDistance: matched ? trans : Infinity,
    errors: matched ? { trans, scale: 0.1, orient: 0.2, vel: Number.NaN, attr: 0 } : null,
  });

  it('a file that finds every label with no false alarm has AP 1', () => {
    const data = accumulate([record(0.9, true), record(0.8, true)], 2, RULES);
    expect(averagePrecision(data, RULES)).toBeCloseTo(1, 12);
  });

  it('AP is the mean of (precision − 0.1) over the recall steps above 0.1, scaled by 0.9', () => {
    // 2 labels; boxes in score order: hit, false alarm, hit → precision 1, 1/2, 2/3 at recall 0.5, 0.5, 1
    const data = accumulate([record(0.9, true), record(0.8, false), record(0.7, true)], 2, RULES);
    let sum = 0;
    for (let step = 11; step <= 100; step += 1) {
      const recall = step / 100;
      const precision = recall < 0.5 ? 1 : recall === 0.5 ? 0.5 : 0.5 + ((2 / 3 - 0.5) / 0.5) * (recall - 0.5);
      sum += precision - 0.1;
    }
    expect(averagePrecision(data, RULES)).toBeCloseTo(sum / 90 / 0.9, 12);
  });

  it('precision below 0.1 counts as nothing, not as a negative', () => {
    const records = [...Array.from({ length: 30 }, (_, i) => record(0.99 - i / 100, false)), record(0.1, true)];
    expect(averagePrecision(accumulate(records, 1, RULES), RULES)).toBe(0);
  });

  it('no label of the class, or no match at all: AP 0 and every error 1', () => {
    expect(accumulate([record(0.9, false)], 0, RULES)).toBeNull();
    expect(accumulate([record(0.9, false)], 3, RULES)).toBeNull();
    expect(averagePrecision(null, RULES)).toBe(0);
    expect(meanError(null, 'trans', RULES)).toBe(1);
  });

  it('an error is 1 when the file does not get past the minimum recall', () => {
    // 1 of 20 labels found → highest recall 0.05
    const data = accumulate([record(0.9, true, 0.3)], 20, RULES);
    expect(meanError(data, 'trans', RULES)).toBe(1);
  });

  it('an error is the running mean of the matches, read at the score of each recall step', () => {
    // every label found, errors 0.2 then 0.6: the running mean is 0.2 down to score 0.9 and 0.4 at 0.5
    const data = accumulate([record(0.9, true, 0.2), record(0.5, true, 0.6)], 2, RULES);
    const value = meanError(data, 'trans', RULES);
    expect(value).toBeGreaterThan(0.2);
    expect(value).toBeLessThan(0.4);
    // an error nobody could measure is the worst everywhere
    expect(meanError(data, 'vel', RULES)).toBe(1);
    expect(meanError(data, 'attr', RULES)).toBe(0);
  });
});

describe('scoreMatching', () => {
  const frames = [
    frame('f1', [label('a', 10, 0), label('b', 20, 0), label('cone', 5, 5, { class: 'cone' })], [box('f1-1', 10.2, 0, 0.9), box('f1-2', 30, 0, 0.8), box('f1-cone', 5, 5.1, 0.7, { class: 'cone' })]),
    frame('f2', [label('a', 12, 0)], [box('f2-1', 12.1, 0, 0.6), box('f2-bike', 8, 8, 0.9, { class: 'bike' })]),
  ];
  const matching = matchFrames(frames, RULES);
  const scores = scoreMatching(matching);

  it('counts labels and boxes per class, and gives AP per threshold', () => {
    const car = scores.classes.find((c) => c.class === 'car');
    expect(car).toMatchObject({ labels: 3, boxes: 3 });
    expect(car?.ap).toHaveLength(2);
    expect(car?.meanAp).toBeCloseTo(((car?.ap[0] ?? 0) + (car?.ap[1] ?? 0)) / 2, 12);
  });

  it('mAP counts a class without labels as 0; the labelled mean leaves it out', () => {
    const bike = scores.classes.find((c) => c.class === 'bike');
    expect(bike).toMatchObject({ labels: 0, boxes: 1, meanAp: 0 });
    expect(scores.labelledClasses).toBe(2);
    expect(scores.meanAp).toBeCloseTo(scores.classes.reduce((s, c) => s + c.meanAp, 0) / 3, 12);
    expect(scores.meanApLabelled).toBeCloseTo((scores.classes[0].meanAp + scores.classes[1].meanAp) / 2, 12);
    expect(scores.meanApLabelled).toBeGreaterThan(scores.meanAp);
  });

  it('does not report the errors the table switches off for a class, and averages the rest', () => {
    const cone = scores.classes.find((c) => c.class === 'cone');
    expect(cone?.errors.orient).toBeNaN();
    expect(cone?.errors.vel).toBeNaN();
    expect(cone?.errors.attr).toBeNaN();
    expect(cone?.errors.trans).not.toBeNaN();
    // orient: car and bike report it (bike has no label → 1), cone does not
    const car = scores.classes[0];
    expect(scores.errors.orient).toBeCloseTo((car.errors.orient + 1) / 2, 12);
  });

  it('combines them: (weight · mAP + Σ max(0, 1 − error)) / (weight + number of errors)', () => {
    const sum = RULES.errors.reduce((s, name) => s + Math.max(0, 1 - scores.errors[name]), 0);
    expect(scores.combined).toBeCloseTo((5 * scores.meanAp + sum) / 10, 12);
    for (const name of RULES.errors) expect(scores.errorScores[name]).toBeGreaterThanOrEqual(0);
  });

  it('a subset of frames scores exactly as if only those frames had been matched', () => {
    const subset = scoreMatching(matching, new Set(['f1']));
    const alone = scoreMatching(matchFrames([frames[0]], RULES));
    expect(subset).toEqual(alone);
  });

  it('matched in steps it yields once per class and threshold, and ends with the same matching', () => {
    const steps = matchFramesInSteps(frames, RULES);
    let yields = 0;
    let step = steps.next();
    while (!step.done) {
      yields += 1;
      step = steps.next();
    }
    expect(yields).toBe(RULES.matchThresholds.length * RULES.classes.length);
    expect(scoreMatching(step.value)).toEqual(scores);
    expect([...step.value.byBox.get(2)?.keys() ?? []]).toEqual([...matching.byBox.get(2)?.keys() ?? []]);
  });

  it('keeps the same object apart in two frames (the same label id in both)', () => {
    expect(matching.byLabel.get(2)?.has(labelKey('f1', 'a'))).toBe(true);
    expect(matching.byLabel.get(2)?.has(labelKey('f2', 'a'))).toBe(true);
  });
});

describe('outcomes at one threshold and one minimum score', () => {
  const frames = [
    frame(
      'f1',
      [label('found', 10, 0), label('weak', 20, 0), label('missed', 30, 0), label('far', 60, 0)],
      [box('hit', 10.2, 0, 0.9), box('low', 20.1, 0, 0.2), box('ghost', 0, 30, 0.8), box('beyond', 0, 70, 0.9)],
    ),
    frame('f2', [label('found', 5, 0)], [box('f2-ghost', 5, 9, 0.5)]),
  ];
  const matching = matchFrames(frames, RULES);
  const all = (id: string) => frames.find((f) => f.id === id)?.boxes ?? [];

  it('says what became of every label and of every model box at or above the score', () => {
    const outcome = frameOutcomes(matching, 'f1', 2, 0.3, all('f1'));
    expect(outcome?.labels.get('found')).toMatchObject({ kind: 'found', boxId: 'hit', score: 0.9 });
    // its box scores 0.2: missed at 0.3, and the outcome says which box is waiting below the score
    expect(outcome?.labels.get('weak')).toEqual({ kind: 'missed', below: { boxId: 'low', score: 0.2 } });
    expect(outcome?.labels.get('missed')).toEqual({ kind: 'missed' });
    expect(outcome?.labels.get('far')).toEqual({ kind: 'not-scored', why: 'range' });
    expect(outcome?.boxes.get('hit')).toMatchObject({ kind: 'matched', labelId: 'found' });
    expect(outcome?.boxes.has('low')).toBe(false);
    expect(outcome?.boxes.get('ghost')).toMatchObject({ kind: 'false-alarm' });
    expect(outcome?.boxes.get('beyond')).toEqual({ kind: 'not-scored', why: 'range' });
    expect(outcome?.counts).toEqual({ found: 1, missed: 2, falseAlarm: 1 });
    expect(outcome?.labelsNotScored).toBe(1);
    expect(outcome?.boxesNotScored).toBe(1);
  });

  it('a lower minimum score turns the weak box’s label into found — nothing else moves', () => {
    const outcome = frameOutcomes(matching, 'f1', 2, 0.1, all('f1'));
    expect(outcome?.labels.get('weak')).toMatchObject({ kind: 'found', boxId: 'low' });
    expect(outcome?.counts).toEqual({ found: 2, missed: 1, falseAlarm: 1 });
  });

  it('a false alarm names the nearest label that was free, in the label’s own id', () => {
    const outcome = frameOutcomes(matching, 'f2', 2, 0.3, all('f2'));
    expect(outcome?.boxes.get('f2-ghost')).toEqual({ kind: 'false-alarm', nearestLabelId: 'found', nearestDistance: 9 });
  });

  it('is null for a frame the result does not cover — not "0 found"', () => {
    expect(frameOutcomes(matching, 'f9', 2, 0.3, [])).toBeNull();
    expect(frameOutcomes(matching, 'f1', 3, 0.3, all('f1'))).toBeNull(); // not a threshold of the table
  });

  it('countsByFrame agrees with frameOutcomes, and the sum has precision and recall', () => {
    const byFrame = countsByFrame(matching, 2, 0.3);
    for (const f of frames) expect(byFrame.get(f.id)).toEqual(frameOutcomes(matching, f.id, 2, 0.3, f.boxes)?.counts);
    expect(countOutcomes(byFrame)).toEqual({ found: 1, missed: 3, falseAlarm: 2, labels: 4, boxes: 3, precision: 1 / 3, recall: 1 / 4, frames: 2 });
    expect(countOutcomes(byFrame, new Set(['f1']))).toMatchObject({ found: 1, missed: 2, falseAlarm: 1, frames: 1 });
    expect(countOutcomes(new Map())).toMatchObject({ precision: null, recall: null, frames: 0 });
  });

  it('at a tighter threshold a pair that was a match is a miss and a false alarm', () => {
    const tight = matchFrames([frame('f', [label('a', 10, 0)], [box('x', 11.5, 0, 0.9)])], RULES);
    expect(countOutcomes(countsByFrame(tight, 2, 0.3))).toMatchObject({ found: 1, missed: 0, falseAlarm: 0 });
    expect(countOutcomes(countsByFrame(tight, 1, 0.3))).toMatchObject({ found: 0, missed: 1, falseAlarm: 1 });
  });
});
