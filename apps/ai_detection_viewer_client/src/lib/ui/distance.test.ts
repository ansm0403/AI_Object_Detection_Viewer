import { describe, expect, it } from 'vitest';
import { formatListDistance } from './distance';

describe('formatListDistance', () => {
  it('prints one decimal', () => {
    expect(formatListDistance(22.21)).toBe('22.3 m');
    expect(formatListDistance(9)).toBe('9.0 m');
  });

  it('rounds UP, so a row never reads less than the box is away', () => {
    expect(formatListDistance(30.01)).toBe('30.1 m');
    expect(formatListDistance(30.04)).toBe('30.1 m');
    expect(formatListDistance(29.91)).toBe('30.0 m');
  });

  it('leaves a value that is already a tenth alone (no floating-point push)', () => {
    expect(formatListDistance(30)).toBe('30.0 m');
    expect(formatListDistance(22.5)).toBe('22.5 m');
    expect(formatListDistance(0.1 + 0.2)).toBe('0.3 m');
    expect(formatListDistance(14.97)).toBe('15.0 m');
  });

  it('agrees with a "distance <= max" filter at every whole metre', () => {
    for (const max of [5, 10, 15, 30, 45, 90]) {
      for (const offset of [-0.2, -0.05, -0.001, 0, 0.001, 0.04, 0.05, 0.2]) {
        const distance = max + offset;
        const printed = Number(formatListDistance(distance).replace(' m', ''));
        // What the row says is inside the filter exactly when the box is.
        expect(printed <= max).toBe(distance <= max);
      }
    }
  });

  it('does not throw on a value that is not a distance', () => {
    expect(formatListDistance(Number.NaN)).toBe('— m');
    expect(formatListDistance(-0.3)).toBe('0.0 m');
  });
});
