import { describe, expect, it } from 'vitest';
import { planReviewImport, type ParsedReviewFile } from './import';
import {
  countOf,
  describeReviewImport,
  describeReviewImportDone,
  localMinute,
  shortFormat,
} from './import-text';
import { withVerdict } from './records';
import { makeBox, makeFrame } from './test-helpers';
import type { ReviewMap } from './types';

const T = '2026-11-25T10:00:00.000Z';
const scenes = [
  { name: 'scene-0061', frames: [makeFrame('f1', [makeBox('a'), makeBox('b'), makeBox('c')])] },
  { name: 'scene-0103', frames: [makeFrame('g1', [makeBox('x')])] },
];
const fileReviews = (): ReviewMap => {
  let map = withVerdict({}, 'f1', 'a', 'approved', T);
  map = withVerdict(map, 'f1', 'b', 'rejected', T);
  map = withVerdict(map, 'g1', 'x', 'unsure', T);
  return map;
};
const fileOf = (over: Partial<ParsedReviewFile> = {}): ParsedReviewFile => ({
  format: 'ai-detection-viewer/review@3',
  exportedAt: T,
  practice: false,
  scenes: ['scene-0061', 'scene-0103'],
  reviews: fileReviews(),
  edits: {},
  invalid: 0,
  ...over,
});

describe('small helpers', () => {
  it('countOf keeps the number with its noun', () => {
    expect(countOf(0, 'review')).toBe('0 reviews');
    expect(countOf(1, 'box edit')).toBe('1 box edit');
    expect(countOf(2424, 'review')).toBe('2,424 reviews');
  });

  it('localMinute is the local wall-clock minute — the clock of the file name', () => {
    const at = new Date(2026, 10, 29, 19, 29, 19); // local time
    expect(localMinute(at.toISOString())).toBe('2026-11-29 19:29');
    expect(localMinute(null)).toBe('time unknown');
    expect(localMinute('yesterday')).toBe('yesterday');
  });

  it('shortFormat drops the app prefix', () => {
    expect(shortFormat('ai-detection-viewer/review@3')).toBe('review@3');
  });
});

describe('describeReviewImport', () => {
  it('an empty browser gets ONE choice — there is nothing to decide', () => {
    const file = fileOf();
    const model = describeReviewImport(file, planReviewImport(file, { reviews: {}, edits: {} }, scenes), 2);
    expect(model.title).toBe('Import reviews');
    expect(model.meta).toMatch(/^review@3 · exported \d{4}-\d\d-\d\d \d\d:\d\d · 2 scenes · real annotations \(not practice\)$/);
    expect(model.rows.map((row) => `${row.label}|${row.here}|${row.file}|${row.note}`)).toEqual([
      'Reviews|0|3|1 approved · 1 rejected · 1 unsure',
      'Box edits|0|0|',
      'On the same box||0|in this browser AND in the file',
      'Cannot be used||0|rows that are unreadable or whose box is not in this data',
    ]);
    expect(model.footnote).toBeNull();
    expect(model.nothing).toBeNull();
    expect(model.choices).toEqual([
      {
        mode: 'add',
        title: 'Load the file',
        body: 'This browser holds nothing yet. Loads the 3 reviews and 0 box edits of the file.',
        danger: false,
      },
    ]);
  });

  it('with records on both sides it offers "add" first and marks "replace" as the one that deletes', () => {
    const here = withVerdict(withVerdict({}, 'f1', 'a', 'rejected', T), 'f1', 'c', 'approved', T);
    const file = fileOf();
    const model = describeReviewImport(file, planReviewImport(file, { reviews: here, edits: {} }, scenes), 2);
    expect(model.rows[0]).toMatchObject({ here: '2', file: '3' });
    expect(model.rows[2].file).toBe('1');
    expect(model.choices.map((choice) => [choice.mode, choice.title, choice.danger])).toEqual([
      ['add', 'Add what is missing', false],
      ['replace', 'Replace with the file', true],
    ]);
    expect(model.choices[0].body).toBe(
      'Keeps the 2 reviews and 0 box edits in this browser. Adds the 2 reviews and 0 box edits that are only in the file. On the 1 record that is in both, this browser’s record stays.',
    );
    expect(model.choices[1].body).toBe(
      'Deletes the 2 reviews and 0 box edits in this browser, then loads the 3 reviews and 0 box edits of the file. No undo — download this browser’s reviews first if you may want them back.',
    );
  });

  it('every number in a sentence is a number of the plan', () => {
    const here = withVerdict(withVerdict({}, 'f1', 'a', 'rejected', T), 'f1', 'c', 'approved', T);
    const file = fileOf();
    const plan = planReviewImport(file, { reviews: here, edits: {} }, scenes);
    const [add, replace] = describeReviewImport(file, plan, 2).choices;
    expect(add.body).toContain(`Keeps the ${plan.here.reviews} reviews`);
    expect(add.body).toContain(`Adds the ${plan.outcome.add.added.reviews} reviews`);
    expect(replace.body).toContain(`Deletes the ${plan.outcome.replace.removed.reviews} reviews`);
    expect(replace.body).toContain(`loads the ${plan.file.reviews} reviews`);
  });

  it('a file of some scenes says so, and that the other scenes are left alone', () => {
    const file = fileOf({ scenes: ['scene-0061'], reviews: withVerdict({}, 'f1', 'a', 'approved', T) });
    const here = withVerdict(withVerdict({}, 'f1', 'c', 'approved', T), 'g1', 'x', 'unsure', T);
    const model = describeReviewImport(file, planReviewImport(file, { reviews: here, edits: {} }, scenes), 2);
    expect(model.meta).toContain('1 of 2 scenes');
    expect(model.rows[0].here).toBe('1'); // g1/x is outside the file's scene
    expect(model.footnote).toMatch(/1 of 2 scenes the file covers.*not touched either way/);
    expect(model.choices[1].body).toContain('in this browser (in the file’s scenes)');
  });

  it('a practice file is labelled as practice', () => {
    const file = fileOf({ practice: true, scenes: ['scene-0061'] });
    const model = describeReviewImport(file, planReviewImport(file, { reviews: {}, edits: {} }, [scenes[0]]), 1);
    expect(model.meta).toContain('PRACTICE set (labels deliberately modified)');
  });

  it('a file with nothing usable offers no choice and says why', () => {
    const empty = fileOf({ reviews: {} });
    expect(describeReviewImport(empty, planReviewImport(empty, { reviews: {}, edits: {} }, scenes), 2)).toMatchObject({
      choices: [],
      nothing: 'Nothing can be imported: the file holds no review and no box edit.',
    });
    const foreign = fileOf({ reviews: withVerdict({}, 'elsewhere', 'a', 'approved', T), scenes: null });
    const model = describeReviewImport(foreign, planReviewImport(foreign, { reviews: {}, edits: {} }, scenes), 2);
    expect(model.choices).toEqual([]);
    expect(model.nothing).toBe('Nothing can be imported: none of the file\'s 1 row is about a box of this data.');
  });
});

describe('describeReviewImportDone', () => {
  const outcome = { reviews: {}, edits: {}, added: { reviews: 30, edits: 1 }, removed: { reviews: 5, edits: 1 } };

  it('after "add": what came in, what there is now, what was not touched', () => {
    expect(describeReviewImportDone('add', { ...outcome, removed: { reviews: 0, edits: 0 } }, { reviews: 35, edits: 2 }, false)).toBe(
      'Added 30 reviews and 1 box edit. This browser now holds 35 reviews and 2 box edits. Practice reviews and sample-check verdicts were not touched.',
    );
  });

  it('after "replace": what was deleted', () => {
    expect(describeReviewImportDone('replace', outcome, { reviews: 33, edits: 2 }, false)).toBe(
      'Deleted 5 reviews and 1 box edit, then loaded the file. This browser now holds 33 reviews and 2 box edits. Practice reviews and sample-check verdicts were not touched.',
    );
  });

  it('a practice import names the real reviews as untouched', () => {
    expect(describeReviewImportDone('add', outcome, { reviews: 8, edits: 0 }, true)).toBe(
      'Added 30 reviews and 1 box edit. The practice set now holds 8 reviews and 0 box edits. Your real reviews and the sample-check verdicts were not touched.',
    );
  });
});
