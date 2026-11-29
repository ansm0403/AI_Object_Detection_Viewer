import { afterEach, describe, expect, it, vi } from 'vitest';
import { labelValuesOf, withEdit, type BoxValues, type EditMap } from '@/lib/editing';
import { must, referenceFrames } from '@/lib/editing/test-helpers';
import { buildReviewExport, buildSceneReviewExport, reviewExportToCsv, reviewExportToJson } from './export';
import {
  parseReviewExport,
  planReviewImport,
  readJsonExport,
  reviewImportBlock,
  type ParsedReviewFile,
} from './import';
import { withNote, withReasonToggled, withVerdict } from './records';
import { makeBox, makeFrame } from './test-helpers';
import type { ReviewMap } from './types';

const T1 = '2026-11-25T10:00:00.000Z';
const T2 = '2026-11-25T10:01:00.000Z';
const NOW = '2026-11-29T10:29:19.631Z';

afterEach(() => vi.restoreAllMocks());

// Two scenes of placeholder frames (enough for verdicts)…
const f1 = makeFrame('f1', [makeBox('a'), makeBox('b', { class: 'person' }), makeBox('c')]);
const f2 = makeFrame('f2', [makeBox('a')]);
const g1 = makeFrame('g1', [makeBox('x', { class: 'bus' }), makeBox('y')]);
const scenes = [
  { name: 'scene-0061', frames: [f1, f2] },
  { name: 'scene-0103', frames: [g1] },
];
function reviews(): ReviewMap {
  let map = withVerdict({}, 'f2', 'a', 'unsure', T2);
  map = withNote(map, 'f2', 'a', 'too far to tell');
  map = withVerdict(map, 'f1', 'b', 'rejected', T1);
  map = withReasonToggled(map, 'f1', 'b', 'wrong_size');
  map = withReasonToggled(map, 'f1', 'b', 'wrong_position');
  map = withNote(map, 'f1', 'b', 'box is taller, than the "person"');
  map = withVerdict(map, 'f1', 'a', 'approved', T1);
  map = withVerdict(map, 'g1', 'x', 'approved', T2);
  return map;
}
/** Export → the text of the file → read back. */
const viaFile = (data: Parameters<typeof reviewExportToJson>[0]): ParsedReviewFile => {
  const json = readJsonExport(reviewExportToJson(data));
  if (!json.ok) throw new Error(json.message);
  const parsed = parseReviewExport(json.data);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.file;
};

// …and real frames for edits (an export reads an edit's original from the data).
const real = referenceFrames();
const realScene = [{ name: 'scene-0916', frames: real }];
const frame = real[5];
const [boxA, boxB, boxC] = frame.detections3D;
const labelA = must(labelValuesOf(frame, boxA.id), 'label of box A');
const labelB = must(labelValuesOf(frame, boxB.id), 'label of box B');
const E1 = '2026-11-27T12:00:00.000Z';
const editedA: BoxValues = {
  translation: [labelA.translation[0] + 0.3, labelA.translation[1] + 0.4, labelA.translation[2]],
  size: [labelA.size[0], labelA.size[1] + 0.35, labelA.size[2]],
  yaw: labelA.yaw + (6 * Math.PI) / 180,
};
const editedB: BoxValues = {
  translation: [labelB.translation[0], labelB.translation[1], labelB.translation[2] + 0.25],
  size: [labelB.size[0], labelB.size[1], labelB.size[2] + 0.5],
  yaw: labelB.yaw,
};
const realEdits = (): EditMap =>
  withEdit(withEdit({}, frame.id, boxA.id, editedA, E1), frame.id, boxB.id, editedB, E1);

describe('readJsonExport', () => {
  it('reads the text of a JSON export and names its format', () => {
    const text = reviewExportToJson(buildSceneReviewExport(scenes, reviews(), { scope: 'nuscenes', exportedAt: NOW }));
    const result = readJsonExport(text);
    expect(result.ok && result.format).toBe('ai-detection-viewer/review@3');
  });

  it('accepts a leading byte-order mark', () => {
    expect(readJsonExport(`${String.fromCharCode(0xfeff)}{"format":"x"}`)).toMatchObject({ ok: true, format: 'x' });
  });

  it('says a CSV export cannot be read back, without throwing', () => {
    const csv = reviewExportToCsv(buildSceneReviewExport(scenes, reviews(), { scope: 'nuscenes', exportedAt: NOW }));
    const result = readJsonExport(csv);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/not a JSON file/);
  });

  it.each(['', '{"reviews":[]}', '[1,2]', 'null', '"text"', '{"format":3}', '{"format":"x"'])(
    'refuses %j',
    (text) => {
      expect(readJsonExport(text).ok).toBe(false);
    },
  );
});

describe('parseReviewExport', () => {
  it('ROUND TRIP: the verdicts read back from an exported file are the stored records, field for field', () => {
    const stored = reviews();
    const file = viaFile(buildSceneReviewExport(scenes, stored, { scope: 'nuscenes', exportedAt: NOW }));
    expect(file.reviews).toEqual(stored);
    expect(file.invalid).toBe(0);
    expect(file).toMatchObject({
      format: 'ai-detection-viewer/review@3',
      exportedAt: NOW,
      practice: false,
      scenes: ['scene-0061', 'scene-0103'],
    });
    expect(file.edits).toEqual({});
  });

  it('ROUND TRIP: an exported edit reads back within the rounding of the file (1e-6 m / rad)', () => {
    const stored = realEdits();
    const file = viaFile(
      buildSceneReviewExport(realScene, {}, { scope: 'nuscenes', exportedAt: NOW, edits: stored }),
    );
    expect(Object.keys(file.edits).sort()).toEqual(Object.keys(stored).sort());
    for (const [key, edit] of Object.entries(stored)) {
      const back = file.edits[key];
      expect(back.frameId).toBe(edit.frameId);
      expect(back.objectId).toBe(edit.objectId);
      expect(back.editedAt).toBe(edit.editedAt);
      for (let i = 0; i < 3; i += 1) {
        expect(Math.abs(back.translation[i] - edit.translation[i])).toBeLessThanOrEqual(5e-7);
        expect(Math.abs(back.size[i] - edit.size[i])).toBeLessThanOrEqual(5e-7);
      }
      expect(Math.abs(back.yaw - edit.yaw)).toBeLessThanOrEqual(5e-7);
    }
    expect(file.reviews).toEqual({});
    expect(file.invalid).toBe(0);
  });

  it('a second export of what was imported writes the same verdicts and the same edited boxes', () => {
    const first = buildSceneReviewExport(realScene, withVerdict({}, frame.id, boxC.id, 'rejected', T1), {
      scope: 'nuscenes',
      exportedAt: NOW,
      edits: realEdits(),
    });
    const file = viaFile(first);
    const second = buildSceneReviewExport(realScene, file.reviews, {
      scope: 'nuscenes',
      exportedAt: NOW,
      edits: file.edits,
    });
    // (`change` is derived again from numbers that went through the file's
    // rounding, so its last digit may differ; what was SET is identical.)
    const whatWasSet = (data: typeof first) =>
      data.reviews.map((row) => ({ ...row, edit: row.edit ? { original: row.edit.original, edited: row.edit.edited, editedAt: row.edit.editedAt } : null }));
    expect(whatWasSet(second)).toEqual(whatWasSet(first));
    expect(second.summary).toEqual(first.summary);
  });

  it('a row with an edit and no verdict (edited, never judged) gives an edit and no review', () => {
    const file = viaFile(
      buildSceneReviewExport(realScene, {}, { scope: 'nuscenes', exportedAt: NOW, edits: realEdits() }),
    );
    expect(Object.keys(file.reviews)).toHaveLength(0);
    expect(Object.keys(file.edits)).toHaveLength(2);
  });

  it('marks a practice file as practice', () => {
    const file = viaFile(
      buildSceneReviewExport([scenes[0]], reviews(), { scope: 'nuscenes-practice', exportedAt: NOW }),
    );
    expect(file.practice).toBe(true);
    expect(file.scenes).toEqual(['scene-0061']);
  });

  it('reads the older formats: review@1 (no scenes) and review@2 (scenes, no edits)', () => {
    const one = viaFile(buildReviewExport([f1, f2], reviews(), { scope: 'nuscenes', exportedAt: NOW }));
    expect(one.format).toBe('ai-detection-viewer/review@1');
    expect(one.scenes).toBeNull();
    expect(Object.keys(one.reviews).sort()).toEqual(['f1/a', 'f1/b', 'f2/a']);

    const three = buildSceneReviewExport(scenes, reviews(), { scope: 'nuscenes', exportedAt: NOW });
    const two = {
      ...three,
      format: 'ai-detection-viewer/review@2',
      reviews: three.reviews.map((row) => {
        const copy = { ...row };
        delete copy.edit;
        return copy;
      }),
    };
    const parsed = parseReviewExport(JSON.parse(JSON.stringify(two)) as Record<string, unknown>);
    expect(parsed.ok && parsed.file.reviews).toEqual(reviews());
  });

  it('refuses a file of another format and says which formats it reads', () => {
    const sample = parseReviewExport({ format: 'ai-detection-viewer/false-alarm-sample@1', items: [] });
    expect(sample.ok).toBe(false);
    expect(!sample.ok && sample.message).toMatch(/false-alarm-sample@1.*review@3/);
    expect(parseReviewExport({ format: 'ai-detection-viewer/review@9', reviews: [] }).ok).toBe(false);
  });

  it('refuses a review export without its list of reviews (a cut-off file)', () => {
    expect(parseReviewExport({ format: 'ai-detection-viewer/review@3' }).ok).toBe(false);
    expect(parseReviewExport({ format: 'ai-detection-viewer/review@3', reviews: {} }).ok).toBe(false);
  });

  it('skips broken rows and counts them — one warning, no throw (Error Defaults)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const good = buildSceneReviewExport(realScene, withVerdict({}, frame.id, boxC.id, 'approved', T1), {
      scope: 'nuscenes',
      exportedAt: NOW,
      edits: realEdits(),
    });
    const rows = JSON.parse(JSON.stringify(good.reviews)) as Record<string, unknown>[];
    const editRow = must(rows.find((row) => row.objectId === boxA.id), 'row of A');
    const data = {
      ...good,
      reviews: [
        ...rows.filter((row) => row !== editRow),
        // an edit whose size has a zero, a NaN-like string, and a missing array
        { ...editRow, edit: { ...(editRow.edit as object), edited: { translation: [1, 2, 3], size: [0, 4, 1], yaw: 0 } } },
        { frameId: 'f', objectId: 'o', verdict: 'maybe', reasons: [], note: '', reviewedAt: T1 }, // unknown verdict
        { objectId: 'o', verdict: 'approved' }, // no frame id
        { frameId: 'f', objectId: 'o', verdict: null, edit: null }, // says nothing
        'not a row',
        null,
      ],
    };
    const parsed = parseReviewExport(data as unknown as Record<string, unknown>);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(parsed.file.reviews)).toEqual([`${frame.id}/${boxC.id}`]);
    expect(Object.keys(parsed.file.edits)).toEqual([`${frame.id}/${boxB.id}`]);
    expect(parsed.file.invalid).toBe(6);
    expect(warn).toHaveBeenCalled();
  });

  it('repairs the soft fields like the stored-record loader: unknown reasons dropped, long note clipped', () => {
    const parsed = parseReviewExport({
      format: 'ai-detection-viewer/review@3',
      reviews: [
        { frameId: 'f1', objectId: 'b', verdict: 'rejected', reasons: ['wrong_size', 'made_up'], note: 'x'.repeat(500) },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const record = parsed.file.reviews['f1/b'];
    expect(record.reasons).toEqual(['wrong_size']);
    expect(record.note).toHaveLength(200);
    expect(record.reviewedAt).toBe('');
    expect(parsed.file.invalid).toBe(0);
  });
});

describe('reviewImportBlock', () => {
  const fileOf = (practice: boolean, names: string[] | null): ParsedReviewFile => ({
    format: 'ai-detection-viewer/review@3',
    exportedAt: NOW,
    practice,
    scenes: names,
    reviews: {},
    edits: {},
    invalid: 0,
  });
  const realMode = { practice: false, sceneOnScreen: 'scene-0916', allScenesLoaded: true };
  const practiceMode = { practice: true, sceneOnScreen: 'scene-0916', allScenesLoaded: true };

  it('a real file in real mode, with every scene loaded, can be imported', () => {
    expect(reviewImportBlock(fileOf(false, ['scene-0916']), realMode)).toBeNull();
  });

  it('a practice file is never offered to the real reviews', () => {
    expect(reviewImportBlock(fileOf(true, ['scene-0916']), realMode)).toMatch(/PRACTICE.*Turn Practice on/);
  });

  it('a real file is never offered to the practice reviews', () => {
    expect(reviewImportBlock(fileOf(false, ['scene-0916']), practiceMode)).toMatch(/REAL.*Turn Practice off/);
  });

  it('a practice file goes in only on the scene it was made on', () => {
    expect(reviewImportBlock(fileOf(true, ['scene-0916']), practiceMode)).toBeNull();
    expect(reviewImportBlock(fileOf(true, ['scene-1077']), practiceMode)).toMatch(/scene-1077.*scene-0916/);
  });

  it('a real file waits until every scene is loaded (rows are checked against their boxes)', () => {
    expect(reviewImportBlock(fileOf(false, null), { ...realMode, allScenesLoaded: false })).toMatch(/still loading/);
  });
});

describe('planReviewImport', () => {
  const fileOf = (
    map: ReviewMap,
    edits: EditMap = {},
    names: string[] | null = ['scene-0061', 'scene-0103'],
  ): ParsedReviewFile => ({
    ...viaFile(buildSceneReviewExport(scenes, map, { scope: 'nuscenes', exportedAt: NOW })),
    scenes: names,
    edits,
  });

  it('into an empty browser: both ways load exactly the file', () => {
    const file = fileOf(reviews());
    const plan = planReviewImport(file, { reviews: {}, edits: {} }, scenes);
    expect(plan.file).toEqual({ reviews: 4, edits: 0, verdicts: { approved: 2, rejected: 1, unsure: 1 } });
    expect(plan.here).toEqual({ reviews: 0, edits: 0 });
    expect(plan.both).toEqual({ reviews: 0, edits: 0 });
    expect(plan.unusable).toBe(0);
    expect(plan.scenes).toEqual(['scene-0061', 'scene-0103']);
    expect(plan.outcome.add.reviews).toEqual(reviews());
    expect(plan.outcome.replace.reviews).toEqual(reviews());
    expect(plan.outcome.add.added).toEqual({ reviews: 4, edits: 0 });
    expect(plan.outcome.add.removed).toEqual({ reviews: 0, edits: 0 });
  });

  it('"add" keeps every record of the browser — on a box both sides judged, the browser\'s verdict stays', () => {
    const here = withVerdict(withVerdict({}, 'f1', 'a', 'rejected', T2), 'f1', 'c', 'approved', T2);
    const plan = planReviewImport(fileOf(reviews()), { reviews: here, edits: {} }, scenes);
    expect(plan.both.reviews).toBe(1);
    const after = plan.outcome.add.reviews;
    expect(after['f1/a']).toEqual(here['f1/a']); // not the file's "approved"
    expect(after['f1/c']).toEqual(here['f1/c']); // only in the browser
    expect(Object.keys(after).sort()).toEqual(['f1/a', 'f1/b', 'f1/c', 'f2/a', 'g1/x']);
    expect(plan.outcome.add.added.reviews).toBe(3);
    expect(plan.outcome.add.removed.reviews).toBe(0);
  });

  it('"replace" makes the covered scenes exactly the file', () => {
    const here = withVerdict(withVerdict({}, 'f1', 'a', 'rejected', T2), 'f1', 'c', 'approved', T2);
    const plan = planReviewImport(fileOf(reviews()), { reviews: here, edits: {} }, scenes);
    expect(plan.here.reviews).toBe(2);
    expect(plan.outcome.replace.reviews).toEqual(reviews());
    expect(plan.outcome.replace.removed.reviews).toBe(2);
  });

  it('"replace" with a file of ONE scene leaves the other scenes alone', () => {
    const onlyFirst = pickScene(reviews(), ['f1', 'f2']);
    const here = withVerdict(withVerdict({}, 'f1', 'c', 'approved', T2), 'g1', 'y', 'unsure', T2);
    const plan = planReviewImport(fileOf(onlyFirst, {}, ['scene-0061']), { reviews: here, edits: {} }, scenes);
    expect(plan.scenes).toEqual(['scene-0061']);
    expect(plan.here.reviews).toBe(1); // f1/c — g1/y is in a scene the file does not cover
    const after = plan.outcome.replace.reviews;
    expect(after['g1/y']).toEqual(here['g1/y']);
    expect('f1/c' in after).toBe(false);
    expect(Object.keys(after).sort()).toEqual(['f1/a', 'f1/b', 'f2/a', 'g1/y']);
  });

  it('a file that names no scenes (review@1) covers the scenes its rows fall in', () => {
    const onlyFirst = pickScene(reviews(), ['f1', 'f2']);
    const here = withVerdict({}, 'g1', 'y', 'unsure', T2);
    const plan = planReviewImport(fileOf(onlyFirst, {}, null), { reviews: here, edits: {} }, scenes);
    expect(plan.scenes).toEqual(['scene-0061']);
    expect(plan.outcome.replace.reviews['g1/y']).toEqual(here['g1/y']);
  });

  it('rows about a box that is not in this data are not imported, and are counted', () => {
    let map = reviews();
    map = withVerdict(map, 'f1', 'gone', 'approved', T1); // box not in the frame
    map = withVerdict(map, 'other-frame', 'a', 'approved', T1); // frame not in the data
    // (the export would leave those out, so the file is made by hand)
    const file: ParsedReviewFile = { ...fileOf(reviews()), reviews: map, invalid: 2 };
    const plan = planReviewImport(file, { reviews: {}, edits: {} }, scenes);
    expect(plan.file.reviews).toBe(4);
    expect(plan.unusable).toBe(4); // 2 unreadable rows + 2 unknown boxes
    expect(plan.outcome.replace.reviews).toEqual(reviews());
  });

  it('edits follow the same rules, separately from the verdicts', () => {
    const fileEdits = realEdits();
    const file: ParsedReviewFile = {
      format: 'ai-detection-viewer/review@3',
      exportedAt: NOW,
      practice: false,
      scenes: ['scene-0916'],
      reviews: withVerdict({}, frame.id, boxA.id, 'rejected', T1),
      edits: fileEdits,
      invalid: 0,
    };
    const mine = withEdit({}, frame.id, boxA.id, { ...editedA, yaw: 1 }, T2);
    const mineElsewhere = withEdit(mine, real[2].id, real[2].detections3D[0].id, editedB, T2);
    const plan = planReviewImport(file, { reviews: {}, edits: mineElsewhere }, realScene);
    expect(plan.file).toMatchObject({ reviews: 1, edits: 2 });
    expect(plan.here.edits).toBe(2);
    expect(plan.both.edits).toBe(1);
    // add: my edit of box A stays, box B's edit comes in, my other edit stays
    expect(plan.outcome.add.edits[`${frame.id}/${boxA.id}`].yaw).toBe(1);
    expect(Object.keys(plan.outcome.add.edits)).toHaveLength(3);
    expect(plan.outcome.add.added).toEqual({ reviews: 1, edits: 1 });
    // replace: the scene's edits become the file's
    expect(plan.outcome.replace.edits).toEqual(fileEdits);
    expect(plan.outcome.replace.removed.edits).toBe(2);
  });

  it('changes neither the file nor the browser\'s records (it only plans)', () => {
    const here = { reviews: withVerdict({}, 'f1', 'c', 'approved', T2), edits: {} };
    const file = fileOf(reviews());
    const before = JSON.stringify([here, file]);
    planReviewImport(file, here, scenes);
    expect(JSON.stringify([here, file])).toBe(before);
  });
});

/** The records of some frames only. */
function pickScene(map: ReviewMap, frameIds: string[]): ReviewMap {
  return Object.fromEntries(Object.entries(map).filter(([, record]) => frameIds.includes(record.frameId)));
}
