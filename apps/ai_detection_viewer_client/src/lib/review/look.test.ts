import { describe, expect, it } from 'vitest';
import { MIN_LOOK_MS, lookedLongEnough } from './look';

describe('lookedLongEnough', () => {
  it('holds a verdict back while the box has only just appeared', () => {
    expect(lookedLongEnough(1000, 1000)).toBe(false);
    expect(lookedLongEnough(1000, 1083)).toBe(false); // a typed-ahead second key
    expect(lookedLongEnough(1000, 1000 + MIN_LOOK_MS - 1)).toBe(false);
  });

  it('accepts a verdict from the minimum on', () => {
    expect(lookedLongEnough(1000, 1000 + MIN_LOOK_MS)).toBe(true);
    expect(lookedLongEnough(1000, 5000)).toBe(true);
  });

  it('uses 400 ms unless told otherwise — the value the sample check has used since F7.5', () => {
    expect(MIN_LOOK_MS).toBe(400);
    expect(lookedLongEnough(0, 100, 100)).toBe(true);
    expect(lookedLongEnough(0, 99, 100)).toBe(false);
  });

  it('thirty presses 83 ms apart: only those that follow a 400 ms look get through', () => {
    // Every accepted verdict shows the next box at that same moment.
    let shownAt = -MIN_LOOK_MS; // the first box has been on screen for a while
    let accepted = 0;
    for (let press = 0; press < 30; press += 1) {
      const now = press * 83;
      if (lookedLongEnough(shownAt, now)) {
        accepted += 1;
        shownAt = now;
      }
    }
    expect(accepted).toBe(6); // at 0, 415, 830, 1245, 1660, 2075 ms — not 30
  });
});
