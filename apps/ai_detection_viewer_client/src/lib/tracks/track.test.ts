import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Pose, Vec3 } from '@/lib/geometry/transforms';
import { boxInFrame, type GlobalBoxGeometry } from '@/lib/nuscenes/box-views';
import type { Frame } from '@/lib/types';
import { bottomCentreOf, globalToRender, nearestPoint, pathOf, trackOf } from './track';

/** A car pose: somewhere on the map, heading `yaw`, and not level (pitch / roll) when asked. */
function pose(x: number, y: number, yaw: number, tilt = 0): Pose {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, -tilt * 1.5, yaw, 'ZYX'));
  return { translation: [x, y, 0], rotation: [q.w, q.x, q.y, q.z] };
}

/** A box on the map: 4 × 2 × 1.6 m, turned `yaw`, its centre 0.8 m above `z`. */
function box(x: number, y: number, z = 0, yaw = 0.3): GlobalBoxGeometry {
  return {
    translation: [x, y, z + 0.8],
    size: [2, 4, 1.6],
    rotation: [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)],
  };
}

/** A frame as the parser builds it: the boxes expressed relative to the car of that frame. */
function frame(id: string, egoPose: Pose | undefined, boxes: Record<string, GlobalBoxGeometry>): Frame {
  return {
    id,
    imageUrl: '',
    imageWidth: 1600,
    imageHeight: 900,
    detections2D: [],
    detections3D: Object.entries(boxes).map(([objectId, geometry]) => ({
      id: objectId,
      class: 'car',
      confidence: 1,
      bbox3D: egoPose
        ? boxInFrame(geometry, egoPose)
        : { center: geometry.translation, size: [4, 2, 1.6] },
    })),
    pointCloud: [],
    ...(egoPose ? { egoPose } : {}),
  };
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The car drives and turns; `parked` stays where it is on the map, `mover` goes 2 m per frame. */
function drive(): Frame[] {
  const poses = [pose(100, 200, 0.1, 0.02), pose(104, 201, 0.3, 0.03), pose(108, 203, 0.7, -0.02), pose(111, 207, 1.1, 0.04)];
  return poses.map((egoPose, i) =>
    frame(`f${i}`, egoPose, { parked: box(120, 210, 0.5), mover: box(90 + 2 * i, 190, 0) }),
  );
}

describe('bottomCentreOf', () => {
  it('is the centre moved down half the height, for a box with no rotation', () => {
    expect(bottomCentreOf({ center: [1, 2, 3], size: [4, 2, 1.6] })).toEqual([1, 2, 3 - 0.8]);
  });

  it('follows the box when the frame is tilted: on the map it is straight below the centre', () => {
    const tilted = pose(50, 60, 0.9, 0.06);
    const geometry = box(70, 80, 1.2, 1.0);
    const track = trackOf([frame('f0', tilted, { a: geometry })], 'a');
    const [x, y, z] = track.points[0].global;
    expect(x).toBeCloseTo(70, 9);
    expect(y).toBeCloseTo(80, 9);
    expect(z).toBeCloseTo(1.2, 9); // the centre is at 1.2 + 0.8, the box is 1.6 high
  });
});

describe('trackOf', () => {
  it('collects the object in frame order, with the frame each point belongs to', () => {
    const track = trackOf(drive(), 'mover');
    expect(track.objectId).toBe('mover');
    expect(track.points.map((p) => [p.frameIndex, p.frameId])).toEqual([[0, 'f0'], [1, 'f1'], [2, 'f2'], [3, 'f3']]);
  });

  it('puts a parked object at ONE place on the map, however the car moved and turned', () => {
    const track = trackOf(drive(), 'parked');
    for (const point of track.points) {
      expect(distance(point.global, [120, 210, 0.5])).toBeLessThan(1e-9);
    }
  });

  it('gives the map positions of a moving object (2 m per frame here)', () => {
    const track = trackOf(drive(), 'mover');
    expect(track.points.map((p) => Number(p.global[0].toFixed(6)))).toEqual([90, 92, 94, 96]);
  });

  it('is empty for an id that is in no frame', () => {
    expect(trackOf(drive(), 'nobody').points).toEqual([]);
  });

  it('is empty when the frames have no car pose (COCO): their boxes cannot be placed on the map', () => {
    const frames = [frame('c0', undefined, { a: box(1, 2) }), frame('c1', undefined, { a: box(1, 2) })];
    expect(trackOf(frames, 'a').points).toEqual([]);
  });

  it('skips a frame the object is not in, keeping the frame positions of the others', () => {
    const frames = drive();
    frames[1] = { ...frames[1], detections3D: frames[1].detections3D.filter((d) => d.id !== 'mover') };
    expect(trackOf(frames, 'mover').points.map((p) => p.frameIndex)).toEqual([0, 2, 3]);
  });
});

describe('pathOf', () => {
  it('passes exactly through the box of the frame on screen', () => {
    const frames = drive();
    const track = trackOf(frames, 'mover');
    frames.forEach((current, index) => {
      const path = pathOf(track, current.egoPose as Pose, index);
      const own = current.detections3D.find((d) => d.id === 'mover');
      const here = path.points.find((p) => p.frameIndex === index);
      expect(here && own && distance(here.position, bottomCentreOf(own.bbox3D))).toBeLessThan(1e-9);
    });
  });

  it('draws a parked object as one point in every frame, although its coordinates differ per frame', () => {
    const frames = drive();
    // relative to the car, the parked box IS somewhere else in every frame …
    const own = frames.map((f) => f.detections3D.find((d) => d.id === 'parked')?.bbox3D.center as Vec3);
    expect(distance(own[0], own[3])).toBeGreaterThan(5);
    // … but its path, drawn in any one frame, does not move
    const track = trackOf(frames, 'parked');
    for (const [index, current] of frames.entries()) {
      const path = pathOf(track, current.egoPose as Pose, index);
      for (const point of path.points) {
        expect(distance(point.position, path.points[0].position)).toBeLessThan(1e-9);
      }
    }
  });

  it('keeps the shape of the path: distances between its points are the distances on the map', () => {
    const frames = drive();
    const track = trackOf(frames, 'mover');
    const path = pathOf(track, frames[2].egoPose as Pose, 2);
    for (let i = 1; i < path.points.length; i += 1) {
      expect(distance(path.points[i].position, path.points[i - 1].position)).toBeCloseTo(2, 9);
    }
  });

  it('marks what lies behind and ahead of the frame on screen', () => {
    const frames = drive();
    const path = pathOf(trackOf(frames, 'mover'), frames[1].egoPose as Pose, 1);
    expect(path.points.map((p) => p.time)).toEqual(['past', 'current', 'future', 'future']);
    expect(path.segments).toEqual([
      { from: 0, to: 1, time: 'past' },
      { from: 1, to: 2, time: 'future' },
      { from: 2, to: 3, time: 'future' },
    ]);
  });

  it('is all past (or all future) when the object is not in the frame on screen', () => {
    const frames = drive();
    const short = frames.map((f, i) => (i < 2 ? f : { ...f, detections3D: f.detections3D.filter((d) => d.id !== 'mover') }));
    const track = trackOf(short, 'mover');
    const after = pathOf(track, frames[3].egoPose as Pose, 3);
    expect(after.points.map((p) => p.time)).toEqual(['past', 'past']);
    expect(after.segments.map((s) => s.time)).toEqual(['past']);
    const late = frames.map((f, i) => (i >= 2 ? f : { ...f, detections3D: f.detections3D.filter((d) => d.id !== 'mover') }));
    const before = pathOf(trackOf(late, 'mover'), frames[0].egoPose as Pose, 0);
    expect(before.points.map((p) => p.time)).toEqual(['future', 'future']);
    expect(before.segments.map((s) => s.time)).toEqual(['future']);
  });

  it('does not join across a frame the object is missing from', () => {
    const frames = drive();
    frames[1] = { ...frames[1], detections3D: frames[1].detections3D.filter((d) => d.id !== 'mover') };
    const track = trackOf(frames, 'mover');
    const path = pathOf(track, frames[3].egoPose as Pose, 3);
    expect(path.points).toHaveLength(3);
    expect(path.segments).toEqual([{ from: 1, to: 2, time: 'past' }]); // frames 2 → 3 only
  });

  it('has points but nothing to join for an object that is in one frame only', () => {
    const frames = drive().map((f, i) => (i === 2 ? f : { ...f, detections3D: [] }));
    const path = pathOf(trackOf(frames, 'mover'), frames[2].egoPose as Pose, 2);
    expect(path.points).toHaveLength(1);
    expect(path.segments).toEqual([]);
  });

  it('is empty for an empty track', () => {
    expect(pathOf({ objectId: 'x', points: [] }, pose(0, 0, 0), 0)).toEqual({ objectId: 'x', points: [], segments: [] });
  });
});

describe('nearestPoint', () => {
  it('is the box of the frame itself when the object is in it', () => {
    const track = trackOf(drive(), 'mover');
    expect(nearestPoint(track, 2)?.frameIndex).toBe(2);
  });

  it('is the closest frame the object is in, before or after', () => {
    const frames = drive().map((f, i) => (i === 1 || i === 2 ? f : { ...f, detections3D: [] }));
    const track = trackOf(frames, 'mover'); // in frames 1 and 2 only
    expect(nearestPoint(track, 0)?.frameIndex).toBe(1);
    expect(nearestPoint(track, 3)?.frameIndex).toBe(2);
  });

  it('takes the earlier frame on a tie, and is null for an empty track', () => {
    const frames = drive().map((f, i) => (i === 0 || i === 2 ? f : { ...f, detections3D: [] }));
    expect(nearestPoint(trackOf(frames, 'mover'), 1)?.frameIndex).toBe(0);
    expect(nearestPoint({ objectId: 'x', points: [] }, 1)).toBeNull();
  });
});

describe('globalToRender', () => {
  it('puts the car itself at the origin and what is ahead of it at −z (the render frame)', () => {
    const car = pose(10, 20, Math.PI / 2); // heading along the map's +y
    expect(distance(globalToRender([10, 20, 0], car), [0, 0, 0])).toBeLessThan(1e-12);
    const ahead = globalToRender([10, 25, 0], car); // 5 m further along +y
    expect(ahead[0]).toBeCloseTo(0, 9);
    expect(ahead[1]).toBeCloseTo(0, 9);
    expect(ahead[2]).toBeCloseTo(-5, 9);
  });
});
