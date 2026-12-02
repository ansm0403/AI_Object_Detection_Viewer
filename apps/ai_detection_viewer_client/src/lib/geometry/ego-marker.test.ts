import { describe, expect, it } from 'vitest';
import { EGO_MARKER_HEIGHT, EGO_MARKER_LEGEND, egoMarkerOutline } from './ego-marker';
import { egoToThree, threeToEgo } from './transforms';

describe('egoMarkerOutline', () => {
  const outline = egoMarkerOutline();

  it('is a loop of four points lying flat, just above the ground', () => {
    expect(outline).toHaveLength(4);
    for (const point of outline) expect(point[1]).toBe(EGO_MARKER_HEIGHT);
    expect(EGO_MARKER_HEIGHT).toBeGreaterThan(0);
    expect(EGO_MARKER_HEIGHT).toBeLessThan(0.1);
  });

  it('points FORWARD: the tip is the point furthest along the car\'s forward axis', () => {
    // forward in the ego frame is +x; in the render frame that is −z
    expect(egoToThree([1, 0, 0])).toEqual([-0, 0, -1]);
    const forward = outline.map((point) => threeToEgo(point)[0]);
    expect(forward[0]).toBe(Math.max(...forward));
    expect(forward.filter((x) => x === forward[0])).toHaveLength(1);
    // the tip is on the car's centre line
    expect(outline[0][0]).toBe(0);
  });

  it('is symmetric about the centre line, with a notch between the two tail points', () => {
    const [tip, right, notch, left] = outline;
    expect(right[0]).toBe(-left[0]);
    expect(right[2]).toBe(left[2]);
    expect(notch[0]).toBe(0);
    // the notch is behind the tip and ahead of the tail points
    expect(notch[2]).toBeGreaterThan(tip[2]);
    expect(notch[2]).toBeLessThan(right[2]);
  });

  it('surrounds the car\'s place (the origin) — the origin is ahead of the notch and behind the tip', () => {
    const [tip, , notch] = outline;
    expect(tip[2]).toBeLessThan(0);
    expect(notch[2]).toBeGreaterThan(0);
  });

  it('is a marker of a few metres, not a measured outline: under 5 m long and 3 m wide', () => {
    const zs = outline.map((p) => p[2]);
    const xs = outline.map((p) => p[0]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(5);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(3);
  });

  it('gives a new array each time (callers may not share it)', () => {
    expect(egoMarkerOutline()).not.toBe(outline);
    expect(egoMarkerOutline()).toEqual(outline);
  });
});

describe('EGO_MARKER_LEGEND', () => {
  it('says what the arrow is and that it is not the car\'s size (Rule #6)', () => {
    expect(EGO_MARKER_LEGEND).toBe('ego vehicle · a marker, not its size');
  });
});
