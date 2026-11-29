import { describe, expect, it } from 'vitest';
import { withVerdict, type ReviewMap } from '@/lib/review';
import { planSampleImport, type ParsedSampleFile } from './import';
import { describeSampleImport, describeSampleImportDone } from './import-text';
import { SAMPLE_SEED } from './order';

const T = '2026-11-27T01:16:00.000Z';
const key = (n: number) => ({ frameId: `f${n}`, predictionId: `pred:f${n}:CAM_FRONT:${n}` });
const order = [0, 1, 2, 3].map(key);
const records = (verdicts: [number, 'approved' | 'rejected' | 'unsure'][]): ReviewMap =>
  verdicts.reduce<ReviewMap>((map, [n, verdict]) => withVerdict(map, `f${n}`, key(n).predictionId, verdict, T), {});
const fileOf = (over: Partial<ParsedSampleFile> = {}): ParsedSampleFile => ({
  format: 'ai-detection-viewer/false-alarm-sample@1',
  exportedAt: T,
  seed: SAMPLE_SEED,
  size: 100,
  population: 1452,
  records: records([[0, 'approved'], [1, 'approved'], [2, 'rejected']]),
  unjudged: 97,
  invalid: 0,
  ...over,
});

describe('describeSampleImport', () => {
  it('says what the file is and whether it is the sample this app draws', () => {
    const file = fileOf();
    const model = describeSampleImport(file, planSampleImport(file, {}, order));
    expect(model.title).toBe('Import sample-check verdicts');
    expect(model.meta).toMatch(
      /^false-alarm-sample@1 · exported \d{4}-\d\d-\d\d \d\d:\d\d · seed 20261127 · 100 of 1,452 — the seed this app draws its sample with$/,
    );
    const other = fileOf({ seed: 7 });
    expect(describeSampleImport(other, planSampleImport(other, {}, order)).meta).toMatch(/seed 7 .* — NOT the seed this app uses$/);
  });

  it('an empty browser gets one choice', () => {
    const file = fileOf();
    const model = describeSampleImport(file, planSampleImport(file, {}, order));
    expect(model.rows.map((row) => `${row.label}|${row.here}|${row.file}|${row.note}`)).toEqual([
      'Verdicts|0|3|2 real object · 1 model wrong · 0 unclear',
      'On the same box||0|judged in this browser AND in the file',
      'Cannot be used||0|items that are unreadable or about a box this app does not sample from',
    ]);
    expect(model.choices).toEqual([
      {
        mode: 'add',
        title: 'Load the file',
        body: 'This browser holds no sample-check verdict yet. Loads the 3 verdicts of the file.',
        danger: false,
      },
    ]);
  });

  it('with verdicts on both sides: "add" keeps the browser\'s, "replace" is marked as deleting', () => {
    const file = fileOf();
    const here = records([[0, 'rejected'], [3, 'unsure']]);
    const model = describeSampleImport(file, planSampleImport(file, here, order));
    expect(model.choices.map((choice) => [choice.mode, choice.danger])).toEqual([['add', false], ['replace', true]]);
    expect(model.choices[0].body).toBe(
      'Keeps the 2 verdicts in this browser and adds the 2 verdicts that are only in the file. On the 1 box that is in both, this browser’s verdict stays.',
    );
    expect(model.choices[1].body).toBe(
      'Clears the 2 verdicts in this browser, then loads the 3 verdicts of the file. No undo — export this browser’s verdicts first if you may want them back.',
    );
  });

  it('nothing usable: no choice, and the reason', () => {
    const none = fileOf({ records: {} });
    expect(describeSampleImport(none, planSampleImport(none, {}, order)).nothing).toBe(
      'Nothing can be imported: the file holds no verdict.',
    );
    const file = fileOf();
    const foreign = describeSampleImport(file, planSampleImport(file, {}, []));
    expect(foreign.choices).toEqual([]);
    expect(foreign.nothing).toBe(
      'Nothing can be imported: none of the file\'s 3 verdicts is about a box this app samples from.',
    );
  });
});

describe('describeSampleImportDone', () => {
  it('says what came in, what there is now and what was not touched', () => {
    expect(describeSampleImportDone('add', { records: {}, added: 95, removed: 0 }, 100)).toBe(
      'Added 95 verdicts. The sample check now holds 100 verdicts. Your reviews, practice reviews and box edits were not touched.',
    );
    expect(describeSampleImportDone('replace', { records: {}, added: 95, removed: 5 }, 100)).toBe(
      'Cleared 5 verdicts, then loaded the file. The sample check now holds 100 verdicts. Your reviews, practice reviews and box edits were not touched.',
    );
  });
});
