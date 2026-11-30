import { describe, expect, it } from 'vitest';
import { modelBoxId } from '@/lib/detection3d';
import { predictionId } from '@/lib/evaluation/parse';
import { describeNoPath, pathStatusOf, PATH_LEGEND, PATH_SWITCH } from './describe';
import type { Track } from './track';

const track = (frames: number): Track => ({
  objectId: 'a',
  points: Array.from({ length: frames }, (_, i) => ({ frameIndex: i, frameId: `f${i}`, global: [i, 0, 0] })),
});

describe('pathStatusOf', () => {
  it('shows a path for an object that is in two or more frames', () => {
    expect(pathStatusOf('a', track(2))).toEqual({ kind: 'shown', frames: 2 });
    expect(pathStatusOf('a', track(41))).toEqual({ kind: 'shown', frames: 41 });
  });

  it('says why there is none', () => {
    expect(pathStatusOf(null, null)).toEqual({ kind: 'no-selection' });
    expect(pathStatusOf(null, track(5))).toEqual({ kind: 'no-selection' });
    expect(pathStatusOf('a', track(1))).toEqual({ kind: 'one-frame' });
    expect(pathStatusOf('a', track(0))).toEqual({ kind: 'not-in-scene' });
    expect(pathStatusOf('a', null)).toEqual({ kind: 'not-in-scene' });
  });

  it('draws none for a box the filters hide — whatever its track', () => {
    expect(pathStatusOf('a', track(41), true)).toEqual({ kind: 'hidden' });
    expect(pathStatusOf('a', track(1), true)).toEqual({ kind: 'hidden' });
    // nothing selected / not in the scene: there is no box that could be hidden
    expect(pathStatusOf(null, null, true)).toEqual({ kind: 'no-selection' });
    expect(pathStatusOf('a', track(0), true)).toEqual({ kind: 'not-in-scene' });
  });

  it('never draws a path for a model box, whatever the track says', () => {
    const id = predictionId('frame-token', 'CAM_FRONT', 3);
    expect(pathStatusOf(id, null)).toEqual({ kind: 'model-box' });
    expect(pathStatusOf(id, track(7))).toEqual({ kind: 'model-box' });
  });

  it('nor for a 3D model box of an uploaded result (F10)', () => {
    const id = modelBoxId('frame-token', 17);
    expect(pathStatusOf(id, null)).toEqual({ kind: 'model-box' });
    expect(pathStatusOf(id, track(7), true)).toEqual({ kind: 'model-box' });
  });
});

describe('describeNoPath', () => {
  it('is silent when a path is drawn', () => {
    expect(describeNoPath({ kind: 'shown', frames: 41 })).toBeNull();
  });

  it('gives one line per reason', () => {
    expect(describeNoPath({ kind: 'no-selection' })).toBe('select a box to see its path');
    expect(describeNoPath({ kind: 'one-frame' })).toBe('this box is in one frame only — no path');
    expect(describeNoPath({ kind: 'model-box' })).toBe('model boxes have no path — they are not followed across frames');
    expect(describeNoPath({ kind: 'not-in-scene' })).toBe('no path — the selected box is not in this scene');
    expect(describeNoPath({ kind: 'hidden' })).toBe('the selected box is hidden by the filters — no path');
  });
});

describe('the wording (Immutable Rule #6)', () => {
  it('says the points are box positions and the line is not measured', () => {
    expect(PATH_LEGEND.point).toBe('box position in each frame (~0.5 s apart)');
    expect(PATH_LEGEND.line).toBe('straight line between frames — not measured');
  });

  it('does not call the points labels (an edited box is not a label) or the line the way the object went', () => {
    const all = [PATH_LEGEND.point, PATH_LEGEND.line, PATH_SWITCH.title, PATH_SWITCH.label].join(' ').toLowerCase();
    expect(all).not.toMatch(/label|actual|real path|travel|drove|route/);
    expect(PATH_SWITCH.title).toMatch(/not measured/);
  });
});
