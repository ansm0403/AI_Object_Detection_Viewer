import { describe, expect, it } from 'vitest';
import { boxWireSegments, dashSegments, MODEL_BOX_DASH } from './box-wire';

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

/** The distinct points of a flat [x, y, z, …] list, as "x,y,z" strings. */
const points = (flat: number[]) => {
  const out = new Set<string>();
  for (let i = 0; i < flat.length; i += 3) {
    out.add([flat[i], flat[i + 1], flat[i + 2]].map((n) => (Math.abs(n) < 1e-9 ? 0 : n).toFixed(6)).join(','));
  }
  return out;
};

describe('boxWireSegments', () => {
  it('gives the 12 edges of an unrotated box: 72 numbers through its 8 corners', () => {
    const wire = boxWireSegments({ center: [10, 2, -5], size: [4, 2, 1] });
    expect(wire).toHaveLength(72);
    const corners = points(wire);
    expect(corners.size).toBe(8);
    expect(corners.has('8.000000,1.000000,-5.500000')).toBe(true);
    expect(corners.has('12.000000,3.000000,-4.500000')).toBe(true);
  });

  it('has four edges of each extent', () => {
    const wire = boxWireSegments({ center: [0, 0, 0], size: [4, 2, 1] });
    const lengths: number[] = [];
    for (let i = 0; i < wire.length; i += 6) {
      lengths.push(Math.hypot(wire[i + 3] - wire[i], wire[i + 4] - wire[i + 1], wire[i + 5] - wire[i + 2]));
    }
    const count = (value: number) => lengths.filter((n) => near(n, value)).length;
    expect(count(4)).toBe(4);
    expect(count(2)).toBe(4);
    expect(count(1)).toBe(4);
  });

  it('turns the box with its rotation (a quarter turn about y swaps the x and z extents)', () => {
    const quarter = Math.SQRT1_2;
    const wire = boxWireSegments({ center: [0, 0, 0], size: [4, 2, 1], rotation: [0, quarter, 0, quarter] });
    const xs = wire.filter((_, i) => i % 3 === 0).map(Math.abs);
    const zs = wire.filter((_, i) => i % 3 === 2).map(Math.abs);
    expect(Math.max(...xs)).toBeCloseTo(0.5, 9);
    expect(Math.max(...zs)).toBeCloseTo(2, 9);
  });
});

describe('dashSegments', () => {
  const edge = (length: number) => [0, 0, 0, length, 0, 0];

  it('starts and ends every segment with a dash, so both end points stay vertices', () => {
    for (const length of [0.2, 0.7, 1.7, 1.9, 4.6, 12.3]) {
      const dashes = dashSegments(edge(length));
      expect(dashes[0]).toBe(0);
      expect(dashes[dashes.length - 3]).toBe(length);
    }
  });

  it('gives even a very short edge two dashes (it still reads as dashed)', () => {
    const dashes = dashSegments(edge(0.2));
    expect(dashes).toHaveLength(12);
    // dash : gap stays 0.4 : 0.28 — two dashes and one gap fill the edge
    const dash = dashes[3] - dashes[0];
    const gap = dashes[6] - dashes[3];
    expect(dash / gap).toBeCloseTo(MODEL_BOX_DASH.dash / MODEL_BOX_DASH.gap, 9);
    expect(2 * dash + gap).toBeCloseTo(0.2, 9);
  });

  it('keeps the dashes of a long edge close to the nominal length, all equal, in order', () => {
    const dashes = dashSegments(edge(4.6));
    const count = dashes.length / 6;
    expect(count).toBe(7); // (4.6 + 0.28) / 0.68 = 7.18
    const lengths: number[] = [];
    for (let i = 0; i < dashes.length; i += 6) lengths.push(dashes[i + 3] - dashes[i]);
    for (const length of lengths) expect(length).toBeCloseTo(lengths[0], 9);
    expect(lengths[0]).toBeGreaterThan(0.36);
    expect(lengths[0]).toBeLessThan(0.44);
    for (let i = 6; i < dashes.length; i += 6) expect(dashes[i]).toBeGreaterThan(dashes[i - 3]);
  });

  it('stays on the segment in 3D', () => {
    const dashes = dashSegments([1, 2, 3, 4, 6, 3]); // length 5 along (0.6, 0.8, 0)
    for (let i = 0; i < dashes.length; i += 3) {
      const t = (dashes[i] - 1) / 3;
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1 + 1e-12);
      expect(dashes[i + 1]).toBeCloseTo(2 + 4 * t, 9);
      expect(dashes[i + 2]).toBe(3);
    }
  });

  it('drops a segment of zero length and ignores a trailing partial segment', () => {
    expect(dashSegments([1, 1, 1, 1, 1, 1])).toEqual([]);
    expect(dashSegments([0, 0, 0, 1, 0, 0, 5, 5])).toHaveLength(12);
    expect(dashSegments([])).toEqual([]);
  });

  it('keeps all eight corners of a dashed box', () => {
    const wire = boxWireSegments({ center: [3, 1, -20], size: [4.6, 1.9, 1.7], rotation: [0, 0.3826834, 0, 0.9238795] });
    const dashed = points(dashSegments(wire));
    for (const corner of points(wire)) expect(dashed.has(corner)).toBe(true);
  });
});
