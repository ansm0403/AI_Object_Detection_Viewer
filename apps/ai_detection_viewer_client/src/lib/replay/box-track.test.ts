import { describe, expect, it } from 'vitest';
import { boxInFrame } from '@/lib/nuscenes/box-views';
import { BoxTrack, boxInSweepFrame } from './box-track';
import type { Pose, ReplayBox } from './types';

const T0 = 1_000_000_000;
const T1 = T0 + 500_000; // keyframes are about half a second apart
const T2 = T1 + 500_000;

const car = (x: number, yawQuat: [number, number, number, number] = [1, 0, 0, 0]): ReplayBox => ({
  id: 'car',
  category: 'vehicle.car',
  translation: [x, 20, 1],
  size: [2, 4.5, 1.6],
  rotation: yawQuat,
});
const person = (x: number): ReplayBox => ({ id: 'person', category: 'human.pedestrian.adult', translation: [x, 5, 1], size: [0.6, 0.6, 1.8], rotation: [1, 0, 0, 0] });

describe('BoxTrack', () => {
  it('exactly at a keyframe: that keyframe\'s boxes, marked measured, untouched', () => {
    const track = new BoxTrack();
    track.add(T0, [car(10), person(3)]);
    track.add(T1, [car(15)]);

    const at = track.at(T0);

    expect(at.source).toBe('measured');
    expect(at.fromUs).toBe(T0);
    expect(at.boxes.map((b) => [b.id, b.source])).toEqual([
      ['car', 'measured'],
      ['person', 'measured'],
    ]);
    expect(at.boxes[0].geometry).toEqual({ translation: [10, 20, 1], size: [2, 4.5, 1.6], rotation: [1, 0, 0, 0] });
  });

  it('between two keyframes: the box is partway along, and it says it is interpolated', () => {
    const track = new BoxTrack();
    track.add(T0, [car(10)]);
    track.add(T1, [car(15)]);

    // 100 ms after the first keyframe = one fifth of the way.
    const at = track.at(T0 + 100_000);

    expect(at.source).toBe('interpolated');
    expect([at.fromUs, at.toUs]).toEqual([T0, T1]);
    expect(at.boxes).toHaveLength(1);
    expect(at.boxes[0].source).toBe('interpolated');
    expect(at.boxes[0].geometry.translation[0]).toBeCloseTo(11, 10);
    expect(at.boxes[0].geometry.translation.slice(1)).toEqual([20, 1]);
  });

  it('a box that stands still stays exactly where it is while being filled in', () => {
    const track = new BoxTrack();
    track.add(T0, [car(10)]);
    track.add(T1, [car(10)]);
    expect(track.at(T0 + 250_000).boxes[0].geometry).toEqual({ translation: [10, 20, 1], size: [2, 4.5, 1.6], rotation: [1, 0, 0, 0] });
  });

  it('turns along the shortest arc', () => {
    // 0° and 90° about the up axis, as [w, x, y, z].
    const s = Math.SQRT1_2;
    const track = new BoxTrack();
    track.add(T0, [car(10, [1, 0, 0, 0])]);
    track.add(T1, [car(10, [s, 0, 0, s])]);

    const [w, x, y, z] = track.at(T0 + 250_000).boxes[0].geometry.rotation; // halfway → 45°

    expect(w).toBeCloseTo(Math.cos(Math.PI / 8), 6);
    expect(z).toBeCloseTo(Math.sin(Math.PI / 8), 6);
    expect([x, y]).toEqual([0, 0]);
  });

  it('an object that is in only one of the two keyframes is not filled in', () => {
    const track = new BoxTrack();
    track.add(T0, [car(10), person(3)]); // the person is gone at T1
    track.add(T1, [car(15), { ...person(9), id: 'newcomer' }]); // someone appears at T1

    expect(track.at(T0).boxes.map((b) => b.id)).toEqual(['car', 'person']);
    expect(track.at(T0 + 250_000).boxes.map((b) => b.id)).toEqual(['car']);
    expect(track.at(T1).boxes.map((b) => b.id)).toEqual(['car', 'newcomer']);
  });

  it('when the next keyframe is not known, the last labels are held — and marked as held, not measured', () => {
    const track = new BoxTrack();
    track.add(T0, [car(10)]);

    const at = track.at(T0 + 300_000);

    expect(at.source).toBe('held');
    expect([at.fromUs, at.toUs]).toEqual([T0, null]);
    expect(at.boxes[0]).toMatchObject({ id: 'car', source: 'held', geometry: { translation: [10, 20, 1] } });
  });

  it('labels older than 1.2 s are not held any longer, and a gap that long is not bridged', () => {
    const track = new BoxTrack();
    track.add(T0, [car(10)]);
    expect(track.at(T0 + 1_300_000)).toMatchObject({ source: 'none', boxes: [] });

    track.add(T0 + 2_000_000, [car(50)]); // a keyframe went missing in between
    expect(track.at(T0 + 600_000).source).toBe('held');
    expect(track.at(T0 + 1_500_000).source).toBe('none');
    expect(track.at(T0 + 2_000_000).source).toBe('measured');
  });

  it('before the first keyframe there is nothing to draw', () => {
    const track = new BoxTrack();
    expect(track.at(T0)).toEqual({ boxes: [], source: 'none', fromUs: null, toUs: null });
    track.add(T1, [car(15)]);
    expect(track.at(T0).source).toBe('none');
  });

  it('takes keyframes in any order, replaces one that is sent again, and remembers only a few', () => {
    const track = new BoxTrack();
    track.add(T1, [car(15)]);
    track.add(T0, [car(10)]);
    expect(track.knownTimesUs()).toEqual([T0, T1]);

    track.add(T0, [car(11)]); // re-sent after a seek
    expect(track.knownTimesUs()).toEqual([T0, T1]);
    expect(track.at(T0).boxes[0].geometry.translation[0]).toBe(11);

    for (let k = 2; k < 12; k += 1) track.add(T0 + k * 500_000, [car(k)]);
    expect(track.knownTimesUs()).toHaveLength(6);
    expect(track.knownTimesUs()[0]).toBe(T0 + 6 * 500_000);
  });

  it('clear forgets everything', () => {
    const track = new BoxTrack();
    track.add(T0, [car(10)]);
    track.add(T2, [car(20)]);
    track.clear();
    expect(track.knownTimesUs()).toEqual([]);
    expect(track.at(T0).source).toBe('none');
  });

  it('the id of a filled-in box is the object\'s instance token, unchanged (Immutable Rule #1)', () => {
    const track = new BoxTrack();
    const token = '8a26f7d4c0b34e0f9a1b2c3d4e5f6a7b';
    track.add(T0, [{ ...car(10), id: token }]);
    track.add(T1, [{ ...car(15), id: token }]);
    expect(track.at(T0 + 123_456).boxes[0].id).toBe(token);
  });
});

describe('boxInSweepFrame', () => {
  it('is the keyframe view\'s conversion with the sweep\'s ego pose', () => {
    const track = new BoxTrack();
    track.add(T0, [car(410)]);
    const box = track.at(T0).boxes[0];
    const ego: Pose = { translation: [400, 15, 0], rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] };

    expect(boxInSweepFrame(box, ego)).toEqual(boxInFrame(box.geometry, ego));
  });

  it('a parked object keeps its place on the map while the car drives past it', () => {
    const track = new BoxTrack();
    track.add(T0, [car(410)]);
    track.add(T1, [car(410)]);
    const box = track.at(T0 + 250_000).boxes[0];

    // The car moves 5 m forward (global +x, no rotation) between two sweeps.
    const near = boxInSweepFrame(box, { translation: [400, 20, 0], rotation: [1, 0, 0, 0] });
    const later = boxInSweepFrame(box, { translation: [405, 20, 0], rotation: [1, 0, 0, 0] });

    // Render frame: forward is −z. The box was 10 m ahead, then 5 m ahead.
    expect(near.center[2]).toBeCloseTo(-10, 9);
    expect(later.center[2]).toBeCloseTo(-5, 9);
    expect(later.center[0]).toBeCloseTo(near.center[0], 9);
  });
});
