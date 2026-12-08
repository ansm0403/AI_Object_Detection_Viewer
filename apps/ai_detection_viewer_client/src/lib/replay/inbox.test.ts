import { describe, expect, it } from 'vitest';
import { Inbox } from './inbox';
import type { Incoming, Pose } from './types';

const POSE: Pose = { translation: [0, 0, 0], rotation: [1, 0, 0, 0] };
const lidar = (timeUs: number, epoch = 1): Incoming => ({ kind: 'lidar', epoch, timeUs, egoPose: POSE, pointCount: 0, points: new Uint8Array(0), isKeyFrame: false });
const camera = (timeUs: number, epoch = 1): Incoming => ({ kind: 'camera', epoch, timeUs, egoPose: POSE, data: new Uint8Array(0), isKeyFrame: false });
const clock = (timeUs: number, epoch = 1): Incoming => ({ kind: 'clock', epoch, timeUs, playing: true, speed: 1, droppedLidar: 0, droppedCamera: 0 });
const boxes = (timeUs: number, epoch = 1): Incoming => ({ kind: 'boxes', epoch, timeUs, sampleToken: 's', boxes: [] });

function inbox(epoch = 1): Inbox {
  const box = new Inbox();
  box.setEpoch(epoch);
  return box;
}

describe('Inbox', () => {
  it('hands a sweep over once', () => {
    const box = inbox();
    box.accept(lidar(100));
    expect(box.takeLidar()?.timeUs).toBe(100);
    expect(box.takeLidar()).toBeNull();
    expect(box.snapshot().droppedLidar).toBe(0);
  });

  it('when sweeps arrive faster than they are taken, only the newest waits and the rest are counted', () => {
    const box = inbox();
    for (const t of [100, 150, 200, 250]) box.accept(lidar(t));
    expect(box.takeLidar()?.timeUs).toBe(250);
    expect(box.snapshot()).toMatchObject({ droppedLidar: 3, droppedCamera: 0 });
  });

  it('sweeps and photos do not push each other out', () => {
    const box = inbox();
    box.accept(lidar(100));
    box.accept(camera(110));
    box.accept(camera(210));
    expect(box.takeLidar()?.timeUs).toBe(100);
    expect(box.takeCamera()?.timeUs).toBe(210);
    expect(box.snapshot()).toMatchObject({ droppedLidar: 0, droppedCamera: 1 });
  });

  it('keeps only the newest clock, without counting the older ones as dropped', () => {
    const box = inbox();
    box.accept(clock(1));
    box.accept(clock(2));
    expect(box.takeClock()?.timeUs).toBe(2);
    expect(box.takeClock()).toBeNull();
    expect(box.snapshot()).toEqual({ droppedLidar: 0, droppedCamera: 0, stale: 0 });
  });

  it('never loses labels, scene info, end or errors, and keeps their order', () => {
    const box = inbox();
    box.accept(boxes(0));
    for (let t = 0; t < 100; t += 1) box.accept(lidar(t));
    box.accept(boxes(500));
    box.accept({ kind: 'error', epoch: 1, message: 'x' });
    box.accept({ kind: 'end', epoch: 1 });
    const kinds: string[] = [];
    for (let m = box.takeOrdered(); m; m = box.takeOrdered()) kinds.push(m.kind === 'boxes' ? `boxes@${m.timeUs}` : m.kind);
    expect(kinds).toEqual(['boxes@0', 'boxes@500', 'error', 'end']);
  });

  it('stays small however much arrives without being taken', () => {
    const box = inbox();
    for (let t = 0; t < 10_000; t += 1) {
      box.accept(lidar(t));
      box.accept(camera(t));
      box.accept(clock(t));
    }
    expect(box.size()).toBe(3);
    expect(box.snapshot().droppedLidar).toBe(9_999);
  });

  it('ignores messages of an epoch that is not current, and counts them apart from drops', () => {
    const box = inbox(3);
    expect(box.accept(lidar(100, 2))).toBe(false);
    expect(box.accept(boxes(0, 2))).toBe(false);
    expect(box.accept(lidar(900, 3))).toBe(true);
    expect(box.takeLidar()?.timeUs).toBe(900);
    expect(box.takeOrdered()).toBeNull();
    expect(box.snapshot()).toEqual({ droppedLidar: 0, droppedCamera: 0, stale: 2 });
  });

  it('a new epoch forgets what waits — it belonged to the moment being left — without counting it', () => {
    const box = inbox(1);
    box.accept(lidar(100));
    box.accept(camera(110));
    box.accept(boxes(0));
    box.accept(clock(100));

    box.setEpoch(2);

    expect(box.size()).toBe(0);
    expect(box.currentEpoch()).toBe(2);
    expect(box.snapshot()).toEqual({ droppedLidar: 0, droppedCamera: 0, stale: 0 });
    // A message of the old epoch that was still on its way arrives late: ignored.
    box.accept(lidar(150, 1));
    expect(box.hasLidar()).toBe(false);
    expect(box.snapshot().stale).toBe(1);
  });

  // (F14 follow-up) Stream entered at a moment: Open (#1) and Seek (#2) leave together, so the
  // server's answer to the Open arrives when epoch 2 is already current.
  const scene = (epoch: number): Incoming =>
    ({ kind: 'scene', epoch, info: { name: 'scene-test' } }) as unknown as Incoming;

  it('the scene’s description is taken even when a jump inside that scene has overtaken it', () => {
    const box = new Inbox();
    box.setEpoch(1); // Open
    box.setEpoch(2, true); // Seek, before anything arrived

    expect(box.accept(scene(1))).toBe(true);
    expect(box.accept(lidar(0, 1))).toBe(false); // the scene's first moment: not where we are
    expect(box.accept(boxes(0, 1))).toBe(false);
    expect(box.accept(lidar(3_900_000, 2))).toBe(true);

    expect(box.takeOrdered()?.kind).toBe('scene');
    expect(box.takeLidar()?.timeUs).toBe(3_900_000);
    expect(box.snapshot().stale).toBe(2);
  });

  it('…also after several jumps', () => {
    const box = new Inbox();
    box.setEpoch(1);
    box.setEpoch(2, true);
    box.setEpoch(3, true);
    expect(box.accept(scene(1))).toBe(true);
    expect(box.accept(scene(2))).toBe(true);
  });

  it('but not the description of a scene that has been left for another', () => {
    const box = new Inbox();
    box.setEpoch(1); // Open scene A
    box.setEpoch(2, true); // jump in A
    box.setEpoch(3); // Open scene B
    box.setEpoch(4, true); // jump in B

    expect(box.accept(scene(1))).toBe(false); // A's
    expect(box.accept(scene(2))).toBe(false); // A's
    expect(box.accept(scene(3))).toBe(true); // B's
    expect(box.snapshot().stale).toBe(2);
  });

  it('before any epoch is set, epoch 0 is current (so nothing of a real epoch slips in)', () => {
    const box = new Inbox();
    expect(box.accept(lidar(1, 1))).toBe(false);
  });
});
