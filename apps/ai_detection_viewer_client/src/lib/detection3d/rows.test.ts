import { describe, expect, it } from 'vitest';
import type { FrameOutcomes } from './outcomes';
import { countRows, describeRow, filterRows, resultRows, rowOfSelection, type ResultRow } from './rows';
import { centerGroundDistance, type ScoringRules } from './rules';

const RULES: ScoringRules = {
  classes: ['car', 'pedestrian'],
  classRange: { car: 50, pedestrian: 40 },
  distance: centerGroundDistance,
  matchThresholds: [2],
  errorThreshold: 2,
  minRecall: 0.1,
  minPrecision: 0.1,
  dropLabelsWithoutPoints: true,
  regionExcludedClasses: [],
  errors: ['trans', 'scale', 'orient', 'vel', 'attr'],
  errorsNotScored: {},
  headingPeriod: {},
  meanApWeight: 5,
  maxBoxesPerFrame: 500,
};

const errors = { trans: 0.21, scale: 0.12, orient: 0.03, vel: Number.NaN, attr: 0 };
const outcomes: FrameOutcomes = {
  labels: new Map([
    ['L-found', { kind: 'found', boxId: 'B-hit', score: 0.94, errors }],
    ['L-miss-far', { kind: 'missed' }],
    ['L-miss-near', { kind: 'missed', below: { boxId: 'B-low', score: 0.21 } }],
    ['L-range', { kind: 'not-scored', why: 'range' }],
    ['L-rack', { kind: 'not-scored', why: 'class' }],
  ]),
  boxes: new Map([
    ['B-hit', { kind: 'matched', labelId: 'L-found', errors }],
    ['B-ghost-weak', { kind: 'false-alarm', nearestLabelId: 'L-miss-far', nearestDistance: 3.4 }],
    ['B-ghost-strong', { kind: 'false-alarm', nearestLabelId: null, nearestDistance: Infinity }],
    ['B-beyond', { kind: 'not-scored', why: 'range' }],
  ]),
  counts: { found: 1, missed: 2, falseAlarm: 2 },
  labelsNotScored: 2,
  boxesNotScored: 1,
};
const labels = [
  { id: 'L-found', class: 'car', detectionClass: 'car', distance: 12 },
  { id: 'L-miss-far', class: 'person', detectionClass: 'pedestrian', distance: 30 },
  { id: 'L-miss-near', class: 'car', detectionClass: 'car', distance: 8 },
  { id: 'L-range', class: 'car', detectionClass: 'car', distance: 61.3 },
  { id: 'L-rack', class: 'static_object.bicycle_rack', detectionClass: null, distance: 9 },
];
const boxes = [
  { id: 'B-hit', class: 'car', score: 0.94, distance: 12.1 },
  { id: 'B-ghost-weak', class: 'pedestrian', score: 0.35, distance: 20 },
  { id: 'B-ghost-strong', class: 'car', score: 0.8, distance: 44 },
  { id: 'B-beyond', class: 'car', score: 0.6, distance: 55 },
];
const rows = resultRows(outcomes, labels, boxes);
const row = (id: string) => rows.find((r) => r.id === id) as ResultRow;

describe('resultRows', () => {
  it('orders: missed (nearest first), false alarms (surest first), found, not scored (labels, then boxes)', () => {
    expect(rows.map((r) => r.id)).toEqual([
      'L-miss-near',
      'L-miss-far',
      'B-ghost-strong',
      'B-ghost-weak',
      'L-found',
      'L-rack',
      'L-range',
      'B-beyond',
    ]);
  });

  it('a found label and the model box that found it are ONE row', () => {
    expect(rows.filter((r) => r.boxId === 'B-hit')).toHaveLength(1);
    expect(row('L-found')).toMatchObject({ kind: 'found', labelId: 'L-found', boxId: 'B-hit', score: 0.94, distance: 12 });
  });

  it('shows the detection class, and a label the task does not score under its own class', () => {
    expect(row('L-miss-far').class).toBe('pedestrian');
    expect(row('L-rack').class).toBe('static_object.bicycle_rack');
  });

  it('counts by kind, and the counts agree with the outcomes', () => {
    expect(countRows(rows)).toEqual({ missed: 2, 'false-alarm': 2, found: 1, 'not-scored': 3 });
  });
});

describe('rowOfSelection', () => {
  it('finds a row by its label or by its model box', () => {
    expect(rowOfSelection(rows, 'L-found')?.id).toBe('L-found');
    expect(rowOfSelection(rows, 'B-hit')?.id).toBe('L-found');
    expect(rowOfSelection(rows, 'B-ghost-weak')?.id).toBe('B-ghost-weak');
    expect(rowOfSelection(rows, 'nobody')).toBeNull();
    expect(rowOfSelection(rows, null)).toBeNull();
  });
});

describe('filterRows', () => {
  it('keeps the chosen outcomes and classes; an empty set keeps all', () => {
    expect(filterRows(rows, new Set(), new Set())).toHaveLength(8);
    expect(filterRows(rows, new Set(['false-alarm']), new Set()).map((r) => r.id)).toEqual(['B-ghost-strong', 'B-ghost-weak']);
    expect(filterRows(rows, new Set(), new Set(['pedestrian'])).map((r) => r.id)).toEqual(['L-miss-far', 'B-ghost-weak']);
    // a label of a class that is no chip is hidden as soon as a class is chosen
    expect(filterRows(rows, new Set(['not-scored']), new Set(['car'])).map((r) => r.id)).toEqual(['L-range', 'B-beyond']);
  });
});

describe('describeRow — one fact per row, never a verdict', () => {
  const say = (id: string) => describeRow(row(id), RULES, 2, 0.3);

  it('found: the box’s score, how far its centre is, and the errors that could be measured', () => {
    expect(say('L-found')).toBe(
      'a model box scoring 0.94 has its centre 0.21 m from the label’s (limit 2 m) · size 1 − IoU 0.12 · heading 0.03 rad off · attribute right',
    );
  });

  it('missed: nothing there — or a box that is there but under the minimum score', () => {
    expect(say('L-miss-far')).toBe('no model box of class pedestrian within 2 m of its centre was left for it');
    expect(say('L-miss-near')).toBe('a model box is within 2 m of it, but scores 0.21 — under the minimum score 0.30');
  });

  it('false alarm: how far the nearest free label of its class is, or that none was free', () => {
    expect(say('B-ghost-weak')).toBe('no free label of its class within 2 m of its centre — the nearest free pedestrian label is 3.40 m away');
    expect(say('B-ghost-strong')).toBe('no free label of its class within 2 m of its centre — no car label was free in this frame');
  });

  it('not scored: the rule that leaves it out', () => {
    expect(say('L-range')).toBe('61.3 m from the car — car is scored up to 50 m');
    expect(say('B-beyond')).toBe('55.0 m from the car — car is scored up to 50 m');
    expect(say('L-rack')).toBe('a kind of object the detection task does not score');
    expect(describeRow({ ...row('L-range'), why: 'points' }, RULES, 2, 0.3)).toContain('no LiDAR or radar point');
    expect(describeRow({ ...row('L-range'), why: 'region' }, RULES, 2, 0.3)).toContain('bicycle rack');
  });

  it('never says "performance", "accuracy of the model" or "wrong model"', () => {
    for (const r of rows) expect(describeRow(r, RULES, 2, 0.3)).not.toMatch(/performance|accura|model is/i);
  });
});
