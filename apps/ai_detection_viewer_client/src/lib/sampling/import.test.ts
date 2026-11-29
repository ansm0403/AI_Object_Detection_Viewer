import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UnlabelledFalseAlarm } from '@/lib/evaluation';
import { readJsonExport, withVerdict, type ReviewMap } from '@/lib/review';
import { buildSampleExport, sampleExportToJson } from './export';
import { parseSampleExport, planSampleImport, type ParsedSampleFile } from './import';

const T1 = '2026-11-27T00:51:00.000Z';
const T2 = '2026-11-27T01:16:00.000Z';
const NOW = '2026-11-27T01:18:00.000Z';

afterEach(() => vi.restoreAllMocks());

const item = (n: number): UnlabelledFalseAlarm => ({
  scene: 'scene-0001',
  frameId: `f${n}`,
  frameIndex: n,
  camera: 'CAM_FRONT',
  predictionId: `pred:f${n}:CAM_FRONT:${n}`,
  class: 'car',
  score: 0.3,
  bbox: { x: 10, y: 20, width: 30, height: 40 },
});
const order = [item(0), item(1), item(2), item(3), item(4), item(5)];
const sample = order.slice(0, 4);
const OPTIONS = {
  exportedAt: NOW,
  seed: 20261127,
  population: 1452,
  scenes: ['scene-0001'],
  rules: { minScore: 0.25, iouThreshold: 0.3, noLabelWithinIou: 0.1 },
};
const judged = (): ReviewMap => {
  let map: ReviewMap = {};
  map = withVerdict(map, 'f0', sample[0].predictionId, 'approved', T1);
  map = withVerdict(map, 'f1', sample[1].predictionId, 'rejected', T1);
  map = withVerdict(map, 'f2', sample[2].predictionId, 'unsure', T2);
  return map; // sample[3] is not judged
};
const viaFile = (records: ReviewMap): ParsedSampleFile => {
  const json = readJsonExport(sampleExportToJson(buildSampleExport(sample, records, OPTIONS)));
  if (!json.ok) throw new Error(json.message);
  const parsed = parseSampleExport(json.data);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.file;
};

describe('parseSampleExport', () => {
  it('ROUND TRIP: the verdicts read back from an exported file are the stored records, field for field', () => {
    const stored = judged();
    const file = viaFile(stored);
    expect(file.records).toEqual(stored);
    expect(file).toMatchObject({
      format: 'ai-detection-viewer/false-alarm-sample@1',
      exportedAt: NOW,
      seed: 20261127,
      size: 4,
      population: 1452,
      unjudged: 1,
      invalid: 0,
    });
  });

  it('an export of nothing judged reads back as no verdicts (not as an error)', () => {
    const file = viaFile({});
    expect(file.records).toEqual({});
    expect(file.unjudged).toBe(4);
    expect(file.invalid).toBe(0);
  });

  it('refuses a label-review export and says which format it reads', () => {
    const result = parseSampleExport({ format: 'ai-detection-viewer/review@3', reviews: [] });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/review@3.*false-alarm-sample@1/);
  });

  it('refuses a sample export without its items (a cut-off file)', () => {
    expect(parseSampleExport({ format: 'ai-detection-viewer/false-alarm-sample@1' }).ok).toBe(false);
  });

  it('skips items it cannot read and counts them, without throwing', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const data = JSON.parse(sampleExportToJson(buildSampleExport(sample, judged(), OPTIONS))) as {
      items: unknown[];
    } & Record<string, unknown>;
    data.items.push(
      { frameId: 'f9', predictionId: 'pred:f9:CAM_FRONT:9', verdict: 'approved' }, // a label-review word
      { predictionId: 'pred:f8:CAM_FRONT:8', verdict: 'real-object' }, // no frame id
      'not an item',
    );
    const parsed = parseSampleExport(data);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(parsed.file.records)).toHaveLength(3);
    expect(parsed.file.invalid).toBe(3);
    expect(parsed.file.size).toBe(7);
  });
});

describe('planSampleImport', () => {
  it('into an empty browser: both ways load exactly the file', () => {
    const plan = planSampleImport(viaFile(judged()), {}, order);
    expect(plan.file).toEqual({ verdicts: 3, counts: { 'real-object': 1, 'model-wrong': 1, unclear: 1 } });
    expect(plan).toMatchObject({ here: 0, both: 0, unusable: 0 });
    expect(plan.outcome.add).toEqual({ records: judged(), added: 3, removed: 0 });
    expect(plan.outcome.replace).toEqual({ records: judged(), added: 3, removed: 0 });
  });

  it('"add" keeps the browser\'s verdicts; "replace" makes the scope exactly the file', () => {
    let here = withVerdict({}, 'f0', sample[0].predictionId, 'rejected', T2); // judged differently here
    here = withVerdict(here, 'f3', sample[3].predictionId, 'approved', T2); // only here
    const plan = planSampleImport(viaFile(judged()), here, order);
    expect(plan).toMatchObject({ here: 2, both: 1 });
    expect(plan.outcome.add.records[`f0/${sample[0].predictionId}`].verdict).toBe('rejected');
    expect(Object.keys(plan.outcome.add.records)).toHaveLength(4);
    expect(plan.outcome.add).toMatchObject({ added: 2, removed: 0 });
    expect(plan.outcome.replace.records).toEqual(judged());
    expect(plan.outcome.replace).toMatchObject({ added: 2, removed: 2 });
  });

  it('a verdict on a box this app does not sample from is not imported, and is counted', () => {
    const plan = planSampleImport(viaFile(judged()), {}, [order[0], order[1]]);
    expect(plan.file.verdicts).toBe(2);
    expect(plan.unusable).toBe(1);
    expect(Object.keys(plan.outcome.replace.records)).toHaveLength(2);
  });

  it('a verdict beyond the current sample size but inside the drawn order is kept', () => {
    const beyond = withVerdict(judged(), 'f5', order[5].predictionId, 'approved', T2);
    const file: ParsedSampleFile = { ...viaFile(judged()), records: beyond };
    expect(planSampleImport(file, {}, order).file.verdicts).toBe(4);
  });

  it('changes neither the file nor the browser\'s records (it only plans)', () => {
    const here = withVerdict({}, 'f3', sample[3].predictionId, 'approved', T2);
    const file = viaFile(judged());
    const before = JSON.stringify([here, file]);
    planSampleImport(file, here, order);
    expect(JSON.stringify([here, file])).toBe(before);
  });
});
