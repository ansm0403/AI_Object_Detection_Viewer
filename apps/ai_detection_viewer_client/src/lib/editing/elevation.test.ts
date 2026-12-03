import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boxInFrame } from '@/lib/nuscenes/box-views';
import { parseNuScenes, parseNuScenesPoints } from '@/lib/nuscenes';
import type { NuScenesPrepped } from '@/lib/nuscenes';
import { publicFile, readPublicJson, REFERENCE_SCENE } from '@/lib/nuscenes/test-helpers';
import type { Point3D } from '@/lib/types';
import { sameBoxValues, toGlobalGeometry, type BoxValues } from './box';
import {
  ELEVATION_RESERVED_PX,
  SLAB_MARGIN,
  dragElevation,
  elevationRectOf,
  elevationSilhouetteOf,
  fitElevation,
  nudgeInElevation,
  slabPoints,
} from './elevation';
import { MAX_BOX_SIZE, MAX_LIFT, MIN_BOX_SIZE, readBoxField, setBoxField } from './gestures';
import { makeBevProjector } from './bev';
import { countInside } from './points';
import { LEVEL_POSE, tiltedPose } from './test-helpers';
import { viewBoxOf } from './view';

// width 1.8, length 4.5, height 1.6; centre 0.8 m up → its bottom is on z = 0.
const LABEL: BoxValues = { translation: [10, 3, 0.8], size: [1.8, 4.5, 1.6], yaw: 0.4 };
const bottomOf = (v: BoxValues) => v.translation[2] - v.size[2] / 2;
const topOf = (v: BoxValues) => v.translation[2] + v.size[2] / 2;

describe('elevationRectOf', () => {
  it('side view: across is the LENGTH, up is the height; the label is centred on the origin', () => {
    expect(elevationRectOf(LABEL, 'side', LABEL)).toEqual({ left: -2.25, right: 2.25, top: -0.8, bottom: 0.8 });
  });

  it('front view: across is the WIDTH', () => {
    expect(elevationRectOf(LABEL, 'front', LABEL)).toEqual({ left: -0.9, right: 0.9, top: -0.8, bottom: 0.8 });
  });

  it('a lifted box moves UP in the view (smaller y), the origin stays with the label', () => {
    const lifted: BoxValues = { ...LABEL, translation: [10, 3, 1.3] };
    const rect = elevationRectOf(lifted, 'side', LABEL);
    expect(rect.top).toBeCloseTo(-1.3, 12);
    expect(rect.bottom).toBeCloseTo(0.3, 12);
  });

  it('moving or turning the box in the top view does not move it in these views', () => {
    const moved: BoxValues = { ...LABEL, translation: [14, -2, 0.8], yaw: 2.1 };
    expect(elevationRectOf(moved, 'side', LABEL)).toEqual(elevationRectOf(LABEL, 'side', LABEL));
  });
});

describe('elevationSilhouetteOf (the label, seen in the view of the edited box)', () => {
  it('is the box itself when nothing was moved or turned', () => {
    for (const kind of ['side', 'front'] as const) {
      const a = elevationSilhouetteOf(LABEL, LABEL, kind, LABEL);
      const b = elevationRectOf(LABEL, kind, LABEL);
      expect(a.left).toBeCloseTo(b.left, 12);
      expect(a.right).toBeCloseTo(b.right, 12);
      expect(a.top).toBeCloseTo(b.top, 12);
      expect(a.bottom).toBeCloseTo(b.bottom, 12);
    }
  });

  it('a box moved 1 m along its front shows its label 1 m BEHIND in the side view, unmoved in the front view', () => {
    const ax = Math.cos(LABEL.yaw);
    const ay = Math.sin(LABEL.yaw);
    const moved: BoxValues = { ...LABEL, translation: [10 + ax, 3 + ay, 0.8] };
    const side = elevationSilhouetteOf(LABEL, moved, 'side', LABEL);
    expect(side.left).toBeCloseTo(-3.25, 9);
    expect(side.right).toBeCloseTo(1.25, 9);
    const front = elevationSilhouetteOf(LABEL, moved, 'front', LABEL);
    expect(front.left).toBeCloseTo(-0.9, 9);
    expect(front.right).toBeCloseTo(0.9, 9);
  });

  it('a box turned a quarter shows its label end-on: the side view sees the label\'s width', () => {
    const turned: BoxValues = { ...LABEL, yaw: LABEL.yaw + Math.PI / 2 };
    const side = elevationSilhouetteOf(LABEL, turned, 'side', LABEL);
    expect(side.right - side.left).toBeCloseTo(1.8, 9);
    const front = elevationSilhouetteOf(LABEL, turned, 'front', LABEL);
    expect(front.right - front.left).toBeCloseTo(4.5, 9);
  });

  it('keeps the label\'s own height and place when the box was made taller', () => {
    const taller = dragElevation(LABEL, 'top', 0.4, LABEL);
    const label = elevationSilhouetteOf(LABEL, taller, 'side', LABEL);
    expect(label.top).toBeCloseTo(-0.8, 12);
    expect(label.bottom).toBeCloseTo(0.8, 12);
    expect(elevationRectOf(taller, 'side', LABEL).top).toBeCloseTo(-1.2, 12);
  });
});

describe('nudgeInElevation (usage finding #25)', () => {
  // Where the box was, seen in the view of where it is now: a box moved by +d
  // across its view sees its old self d to the LEFT (centre −d).
  const oldCentreIn = (moved: BoxValues, kind: 'side' | 'front') => {
    const r = elevationSilhouetteOf(LABEL, moved, kind, LABEL);
    return (r.left + r.right) / 2;
  };

  it.each(['side', 'front'] as const)('%s view: → moves the box to the RIGHT of that view, by the step', (kind) => {
    const moved = nudgeInElevation(LABEL, kind, [0.05, 0], LABEL);
    expect(oldCentreIn(moved, kind)).toBeCloseTo(-0.05, 12);
    // Nothing else changes: height, size, heading.
    expect(moved.translation[2]).toBe(LABEL.translation[2]);
    expect(moved.size).toEqual(LABEL.size);
    expect(moved.yaw).toBe(LABEL.yaw);
  });

  it('side view: → is the box\'s FRONT (along its heading), front view: → is the box\'s LEFT', () => {
    const [x, y] = LABEL.translation;
    const side = nudgeInElevation(LABEL, 'side', [1, 0], LABEL);
    expect(side.translation[0] - x).toBeCloseTo(Math.cos(LABEL.yaw), 12);
    expect(side.translation[1] - y).toBeCloseTo(Math.sin(LABEL.yaw), 12);
    const front = nudgeInElevation(LABEL, 'front', [1, 0], LABEL);
    expect(front.translation[0] - x).toBeCloseTo(-Math.sin(LABEL.yaw), 12);
    expect(front.translation[1] - y).toBeCloseTo(Math.cos(LABEL.yaw), 12);
  });

  it('a step across in the side view does not move the box in the front view, and the other way round', () => {
    const side = nudgeInElevation(LABEL, 'side', [0.5, 0], LABEL);
    expect(oldCentreIn(side, 'front')).toBeCloseTo(0, 12);
    const front = nudgeInElevation(LABEL, 'front', [0.5, 0], LABEL);
    expect(oldCentreIn(front, 'side')).toBeCloseTo(0, 12);
  });

  it.each(['side', 'front'] as const)('%s view: ↑ (y −) lifts the whole box, ↓ lowers it; x / y stay', (kind) => {
    const up = nudgeInElevation(LABEL, kind, [0, -0.05], LABEL);
    expect(up.translation[2]).toBeCloseTo(0.85, 12);
    expect(up.translation.slice(0, 2)).toEqual(LABEL.translation.slice(0, 2));
    expect(up.size).toEqual(LABEL.size);
    const down = nudgeInElevation(LABEL, kind, [0, 0.5], LABEL);
    expect(down.translation[2]).toBeCloseTo(0.3, 12);
    // Drawn where the view expects it: 0.05 m higher = 0.05 m smaller y.
    expect(elevationRectOf(up, kind, LABEL).top).toBeCloseTo(elevationRectOf(LABEL, kind, LABEL).top - 0.05, 12);
  });

  it('up / down stays inside the same ±20 m band as a drag', () => {
    const high = { ...LABEL, translation: [10, 3, LABEL.translation[2] + MAX_LIFT] as BoxValues['translation'] };
    const next = nudgeInElevation(high, 'side', [0, -0.5], LABEL);
    expect(bottomOf(next)).toBeCloseTo(bottomOf(LABEL) + MAX_LIFT, 12);
  });

  it('a step that is not a number leaves the box as it is', () => {
    expect(nudgeInElevation(LABEL, 'side', [Number.NaN, 0], LABEL)).toBe(LABEL);
    expect(nudgeInElevation(LABEL, 'front', [0, Number.POSITIVE_INFINITY], LABEL)).toBe(LABEL);
  });
});

describe('dragElevation', () => {
  it('top: the height follows, the bottom stays', () => {
    const next = dragElevation(LABEL, 'top', 0.25, LABEL);
    expect(next.size[2]).toBeCloseTo(1.85, 12);
    expect(bottomOf(next)).toBeCloseTo(0, 12);
    expect(topOf(next)).toBeCloseTo(1.85, 12);
  });

  it('bottom: the bottom follows, the TOP stays', () => {
    const next = dragElevation(LABEL, 'bottom', -0.3, LABEL);
    expect(next.size[2]).toBeCloseTo(1.9, 12);
    expect(bottomOf(next)).toBeCloseTo(-0.3, 12);
    expect(topOf(next)).toBeCloseTo(1.6, 12);
  });

  it('lift: the whole box moves, its size stays', () => {
    const next = dragElevation(LABEL, 'lift', 0.5, LABEL);
    expect(next.size).toEqual(LABEL.size);
    expect(next.translation[2]).toBeCloseTo(1.3, 12);
  });

  it('never changes x, y, width, length or yaw', () => {
    for (const handle of ['top', 'bottom', 'lift'] as const) {
      const next = dragElevation(LABEL, handle, 0.37, LABEL);
      expect(next.translation[0]).toBe(LABEL.translation[0]);
      expect(next.translation[1]).toBe(LABEL.translation[1]);
      expect(next.size[0]).toBe(LABEL.size[0]);
      expect(next.size[1]).toBe(LABEL.size[1]);
      expect(next.yaw).toBe(LABEL.yaw);
    }
  });

  it('dragging back to the start gives the start box (computed from the start, not accumulated)', () => {
    for (const handle of ['top', 'bottom', 'lift'] as const) {
      expect(sameBoxValues(dragElevation(LABEL, handle, 0, LABEL), LABEL)).toBe(true);
    }
  });

  it('top: stops at the smallest and at the largest box', () => {
    const flat = dragElevation(LABEL, 'top', -99, LABEL);
    expect(flat.size[2]).toBeCloseTo(MIN_BOX_SIZE, 12);
    expect(bottomOf(flat)).toBeCloseTo(0, 12);
    const tall = dragElevation(LABEL, 'top', 999, LABEL);
    expect(tall.size[2]).toBeCloseTo(MAX_BOX_SIZE, 12);
    expect(bottomOf(tall)).toBeCloseTo(0, 12);
  });

  it('bottom: cannot pass the top (the smallest box), and stops 20 m below the label\'s bottom', () => {
    const flat = dragElevation(LABEL, 'bottom', 99, LABEL);
    expect(flat.size[2]).toBeCloseTo(MIN_BOX_SIZE, 12);
    expect(topOf(flat)).toBeCloseTo(1.6, 12);
    const deep = dragElevation(LABEL, 'bottom', -999, LABEL);
    expect(bottomOf(deep)).toBeCloseTo(-MAX_LIFT, 12);
    expect(topOf(deep)).toBeCloseTo(1.6, 12);
  });

  it('lift: stops 20 m above and below the label\'s bottom — the limit of the "Up/down" field', () => {
    expect(bottomOf(dragElevation(LABEL, 'lift', 999, LABEL))).toBeCloseTo(MAX_LIFT, 12);
    expect(bottomOf(dragElevation(LABEL, 'lift', -999, LABEL))).toBeCloseTo(-MAX_LIFT, 12);
  });

  it('a drag that is not a number changes nothing', () => {
    expect(dragElevation(LABEL, 'top', Number.NaN, LABEL)).toBe(LABEL);
    expect(dragElevation(LABEL, 'lift', Number.POSITIVE_INFINITY, LABEL)).toBe(LABEL);
  });

  it('agrees with the number fields: top = "Height", lift = "Up/down"', () => {
    const context = { projector: makeBevProjector(LEVEL_POSE), label: LABEL };
    expect(sameBoxValues(dragElevation(LABEL, 'top', 0.4, LABEL), setBoxField(LABEL, 'height', 2.0, context))).toBe(true);
    expect(sameBoxValues(dragElevation(LABEL, 'lift', -0.15, LABEL), setBoxField(LABEL, 'lift', -0.15, context))).toBe(true);
    // the bottom handle changes both fields at once
    const lowered = dragElevation(LABEL, 'bottom', -0.2, LABEL);
    expect(readBoxField(lowered, 'height', context)).toBeCloseTo(1.8, 12);
    expect(readBoxField(lowered, 'lift', context)).toBeCloseTo(-0.2, 12);
  });
});

describe('fitElevation', () => {
  const size = { width: 311, height: 250 };

  it('centres the view on the box', () => {
    const rect = elevationRectOf(LABEL, 'side', LABEL);
    expect(fitElevation(rect, size).centre).toEqual([0, 0]);
    const lifted = elevationRectOf({ ...LABEL, translation: [10, 3, 2.8] }, 'side', LABEL);
    expect(fitElevation(lifted, size).centre[1]).toBeCloseTo(-2, 12);
  });

  it('the whole box is inside the view, clear of the room kept for the name tag and the size line', () => {
    for (const kind of ['side', 'front'] as const) {
      for (const box of [LABEL, { ...LABEL, size: [2.9, 12.1, 3.4] as [number, number, number] }, { ...LABEL, size: [0.45, 0.9, 1.7] as [number, number, number] }]) {
        const rect = elevationRectOf(box, kind, box);
        const view = fitElevation(rect, size);
        const shown = viewBoxOf(view, size);
        expect(rect.left).toBeGreaterThan(shown.x);
        expect(rect.right).toBeLessThan(shown.x + shown.width);
        expect((rect.bottom - rect.top) / view.metresPerPixel).toBeLessThanOrEqual(size.height - ELEVATION_RESERVED_PX);
      }
    }
  });

  it('a small box is drawn large: a pedestrian is not left as a dot', () => {
    const person: BoxValues = { ...LABEL, size: [0.45, 0.9, 1.7] };
    const view = fitElevation(elevationRectOf(person, 'front', person), size);
    expect(1.7 / view.metresPerPixel).toBeGreaterThan(100);
  });
});

describe('slabPoints', () => {
  // The box as a frame draws it, for a car that is NOT level: the case in which
  // the box's "up" is not the render frame's.
  const pose = tiltedPose();
  const box: BoxValues = { translation: [421, 1186, 0.9], size: [2, 5, 1.8], yaw: 1.1 };
  const rendered = boxInFrame(toGlobalGeometry(box), pose);

  /** A point given in the box's own axes (front, left, up from its centre), as a render-frame point. */
  const pointAt = (front: number, left: number, up: number): Point3D => {
    const ax = Math.cos(box.yaw);
    const ay = Math.sin(box.yaw);
    const moved = boxInFrame(
      toGlobalGeometry({
        translation: [
          box.translation[0] + front * ax - left * ay,
          box.translation[1] + front * ay + left * ax,
          box.translation[2] + up,
        ],
        size: [1, 1, 1],
        yaw: 0,
      }),
      pose,
    );
    return { x: moved.center[0], y: moved.center[1], z: moved.center[2] };
  };

  it('side view: across is the distance along the box\'s FRONT, up is up — also when the car is tilted', () => {
    const got = slabPoints([pointAt(1.5, 0.4, -0.6)], rendered, 'side');
    expect(got.coords[0]).toBeCloseTo(1.5, 9);
    expect(got.coords[1]).toBeCloseTo(-0.6, 9);
    expect(got.inside).toEqual([true]);
  });

  it('front view: across is the distance to the box\'s LEFT', () => {
    const got = slabPoints([pointAt(1.5, 0.4, -0.6)], rendered, 'front');
    expect(got.coords[0]).toBeCloseTo(0.4, 9);
    expect(got.coords[1]).toBeCloseTo(-0.6, 9);
  });

  it('draws a slab as thick as the box: a point beside the box is in the front view only', () => {
    // 2 m to the left of the centre: outside the 1 m half-width + margin
    const beside = pointAt(0, 2, 0);
    expect(slabPoints([beside], rendered, 'side').coords).toHaveLength(0);
    expect(slabPoints([beside], rendered, 'front').coords).toHaveLength(2);
    // 4 m ahead of the centre: outside the 2.5 m half-length + margin
    const ahead = pointAt(4, 0, 0);
    expect(slabPoints([ahead], rendered, 'front').coords).toHaveLength(0);
    expect(slabPoints([ahead], rendered, 'side').coords).toHaveLength(2);
  });

  it('keeps the points just outside the box\'s face (the margin) and marks them as outside', () => {
    const near = pointAt(0, 1 + SLAB_MARGIN - 0.01, 0);
    const got = slabPoints([near], rendered, 'side');
    expect(got.coords).toHaveLength(2);
    expect(got.inside).toEqual([false]);
    expect(got.insideCount).toBe(0);
  });

  it('shows what the box stands on: points below it are kept', () => {
    const ground = pointAt(0.5, 0, -1.2);
    const got = slabPoints([ground], rendered, 'side');
    expect(got.coords[1]).toBeCloseTo(-1.2, 9);
    expect(got.inside).toEqual([false]);
  });

  it('drops what is far away (the reach)', () => {
    expect(slabPoints([pointAt(40, 0, 0)], rendered, 'side').coords).toHaveLength(0);
    expect(slabPoints([pointAt(0, 0, 40)], rendered, 'side').coords).toHaveLength(0);
    expect(slabPoints([pointAt(5, 0, 0)], rendered, 'side', { reach: 1 }).coords).toHaveLength(0);
  });

  it('no points → nothing, not an error', () => {
    expect(slabPoints([], rendered, 'side')).toEqual({ coords: [], inside: [], insideCount: 0 });
  });
});

describe('slabPoints on the shipped data', () => {
  it('counts the same points inside every box of the reference scene as the top view does', () => {
    const raw = readPublicJson(`/sample-data/nuscenes/scenes/${REFERENCE_SCENE}/frames.json`) as NuScenesPrepped;
    const frames = parseNuScenes(raw);
    let boxes = 0;
    let disagreements = 0;
    let insideTotal = 0;
    for (const frame of frames) {
      const file = publicFile(`/sample-data/nuscenes/scenes/${REFERENCE_SCENE}/points/${frame.id}.json`);
      const points = parseNuScenesPoints(JSON.parse(readFileSync(file, 'utf-8')), frame.id);
      if (!points) throw new Error(`no points for ${frame.id}`);
      for (const detection of frame.detections3D) {
        const expected = countInside(points, detection.bbox3D);
        const side = slabPoints(points, detection.bbox3D, 'side');
        const front = slabPoints(points, detection.bbox3D, 'front');
        boxes += 1;
        insideTotal += expected;
        if (side.insideCount !== expected || front.insideCount !== expected) disagreements += 1;
        if (side.inside.filter(Boolean).length !== expected) disagreements += 1;
      }
    }
    expect(frames).toHaveLength(41);
    expect(boxes).toBeGreaterThan(2000);
    expect(insideTotal).toBeGreaterThan(0);
    expect(disagreements).toBe(0);
  }, 60_000);
});
