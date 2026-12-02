import { describe, expect, it } from 'vitest';
import {
  REPORT_RULES_HINT,
  describeOtherViews,
  describeResult,
  describeScoreScope,
  describeUnappliedEdits,
  outcomeChipTitle,
  visibilityText,
} from './describe';
import type { EvalResult, EvaluationRules, FalseAlarmRelation, MissReason } from './types';

const RULES: EvaluationRules = { minScore: 0.25, iouThreshold: 0.3 };

const label = { objectId: 'a', class: 'motorcycle', distance: 24 };
const missedWith = (reason: MissReason): EvalResult => ({
  kind: 'missed',
  ...label,
  nearest: { predictionId: 'pred:f:1', class: 'person', score: 0.15, iou: 0.456, reason },
});
const falseAlarmWith = (relation: FalseAlarmRelation): EvalResult => ({
  kind: 'false-alarm',
  predictionId: 'pred:f:2',
  class: 'person',
  score: 0.35,
  nearest: { objectId: 'a', class: 'motorcycle', iou: 0.53, relation },
});

describe('describeResult', () => {
  it('found: the matched box, its score and overlap', () => {
    expect(
      describeResult(
        { kind: 'found', ...label, predictionId: 'pred:f:0', score: 0.81, iou: 0.624 },
        RULES,
      ),
    ).toBe('matched model box: score 0.81 · IoU 0.62');
  });

  it('missed, nothing near: says so without blaming a score', () => {
    expect(describeResult({ kind: 'missed', ...label, nearest: null }, RULES)).toBe(
      'no model box overlaps this label, at any score',
    );
  });

  it('missed: names the closest model box and the one fact that kept it from counting', () => {
    expect(describeResult(missedWith('below-min-score'), RULES)).toBe(
      'closest model box: person 0.15 · IoU 0.46 — below the min score 0.25',
    );
    expect(describeResult(missedWith('wrong-class'), RULES)).toMatch(/— a different class$/);
    expect(describeResult(missedWith('low-overlap'), RULES)).toMatch(/— under the IoU 0\.3 needed$/);
    expect(describeResult(missedWith('matched-elsewhere'), RULES)).toMatch(
      /— already matched to another label$/,
    );
  });

  it('missed: quotes the CURRENT minimum score', () => {
    expect(describeResult(missedWith('below-min-score'), { ...RULES, minScore: 0.4 })).toMatch(
      /below the min score 0\.40$/,
    );
  });

  it('false alarm, nothing under it', () => {
    expect(
      describeResult(
        { kind: 'false-alarm', predictionId: 'p', class: 'person', score: 0.3, nearest: null },
        RULES,
      ),
    ).toBe('no label overlaps this model box');
  });

  it('false alarm: names the closest label and how it relates', () => {
    expect(describeResult(falseAlarmWith('other-class'), RULES)).toBe(
      'closest label: motorcycle · IoU 0.53 — a different class',
    );
    expect(describeResult(falseAlarmWith('matched-elsewhere'), RULES)).toMatch(
      /— already found by a higher-scoring box$/,
    );
    expect(describeResult(falseAlarmWith('low-overlap'), RULES)).toMatch(
      /— under the IoU 0\.3 needed$/,
    );
  });

  it('not scored: the reason, plus any model boxes that were set aside with it', () => {
    const base = { kind: 'not-scored' as const, ...label, reason: 'low-visibility' as const };
    expect(describeResult({ ...base, predictionIds: [] }, RULES)).toBe(
      'less than 40% visible — left out of the score',
    );
    expect(describeResult({ ...base, predictionIds: ['p1'] }, RULES)).toMatch(
      /· 1 model box on it, not counted$/,
    );
    expect(describeResult({ ...base, predictionIds: ['p1', 'p2'] }, RULES)).toMatch(
      /· 2 model boxes on it, not counted$/,
    );
  });
});

describe('visibilityText', () => {
  it('maps the nuScenes bins to percentages', () => {
    expect(visibilityText('v0-40')).toBe('0–40%');
    expect(visibilityText('v60-80')).toBe('60–80%');
  });

  it('is null when the data does not carry it', () => {
    expect(visibilityText(undefined)).toBeNull();
  });
});

describe('describeOtherViews (F6)', () => {
  const outcome = {
    kind: 'found' as const,
    views: [
      { camera: 'CAM_FRONT', kind: 'missed' as const },
      { camera: 'CAM_FRONT_RIGHT', kind: 'found' as const },
    ],
  };

  it('says what the other camera made of the same object', () => {
    expect(describeOtherViews(outcome, 'CAM_FRONT_RIGHT')).toBe('same object in F: missed');
    expect(describeOtherViews(outcome, 'CAM_FRONT')).toBe('same object in FR: found');
  });

  it('lists every other camera when the photo on screen is none of them', () => {
    expect(describeOtherViews(outcome, 'CAM_BACK')).toBe('same object in F: missed, FR: found');
    expect(describeOtherViews(outcome, null)).toBe('same object in F: missed, FR: found');
  });

  it('spells "not scored" out', () => {
    const hidden = { kind: 'not-scored' as const, views: [{ camera: 'CAM_BACK_RIGHT', kind: 'not-scored' as const }] };
    expect(describeOtherViews(hidden, 'CAM_FRONT')).toBe('same object in BR: not scored');
  });

  it('is null when no other camera has a result for it', () => {
    const single = { kind: 'missed' as const, views: [{ camera: 'CAM_BACK', kind: 'missed' as const }] };
    expect(describeOtherViews(single, 'CAM_BACK')).toBeNull();
    expect(describeOtherViews(undefined, 'CAM_BACK')).toBeNull();
  });
});

describe('describeScoreScope (usage finding #7)', () => {
  it('always says the numbers are over all classes', () => {
    expect(describeScoreScope(false)).toEqual({ text: 'all classes', warn: null });
  });

  it('warns while a class filter is on: the numbers are not narrowed by it', () => {
    expect(describeScoreScope(true)).toEqual({ text: 'all classes', warn: 'not filtered' });
  });
});

describe('describeUnappliedEdits (usage finding #27)', () => {
  it('is null without edits', () => {
    expect(describeUnappliedEdits(0)).toBeNull();
    expect(describeUnappliedEdits(Number.NaN)).toBeNull();
  });

  it('says the labels are the original ones and how many edits are left out', () => {
    expect(describeUnappliedEdits(1)).toBe('original labels · your 1 box edit is not applied here');
    expect(describeUnappliedEdits(12)).toBe('original labels · your 12 box edits are not applied here');
  });
});

describe('outcomeChipTitle (usage finding #30)', () => {
  it('with every outcome shown, a click shows ONLY the one clicked', () => {
    expect(outcomeChipTitle('Missed', { allShown: true, active: true })).toBe(
      'Click: show only "Missed". Click another to add it.',
    );
  });

  it('with a filter on, says whether this outcome is shown and what a click does', () => {
    expect(outcomeChipTitle('Found', { allShown: false, active: true })).toBe('"Found" is shown. Click: hide it.');
    expect(outcomeChipTitle('Found', { allShown: false, active: false })).toBe(
      '"Found" is hidden. Click: show it too.',
    );
  });
});

describe('REPORT_RULES_HINT (usage finding #38)', () => {
  it('points at the bar above the report and names both thresholds', () => {
    expect(REPORT_RULES_HINT.full).toBe('↑ score and IoU: set in the bar above');
  });

  it('has a short form for a narrow report, and a tooltip that says the bar stays usable', () => {
    expect(REPORT_RULES_HINT.short).toBe('↑ set above');
    expect(REPORT_RULES_HINT.title).toContain('filter bar above');
    expect(REPORT_RULES_HINT.title).toContain('while the report is open');
  });
});
