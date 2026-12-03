import { describe, expect, it } from 'vitest';
import { footprintOf, makeBevProjector, type BevPoint } from './bev';
import { placeSizeLabel, sizeEdgeLabel, sizeEdgesOf } from './size-edges';
import { CAR, LEVEL_POSE } from './test-helpers';

const p = makeBevProjector(LEVEL_POSE);
const len = ([a, b]: readonly [BevPoint, BevPoint]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const close = (a: BevPoint, b: BevPoint) => {
  expect(a[0]).toBeCloseTo(b[0], 9);
  expect(a[1]).toBeCloseTo(b[1], 9);
};

describe('sizeEdgesOf (usage finding #26)', () => {
  // CAR: width 1.8, length 4.5.
  it.each([0, 0.6, Math.PI / 2, 2.4, -1.1])('the lit edges are as long as the size, whatever the heading (yaw %s)', (yaw) => {
    const f = footprintOf({ ...CAR, yaw }, p);
    const width = sizeEdgesOf(f, 'width');
    const length = sizeEdgesOf(f, 'length');
    for (const edge of width.edges) expect(len(edge)).toBeCloseTo(1.8, 9);
    for (const edge of length.edges) expect(len(edge)).toBeCloseTo(4.5, 9);
  });

  it('width = the front (sky) edge and the back edge; length = the two side edges', () => {
    const f = footprintOf({ ...CAR, yaw: 0 }, p);
    const width = sizeEdgesOf(f, 'width');
    close(width.edges[0][0], f.corners[0]);
    close(width.edges[0][1], f.corners[1]); // the front edge, drawn in sky
    const length = sizeEdgesOf(f, 'length');
    // each side edge runs from the front to the back
    const fronts = [f.corners[0], f.corners[1]].map((c) => c.join());
    for (const edge of length.edges) {
      expect(edge.map((c) => c.join()).filter((c) => fronts.includes(c))).toHaveLength(1);
    }
  });

  it('a box wider than it is long (a bicycle rack) still lights its left-right edges for Width', () => {
    const rack = { ...CAR, size: [4.74, 1.34, 1.2] as [number, number, number], yaw: 0.3 };
    const f = footprintOf(rack, p);
    for (const edge of sizeEdgesOf(f, 'width').edges) expect(len(edge)).toBeCloseTo(4.74, 9);
    for (const edge of sizeEdgesOf(f, 'length').edges) expect(len(edge)).toBeCloseTo(1.34, 9);
  });

  it('the Width name goes behind the box — away from the rotate knob, which is out of the front', () => {
    for (const yaw of [0, 1, 2.5, -2]) {
      const f = footprintOf({ ...CAR, yaw }, p);
      const w = sizeEdgesOf(f, 'width');
      close(w.places[0].at, f.sides.back);
      close(w.places[0].outward, [-f.forward[0], -f.forward[1]]);
      // then the front, then the sides: every edge is a place, each once
      close(w.places[1].at, f.sides.front);
      expect(w.places).toHaveLength(4);
    }
  });

  it('the Length name goes next to the side whose outside faces more to the right of the screen', () => {
    for (const yaw of [0, 0.7, Math.PI / 2, 2.6, -0.9]) {
      const f = footprintOf({ ...CAR, yaw }, p);
      const l = sizeEdgesOf(f, 'length');
      const [best, second] = l.places;
      expect(Math.hypot(...best.outward)).toBeCloseTo(1, 9);
      // the first side faces right at least as much as the second
      expect(best.outward[0]).toBeGreaterThanOrEqual(second.outward[0] - 1e-9);
      // both are the two SIDE edges, and each place is out of the box
      expect([best.at, second.at].map((p) => p.join()).sort()).toEqual([f.sides.left, f.sides.right].map((p) => p.join()).sort());
      for (const place of l.places) {
        const toSide: BevPoint = [place.at[0] - f.center[0], place.at[1] - f.center[1]];
        expect(toSide[0] * place.outward[0] + toSide[1] * place.outward[1]).toBeGreaterThan(0);
      }
    }
  });
});

describe('placeSizeLabel', () => {
  const view = { width: 400, height: 300 };
  const label = { width: 84, height: 20 };
  // a box in pixels: 100 × 60, centred at (200, 150)
  const box: [number, number][] = [[150, 120], [250, 120], [250, 180], [150, 180]];
  const below = { at: [200, 180] as [number, number], outward: [0, 1] as [number, number] };
  const above = { at: [200, 120] as [number, number], outward: [0, -1] as [number, number] };

  it('the first place, pushed beyond the edge by the gap and half its height', () => {
    expect(placeSizeLabel([below, above], label, view, [], box)).toEqual({ x: 200, y: 180 + 10 + 10 });
  });

  it('sideways it is pushed by half its WIDTH, so it never lies on the edge it names', () => {
    const right = { at: [250, 150] as [number, number], outward: [1, 0] as [number, number] };
    expect(placeSizeLabel([right], label, view, [], box)).toEqual({ x: 250 + 10 + 42, y: 150 });
  });

  it('a place whose name would cover something kept out (the legend) is skipped', () => {
    const legend = { left: 0, top: 190, right: 260, bottom: 300 };
    expect(placeSizeLabel([below, above], label, view, [legend], box)).toEqual({ x: 200, y: 120 - 20 });
  });

  it('kept inside the view; a place pushed back onto the box is skipped', () => {
    // a box that fills the bottom of the view: "below" is clamped back onto it
    const tall: [number, number][] = [[150, 120], [250, 120], [250, 296], [150, 296]];
    const low = { at: [200, 296] as [number, number], outward: [0, 1] as [number, number] };
    const p = placeSizeLabel([low, above], label, view, [], tall);
    expect(p).toEqual({ x: 200, y: 100 });
  });

  it('when nothing is clear: the first place, inside the view (never no name)', () => {
    const everything = { left: 0, top: 0, right: 400, bottom: 300 };
    const p = placeSizeLabel([below, above], label, view, [everything], box);
    expect(p).toEqual({ x: 200, y: 200 });
    expect(placeSizeLabel([], label, view, [], box)).toBeNull();
  });
});

describe('sizeEdgeLabel', () => {
  it('names the size with two decimals', () => {
    expect(sizeEdgeLabel('width', 4.7351)).toBe('Width 4.74 m');
    expect(sizeEdgeLabel('length', 12.086)).toBe('Length 12.09 m');
  });
});
