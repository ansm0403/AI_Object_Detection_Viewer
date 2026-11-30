import { describe, expect, it } from 'vitest';
import type { ModelBox3D } from '@/lib/detection3d';
import type { Frame } from '@/lib/types';
import { parseNuScenes } from '../parser';
import { frameWithModelBox } from './photo';
import { placeModelBoxes } from './place';

// A car pose that is neither at the origin nor axis-aligned: 30° of yaw.
const EGO = {
  translation: [600, 1640, 0] as [number, number, number],
  rotation: [Math.cos(Math.PI / 12), 0, 0, Math.sin(Math.PI / 12)] as [number, number, number, number],
};

const annotation = {
  instanceToken: 'a'.repeat(32),
  category: 'vehicle.car',
  translation: [612.5, 1651.25, 0.9] as [number, number, number],
  size: [1.9, 4.6, 1.7] as [number, number, number],
  rotation: [0.9238795, 0, 0, 0.3826834] as [number, number, number, number],
};

const preppedFrame = {
  token: 'frame-1',
  timestamp: 1,
  image: { path: '/x.jpg', width: 1600, height: 900 },
  egoPose: EGO,
  calibratedSensor: {
    translation: [1.7, 0, 1.5],
    rotation: [0.5, -0.5, 0.5, -0.5],
    cameraIntrinsic: [
      [1266, 0, 816],
      [0, 1266, 491],
      [0, 0, 1],
    ],
  },
  annotations: [annotation],
};

const frame = (): Frame => parseNuScenes({ version: '1.4', frames: [preppedFrame] })[0];

const modelBox = (over: Partial<ModelBox3D> = {}): ModelBox3D => ({
  id: 'det3d:frame-1:0',
  frameId: 'frame-1',
  class: 'car',
  score: 0.8,
  center: annotation.translation,
  size: annotation.size,
  rotation: annotation.rotation,
  velocity: null,
  attribute: null,
  ...over,
});

describe('placeModelBoxes', () => {
  it('puts a model box that equals a label exactly where the parser put that label', () => {
    const f = frame();
    const [placed] = placeModelBoxes([modelBox()], f);
    const label = f.detections3D[0].bbox3D;
    expect(placed.bbox3D.center).toEqual(label.center);
    expect(placed.bbox3D.size).toEqual(label.size);
    expect(placed.bbox3D.rotation).toEqual(label.rotation);
  });

  it('moves the drawn box by as much as the model box is off, in the frame of the car', () => {
    const f = frame();
    const [onLabel] = placeModelBoxes([modelBox()], f);
    // 2 m further along the car's heading (30° in the global frame)
    const ahead: [number, number, number] = [
      annotation.translation[0] + 2 * Math.cos(Math.PI / 6),
      annotation.translation[1] + 2 * Math.sin(Math.PI / 6),
      annotation.translation[2],
    ];
    const [moved] = placeModelBoxes([modelBox({ center: ahead })], f);
    // render frame: forward is −z
    expect(moved.bbox3D.center[0]).toBeCloseTo(onLabel.bbox3D.center[0], 9);
    expect(moved.bbox3D.center[1]).toBeCloseTo(onLabel.bbox3D.center[1], 9);
    expect(moved.bbox3D.center[2]).toBeCloseTo(onLabel.bbox3D.center[2] - 2, 9);
  });

  it('turns [w, l, h] into the extents a box geometry takes: length first', () => {
    const [placed] = placeModelBoxes([modelBox({ size: [2, 5, 1.5] })], frame());
    expect(placed.bbox3D.size).toEqual([5, 2, 1.5]);
  });

  it('keeps the box itself next to its placement, in the order given', () => {
    const boxes = [modelBox({ id: 'det3d:frame-1:0' }), modelBox({ id: 'det3d:frame-1:1', score: 0.1 })];
    const placed = placeModelBoxes(boxes, frame());
    expect(placed.map((p) => p.box)).toEqual(boxes);
  });

  it('places nothing in a frame that has no pose (it does not guess one)', () => {
    const { egoPose: _dropped, ...withoutPose } = frame();
    expect(placeModelBoxes([modelBox()], withoutPose as Frame)).toEqual([]);
    expect(placeModelBoxes([], frame())).toEqual([]);
  });
});

describe('frameWithModelBox', () => {
  it('adds the box to the photo under its own id, where the label it equals is', () => {
    const f = frame();
    const withBox = frameWithModelBox(f, modelBox());
    const label2D = f.detections2D[0];
    const added = withBox.detections2D.find((d) => d.id === 'det3d:frame-1:0');
    expect(added?.bbox.x).toBeCloseTo(label2D.bbox.x, 9);
    expect(added?.bbox.width).toBeCloseTo(label2D.bbox.width, 9);
    expect(added?.corners).toHaveLength(8);
    expect(added?.confidence).toBe(0.8);
    // the top-level fields stay the default camera's view
    expect(withBox.detections2D).toBe(withBox.cameras?.[0].detections2D);
  });

  it('does not touch the frame it was given, nor the labels in it', () => {
    const f = frame();
    const before = f.detections2D.length;
    const withBox = frameWithModelBox(f, modelBox());
    expect(f.detections2D).toHaveLength(before);
    expect(withBox.detections2D).toHaveLength(before + 1);
    expect(withBox.detections3D).toBe(f.detections3D);
  });

  it('adds nothing to a photo that does not see the box (behind the camera)', () => {
    const behind: [number, number, number] = [
      EGO.translation[0] - 20 * Math.cos(Math.PI / 6),
      EGO.translation[1] - 20 * Math.sin(Math.PI / 6),
      1,
    ];
    const f = frame();
    expect(frameWithModelBox(f, modelBox({ center: behind })).detections2D).toHaveLength(f.detections2D.length);
  });
});
