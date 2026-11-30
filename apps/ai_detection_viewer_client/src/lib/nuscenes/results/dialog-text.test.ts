import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { publicFile } from '../test-helpers';
import {
  REJECTED_TITLE,
  RESULT_KEPT_SENTENCE,
  SPLIT_TEXT,
  describeAccepted,
  describeBoxLimit,
  describePartialRead,
  describeResultFile,
  describeScoreOutliers,
  describeSplits,
  type SplitOf,
} from './dialog-text';
import type { ResultFileSummary } from './read-file';
import { SAMPLE_RESULT_FILE } from './sample';

// The public Megvii validation file against this app's ten scenes, as the
// reader reports it (the numbers of the step A / step B checks).
const MEGVII = (over: Partial<ResultFileSummary> = {}): ResultFileSummary => ({
  framesInFile: 6019,
  framesUsed: 162,
  framesSkipped: 5857,
  framesUnreadable: 0,
  framesNotCovered: 242,
  boxesInFile: 483959,
  boxesRead: 13279,
  boxesLeftOut: 0,
  leftOutBy: { 'not-an-object': 0, position: 0, size: 0, rotation: 0, class: 0, score: 0 },
  scoreMin: 0.1004,
  scoreMax: 0.9712,
  classes: Array.from({ length: 10 }, (_, i) => ({ name: `c${i}`, boxes: 1 })),
  maxBoxesInFrame: 145,
  boxLimit: 500,
  framesOverBoxLimit: 0,
  scoresOutOfRange: 0,
  scenes: [
    { scene: 'scene-0061', frames: 39, framesUsed: 0, boxes: 0 },
    { scene: 'scene-0103', frames: 40, framesUsed: 40, boxes: 3000 },
    { scene: 'scene-0553', frames: 41, framesUsed: 41, boxes: 3000 },
    { scene: 'scene-0655', frames: 41, framesUsed: 0, boxes: 0 },
    { scene: 'scene-0757', frames: 41, framesUsed: 0, boxes: 0 },
    { scene: 'scene-0796', frames: 40, framesUsed: 40, boxes: 3000 },
    { scene: 'scene-0916', frames: 41, framesUsed: 41, boxes: 4279 },
    { scene: 'scene-1077', frames: 41, framesUsed: 0, boxes: 0 },
    { scene: 'scene-1094', frames: 40, framesUsed: 0, boxes: 0 },
    { scene: 'scene-1100', frames: 40, framesUsed: 0, boxes: 0 },
  ],
  inputs: { camera: false, lidar: true, radar: false, map: false, external: false },
  synthetic: false,
  ...over,
});

// The shipped scenes' splits (scenes.json).
const VAL = new Set(['scene-0103', 'scene-0553', 'scene-0796', 'scene-0916']);
const splitOf: SplitOf = (scene) => (VAL.has(scene) ? 'val' : 'train');

const everyScene = (summary: ResultFileSummary): ResultFileSummary => ({
  ...summary,
  framesUsed: 404,
  framesNotCovered: 0,
  scenes: summary.scenes.map((scene) => ({ ...scene, framesUsed: scene.frames, boxes: 100 })),
});

const dialog = (summary: ResultFileSummary, inUse: string | null = null) =>
  describeResultFile({
    fileName: 'megvii_val.json',
    fileSize: 224_899_254,
    readMs: 1042,
    summary,
    splitOf,
    inUse,
  });

describe('describeResultFile — the dialog that asks before a file is used', () => {
  it('names the file, its size, how long reading took, and what the file says about itself', () => {
    const model = dialog(MEGVII());
    expect(model.title).toBe('Use these 3D results?');
    expect(model.fileName).toBe('megvii_val.json');
    expect(model.fileFacts).toBe('225 MB · read in 1.0 s');
    expect(model.kind).toBe('nuScenes detection results · the file says: LiDAR only · no model name in the file');
    expect(model.confirm).toBe('Use these results');
    expect(model.cancel).toBe('Cancel');
    expect(model.kept).toBe(RESULT_KEPT_SENTENCE);
    expect(model.replaces).toBeNull();
  });

  it('says so when the file does not say what the model used', () => {
    expect(dialog(MEGVII({ inputs: {} })).kind).toBe(
      'nuScenes detection results · the file does not say what the model used · no model name in the file',
    );
  });

  it('gives the frames in numbers: in the file, used (per scene), skipped, not covered; and the boxes read', () => {
    const rows = dialog(MEGVII()).rows;
    expect(rows.map((row) => [row.term, row.value])).toEqual([
      ['Frames in the file', '6,019'],
      ['Used', '162'],
      ['Skipped', '5,857'],
      ['Not covered', '242'],
      ['Boxes read', '13,279'],
    ]);
    expect(rows[1].note).toBe(
      'frames of this app · scene-0103 40/40 · scene-0553 41/41 · scene-0796 40/40 · scene-0916 41/41',
    );
    expect(rows[2].note).toBe('frames of scenes this app does not hold (it holds 10 scenes of nuScenes)');
    expect(rows[3].note).toBe('frames of this app the file has no entry for (in 6 scenes) — they stay unscored');
    expect(rows[4].note).toBe('10 classes · score 0.10 – 0.97');
    expect(rows.filter((row) => row.tone === 'warn')).toEqual([]);
  });

  it('a file that is exactly the app’s frames says there is nothing skipped and nothing missing', () => {
    const rows = dialog(everyScene(MEGVII({ framesInFile: 404, framesSkipped: 0 }))).rows;
    expect(rows[2]).toMatchObject({ value: '0', note: 'the file holds no frame of a scene this app does not have' });
    expect(rows[3]).toMatchObject({ value: '0', note: 'the file has an entry for every frame of this app' });
  });

  it('a file of which only a part could be read: the rows and one sentence, in the warning tone', () => {
    const summary = MEGVII({
      framesUsed: 160,
      framesUnreadable: 2,
      boxesRead: 13000,
      boxesLeftOut: 279,
      leftOutBy: { 'not-an-object': 0, position: 0, size: 4, rotation: 0, class: 275, score: 0 },
    });
    const model = dialog(summary);
    const warn = model.rows.filter((row) => row.tone === 'warn');
    expect(warn).toEqual([
      { term: 'Unreadable', value: '2', note: 'frames of this app whose entry is not a list of boxes', tone: 'warn' },
      { term: 'Left out', value: '279', note: '275 unknown detection_name · 4 no usable size', tone: 'warn' },
    ]);
    expect(model.notices.find((notice) => notice.part === 'partial')).toEqual({
      part: 'partial',
      tone: 'warn',
      text: 'Only part of this file could be read: 279 of the 13,279 boxes of the used frames were left out, and 2 frames of this app could not be read. What is drawn and scored is the part that was read.',
    });
  });

  it('a clean file has exactly one notice: what the numbers are', () => {
    const notices = dialog(MEGVII()).notices;
    expect(notices).toEqual([
      {
        part: 'scope',
        tone: 'info',
        text: 'All 4 scenes the file covers are in nuScenes’ validation split. The numbers compare this file with this app’s labels by the nuScenes detection benchmark’s rules — 162 frames. They are not a statement about the model.',
      },
    ]);
  });

  it('a synthetic file is said to be one before anything else', () => {
    const notices = dialog(MEGVII({ synthetic: true })).notices;
    expect(notices[0].part).toBe('synthetic');
    expect(notices[0].tone).toBe('warn');
    expect(notices[0].text).toContain('not written by a model');
  });

  it('says which uploaded file it would replace', () => {
    expect(dialog(MEGVII(), 'older_results.json').replaces).toBe(
      'These results replace older_results.json, the uploaded file in use now.',
    );
  });

  it('never calls a number the model’s performance', () => {
    const text = JSON.stringify([
      dialog(MEGVII()),
      dialog(everyScene(MEGVII({ synthetic: true, framesOverBoxLimit: 3, scoresOutOfRange: 9 }))),
      describeAccepted(10),
    ]);
    expect(text).not.toMatch(/performance|accuracy of the model|how good/i);
  });
});

describe('describeSplits', () => {
  it('validation scenes only', () => {
    expect(describeSplits(MEGVII(), splitOf)).toEqual({
      text: 'All 4 scenes the file covers are in nuScenes’ validation split.',
      tone: 'info',
      val: 4,
      train: 0,
      unknown: 0,
    });
  });

  it('one validation scene', () => {
    const one = MEGVII({ scenes: [{ scene: 'scene-0916', frames: 41, framesUsed: 41, boxes: 9 }] });
    expect(describeSplits(one, splitOf)?.text).toBe('The scene the file covers is in nuScenes’ validation split.');
  });

  it('training scenes among them: a warning, a conditional — never "the model has seen them"', () => {
    const note = describeSplits(everyScene(MEGVII()), splitOf);
    expect(note).toEqual({
      text: '6 of the 10 scenes the file covers are in nuScenes’ training split. A model trained on that split has seen those scenes, so the training and the validation scenes are scored apart.',
      tone: 'warn',
      val: 4,
      train: 6,
      unknown: 0,
    });
    expect(note?.text).not.toMatch(/this model|the model has seen/i);
  });

  it('training scenes only', () => {
    const train = MEGVII({
      scenes: [
        { scene: 'scene-0061', frames: 39, framesUsed: 39, boxes: 9 },
        { scene: 'scene-0655', frames: 41, framesUsed: 3, boxes: 9 },
      ],
    });
    expect(describeSplits(train, splitOf)?.text).toBe(
      'All 2 scenes the file covers are in nuScenes’ training split. A model trained on that split has seen those scenes.',
    );
    const single = MEGVII({ scenes: [{ scene: 'scene-0061', frames: 39, framesUsed: 39, boxes: 9 }] });
    expect(describeSplits(single, splitOf)?.text).toBe(
      'The scene the file covers is in nuScenes’ training split. A model trained on that split has seen that scene.',
    );
  });

  it('a scene whose split the data does not say is not guessed', () => {
    const note = describeSplits(MEGVII(), (scene) => (scene === 'scene-0916' ? null : 'val'));
    expect(note).toMatchObject({ tone: 'info', val: 3, train: 0, unknown: 1 });
    expect(note?.text).toBe(
      '3 of the 4 scenes the file covers are in nuScenes’ validation split. This app’s data does not say which split 1 of the 4 scenes belongs to.',
    );
    expect(describeSplits(MEGVII(), () => null)?.text).toBe(
      'This app’s data does not say which split the 4 scenes belong to.',
    );
  });

  it('is null when the file covers no scene', () => {
    const none = MEGVII({ scenes: MEGVII().scenes.map((scene) => ({ ...scene, framesUsed: 0 })) });
    expect(describeSplits(none, splitOf)).toBeNull();
  });

  it('the two marks say what the split means, and the training one stays conditional', () => {
    expect(SPLIT_TEXT.val.tag).toBe('val');
    expect(SPLIT_TEXT.train.tag).toBe('train');
    expect(SPLIT_TEXT.train.title).toContain('A model trained on that split has seen this scene');
    expect(SPLIT_TEXT.train.title).toContain('is not in the file');
  });
});

describe('describeBoxLimit', () => {
  it('is null for a file inside the limit', () => {
    expect(describeBoxLimit(MEGVII())).toBeNull();
  });

  it('says how many frames are over it, the most boxes, and that the benchmark’s tool refuses such a file', () => {
    expect(describeBoxLimit(MEGVII({ framesOverBoxLimit: 3, maxBoxesInFrame: 1812 }))).toBe(
      '3 frames of the file hold more than 500 boxes (the most: 1,812). The benchmark’s own tool, nuscenes-devkit, refuses such a file; here it is read and scored as it is.',
    );
    expect(describeBoxLimit(MEGVII({ framesOverBoxLimit: 1, maxBoxesInFrame: 501 }))).toContain(
      '1 frame of the file holds more than 500 boxes (the most: 501).',
    );
  });

  it('is a warning in the dialog', () => {
    const notice = dialog(MEGVII({ framesOverBoxLimit: 3, maxBoxesInFrame: 1812 })).notices.find(
      (item) => item.part === 'box-limit',
    );
    expect(notice?.tone).toBe('warn');
  });
});

describe('describeScoreOutliers', () => {
  it('is null for a file inside 0 … 1', () => {
    expect(describeScoreOutliers(MEGVII())).toBeNull();
  });

  it('says how many boxes, the file’s range, and what the slider does', () => {
    expect(describeScoreOutliers(MEGVII({ scoresOutOfRange: 1203, scoreMin: -0.204, scoreMax: 3.4 }))).toBe(
      '1,203 boxes score outside 0 … 1 (the file’s scores run from -0.20 to 3.40). The format says 0 … 1, but the benchmark’s tool does not check it: the scores are used as they are, and the MIN SCORE slider follows the file’s range.',
    );
    expect(describeScoreOutliers(MEGVII({ scoresOutOfRange: 1, scoreMin: 0.1, scoreMax: 1.5 }))).toContain(
      '1 box scores outside 0 … 1 (the file’s scores run from 0.10 to 1.50).',
    );
  });
});

describe('describePartialRead', () => {
  it('is null when everything of the used frames was read', () => {
    expect(describePartialRead(MEGVII())).toBeNull();
  });

  it('names only what went wrong', () => {
    expect(describePartialRead(MEGVII({ boxesRead: 10, boxesLeftOut: 2 }))).toBe(
      'Only part of this file could be read: 2 of the 12 boxes of the used frames were left out. What is drawn and scored is the part that was read.',
    );
    expect(describePartialRead(MEGVII({ boxesRead: 13109, boxesLeftOut: 1 }))).toBe(
      'Only part of this file could be read: 1 of the 13,110 boxes of the used frames was left out. What is drawn and scored is the part that was read.',
    );
    expect(describePartialRead(MEGVII({ framesUnreadable: 1 }))).toBe(
      'Only part of this file could be read: 1 frame of this app could not be read. What is drawn and scored is the part that was read.',
    );
  });
});

describe('the dialog for a file that cannot be used', () => {
  it('has a title, and says what WOULD work', () => {
    expect(REJECTED_TITLE).toBe('This file cannot be used');
    expect(describeAccepted(10)).toBe(
      'A nuScenes detection result file — {"meta": …, "results": {sample_token: [boxes]}}, as nuscenes-devkit, MMDetection3D or OpenPCDet write it — with results for at least one frame of the 10 scenes of nuScenes shown here. This app cannot take in a new dataset.',
    );
  });
});

describe('the shipped practice file ("Download sample results")', () => {
  it('is where the menu says it is, and as big as the menu says', () => {
    const bytes = readFileSync(publicFile(SAMPLE_RESULT_FILE.path));
    expect(bytes.length).toBe(SAMPLE_RESULT_FILE.bytes);
    expect(SAMPLE_RESULT_FILE.path.endsWith(`/${SAMPLE_RESULT_FILE.name}`)).toBe(true);
  });
});
