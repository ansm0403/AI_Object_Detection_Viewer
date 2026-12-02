import { describe, expect, it } from 'vitest';
import { DEFAULT_MIN_SCORE, IOU_THRESHOLD, evaluateFrames, parsePredictions } from '@/lib/evaluation';
import { parseNuScenes, parseSceneCatalog } from '@/lib/nuscenes';
import { readPublicJson } from '@/lib/nuscenes/test-helpers';
import {
  MOMENT_GAP_FRAMES,
  describeFolded,
  describeMoments,
  foldMoments,
  momentOfFrame,
  momentsTitle,
  stepMoment,
} from './moments';
import { searchScenes, sortHits, type SearchHit, type SearchScene } from './search';

/** A hit of `scene` at 1-based frame `number` with `value`. */
const hit = (scene: string, number: number, value: number): SearchHit => ({
  scene,
  frameId: `${scene}#${number}`,
  frameIndex: number - 1,
  boxCount: 10,
  values: [value],
});
const ids = (hits: readonly SearchHit[]) => hits.map((h) => h.frameId);

describe('foldMoments', () => {
  it('folds the frames within the gap of a better frame of the same scene into that frame', () => {
    // value order: a run of one scene, as the list showed it
    const hits = [hit('s', 14, 47), hit('s', 15, 46), hit('s', 16, 45), hit('s', 17, 43), hit('s', 20, 38)];
    const moments = foldMoments(hits, 4);
    expect(moments.map((m) => m.hit.frameId)).toEqual(['s#14', 's#20']);
    expect(ids(moments[0].folded)).toEqual(['s#15', 's#16', 's#17']);
    expect([moments[0].firstFrame, moments[0].lastFrame]).toEqual([13, 16]);
    expect(moments[1].folded).toEqual([]);
  });

  it('the distance is to the SHOWN frame: a moment never reaches further than the gap on either side', () => {
    // #5 opens; #9 is 4 away (folded); #13 is 8 away from #5 although 4 from #9 → its own moment
    const moments = foldMoments([hit('s', 5, 9), hit('s', 9, 8), hit('s', 13, 7)], 4);
    expect(moments.map((m) => m.hit.frameId)).toEqual(['s#5', 's#13']);
    expect(ids(moments[0].folded)).toEqual(['s#9']);
  });

  it('frames on both sides are folded, and the covered range follows them', () => {
    const moments = foldMoments([hit('s', 7, 20), hit('s', 8, 19), hit('s', 6, 18), hit('s', 3, 5), hit('s', 11, 5)], 4);
    expect(moments).toHaveLength(1);
    expect([moments[0].firstFrame, moments[0].lastFrame]).toEqual([2, 10]);
    expect(moments[0].folded).toHaveLength(4);
  });

  it('the same frame numbers in another scene are another moment', () => {
    const moments = foldMoments([hit('a', 7, 20), hit('b', 7, 18), hit('a', 8, 17), hit('b', 9, 16)], 4);
    expect(moments.map((m) => m.hit.frameId)).toEqual(['a#7', 'b#7']);
    expect(ids(moments[0].folded)).toEqual(['a#8']);
    expect(ids(moments[1].folded)).toEqual(['b#9']);
  });

  it('a hit close to two shown frames goes to the earlier (better) one', () => {
    // #10 and #16 are both shown (6 apart); #13 is 3 from each
    const moments = foldMoments([hit('s', 10, 9), hit('s', 16, 8), hit('s', 13, 7)], 4);
    expect(ids(moments[0].folded)).toEqual(['s#13']);
    expect(moments[1].folded).toEqual([]);
  });

  it('keeps the order of the list and loses no hit', () => {
    const hits = [hit('a', 3, 9), hit('b', 30, 8), hit('a', 4, 7), hit('a', 20, 6), hit('b', 31, 5), hit('c', 1, 4)];
    const moments = foldMoments(hits, 4);
    expect(moments.map((m) => m.hit.frameId)).toEqual(['a#3', 'b#30', 'a#20', 'c#1']);
    expect(moments.reduce((n, m) => n + 1 + m.folded.length, 0)).toBe(hits.length);
  });

  it('does not change the list it was given', () => {
    const hits = [hit('s', 1, 3), hit('s', 2, 2)];
    const copy = JSON.stringify(hits);
    foldMoments(hits, 4);
    expect(JSON.stringify(hits)).toBe(copy);
  });

  it('an empty list gives no moments; a gap of 0, a negative or a non-number folds nothing', () => {
    expect(foldMoments([], 4)).toEqual([]);
    const hits = [hit('s', 1, 3), hit('s', 2, 2)];
    for (const gap of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(foldMoments(hits, gap).map((m) => m.folded.length)).toEqual([0, 0]);
    }
  });

  it('the default gap is 4 frames', () => {
    expect(MOMENT_GAP_FRAMES).toBe(4);
    expect(foldMoments([hit('s', 1, 3), hit('s', 5, 2), hit('s', 6, 1)]).map((m) => m.hit.frameId)).toEqual(['s#1', 's#6']);
  });
});

describe('momentOfFrame and stepMoment', () => {
  const moments = foldMoments([hit('a', 7, 20), hit('a', 8, 19), hit('b', 3, 18), hit('a', 20, 10), hit('b', 4, 9)], 4);
  // rows: a#7 (+a#8) · b#3 (+b#4) · a#20

  it('finds the moment of a shown frame and of a folded one; none for a frame that is no hit', () => {
    expect(momentOfFrame(moments, 'a#7')?.hit.frameId).toBe('a#7');
    expect(momentOfFrame(moments, 'b#4')?.hit.frameId).toBe('b#3');
    expect(momentOfFrame(moments, 'a#30')).toBeNull();
    expect(momentOfFrame(moments, null)).toBeNull();
  });

  it('steps from row to row', () => {
    expect(stepMoment(moments, 'a#7', 1)?.frameId).toBe('b#3');
    expect(stepMoment(moments, 'b#3', 1)?.frameId).toBe('a#20');
    expect(stepMoment(moments, 'a#20', -1)?.frameId).toBe('b#3');
  });

  it('a folded frame counts as being on its row: the step goes to the neighbouring rows', () => {
    expect(stepMoment(moments, 'b#4', 1)?.frameId).toBe('a#20');
    expect(stepMoment(moments, 'b#4', -1)?.frameId).toBe('a#7');
  });

  it('does not wrap: past either end there is nothing to open (also from a folded frame)', () => {
    expect(stepMoment(moments, 'a#20', 1)).toBeNull();
    expect(stepMoment(moments, 'a#7', -1)).toBeNull();
    expect(stepMoment(moments, 'a#8', -1)).toBeNull();
  });

  it('from a frame that is no hit: forward opens the first row, backward the last', () => {
    expect(stepMoment(moments, 'a#30', 1)?.frameId).toBe('a#7');
    expect(stepMoment(moments, null, -1)?.frameId).toBe('a#20');
  });

  it('no rows: nothing; a step of 0 or not a number stays', () => {
    expect(stepMoment([], 'a#7', 1)).toBeNull();
    expect(stepMoment(moments, 'b#3', 0)).toBeNull();
    expect(stepMoment(moments, 'b#3', Number.NaN)).toBeNull();
  });
});

describe('the words on screen', () => {
  it('the line above the list: how many rows and what one row stands for', () => {
    expect(describeMoments(36)).toBe('36 moments · ±4 frames (~2 s) each');
    expect(describeMoments(1)).toBe('1 moment · ±4 frames (~2 s) each');
    expect(describeMoments(5, 3)).toBe('5 moments · ±3 frames (~1.5 s) each');
  });

  it('the tooltip says the rule in full and that scene order lists every frame', () => {
    expect(momentsTitle()).toContain('within 4 frames (about 2 s)');
    expect(momentsTitle()).toContain('Scene order lists every frame');
  });

  it('a row says how many frames it folds and which frames it covers, 1-based', () => {
    const [moment] = foldMoments([hit('s', 7, 20), hit('s', 3, 19), hit('s', 11, 18)], 4);
    expect(describeFolded(moment)?.text).toBe('+2 · #3–11');
    expect(describeFolded(moment)?.title).toContain('2 more matching frames');
    const [one] = foldMoments([hit('s', 7, 20), hit('s', 8, 19)], 4);
    expect(describeFolded(one)?.title).toContain('1 more matching frame of this moment (frames #7–#8) is folded');
  });

  it('a row with nothing folded says nothing', () => {
    const [alone] = foldMoments([hit('s', 7, 20)], 4);
    expect(describeFolded(alone)).toBeNull();
  });
});

describe('moments over the shipped scenes (measured on the app before the change)', () => {
  const catalog = parseSceneCatalog(readPublicJson('/sample-data/nuscenes/scenes.json'));
  if (!catalog) throw new Error('scenes.json did not parse');
  const rules = { minScore: DEFAULT_MIN_SCORE, iouThreshold: IOU_THRESHOLD };
  const scenes: SearchScene[] = catalog.scenes.map((info) => {
    const frames = parseNuScenes(readPublicJson(info.framesUrl));
    const predictions = info.predictionsUrl ? parsePredictions(readPublicJson(info.predictionsUrl)) : null;
    return {
      name: info.name,
      night: info.night,
      frames,
      evaluation: predictions ? evaluateFrames(frames, predictions, rules).byFrame : null,
    };
  });
  const label = (m: { hit: SearchHit; folded: SearchHit[] }) =>
    `${m.hit.scene.replace('scene-', '')}#${m.hit.frameIndex + 1}${m.folded.length ? `(+${m.folded.length})` : ''}`;

  it('"person within 20 m ≥ 5": 177 frames are 36 moments, and no frame is lost', () => {
    const hits = sortHits(searchScenes(scenes, [{ kind: 'objects', class: 'person', within: 20, min: 5 }]).hits, 'value');
    const moments = foldMoments(hits);
    expect(moments).toHaveLength(36);
    expect(moments.reduce((n, m) => n + 1 + m.folded.length, 0)).toBe(177);
    expect(moments.slice(0, 6).map(label)).toEqual(['0916#7(+8)', '0103#7(+8)', '0916#12(+4)', '0061#20(+8)', '0916#17(+4)', '0061#25(+4)']);
  });

  it('"model missed ≥ 15": 135 frames are 30 moments; scene-1094 #14 folds its eight neighbours', () => {
    const hits = sortHits(searchScenes(scenes, [{ kind: 'model', what: 'missed', min: 15 }]).hits, 'value');
    const moments = foldMoments(hits);
    expect(moments).toHaveLength(30);
    expect(moments.slice(0, 3).map(label)).toEqual(['1094#14(+8)', '1094#20(+5)', '0061#7(+8)']);
  });
});
