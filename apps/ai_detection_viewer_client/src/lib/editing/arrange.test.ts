import { describe, expect, it } from 'vitest';
import {
  COLUMN_MIN_EDITOR_WIDTH,
  ELEVATION_NOTE_MIN_WIDTH,
  arrangeEditViews,
  elevationKeysLine,
  elevationSizeLine,
} from './arrange';

describe('elevationKeysLine (usage finding #25)', () => {
  it('names what ← and → do in the order of the keys', () => {
    expect(elevationKeysLine('side', 311)).toBe('← → back / front · ↑ ↓ up / down');
    // The front view faces the box: ← is the box's right side.
    expect(elevationKeysLine('front', 311)).toBe('← → right / left · ↑ ↓ up / down');
  });

  it('only the keys below the width that holds the words', () => {
    expect(elevationKeysLine('side', ELEVATION_NOTE_MIN_WIDTH - 1)).toBe('← → · ↑ ↓');
    expect(elevationKeysLine('front', ELEVATION_NOTE_MIN_WIDTH)).toBe('← → right / left · ↑ ↓ up / down');
  });
});

describe('arrangeEditViews', () => {
  // The editor's cell as measured on the running app (F11 design doc §2.1).
  it.each([
    ['1536×700 focus', 1112, 508, 311],
    ['1400×700 focus', 976, 508, 273],
    ['1280×720 focus', 896, 528, 251],
    ['1152×720 focus', 768, 528, 240],
    ['1024×768 focus', 640, 576, 240],
  ])('%s: a column on the right', (_name, width, height, extent) => {
    expect(arrangeEditViews(width, height)).toEqual({ kind: 'column', viewsExtent: extent });
  });

  it.each([
    ['1536×700 split', 552, 508, 183],
    ['1400×700 split', 484, 508, 183],
    ['1280×720 split', 444, 528, 190],
    ['1152×720 split', 380, 528, 190],
    ['1024×768 split', 316, 576, 207],
  ])('%s: a strip below', (_name, width, height, extent) => {
    expect(arrangeEditViews(width, height)).toEqual({ kind: 'strip', viewsExtent: extent });
  });

  it('the column is never wider than 320 px nor narrower than 240 px', () => {
    expect(arrangeEditViews(2400, 1200)).toEqual({ kind: 'column', viewsExtent: 320 });
    expect(arrangeEditViews(COLUMN_MIN_EDITOR_WIDTH, 500)).toEqual({ kind: 'column', viewsExtent: 240 });
  });

  it('the strip is never taller than 220 px nor lower than 170 px — also when the height is not known', () => {
    expect(arrangeEditViews(COLUMN_MIN_EDITOR_WIDTH - 1, 2000)).toEqual({ kind: 'strip', viewsExtent: 220 });
    expect(arrangeEditViews(390, 0)).toEqual({ kind: 'strip', viewsExtent: 170 });
  });

  it('in a column the top view keeps more than half of the editor', () => {
    for (let width = COLUMN_MIN_EDITOR_WIDTH; width <= 2000; width += 20) {
      const { viewsExtent } = arrangeEditViews(width, 500);
      expect(width - viewsExtent).toBeGreaterThan(width / 2);
    }
  });
});

describe('elevationSizeLine', () => {
  it('names what is across: the length in the side view, the width in the front view', () => {
    expect(elevationSizeLine('side', 5.791, 2.981, 311)).toBe('length 5.79 × height 2.98 m');
    expect(elevationSizeLine('front', 2.291, 2.981, 311)).toBe('width 2.29 × height 2.98 m');
  });

  it('is written short in a view that is too narrow for the names', () => {
    expect(elevationSizeLine('side', 12.086, 3.419, ELEVATION_NOTE_MIN_WIDTH - 1)).toBe('12.09 × 3.42 m');
    expect(elevationSizeLine('side', 12.086, 3.419, ELEVATION_NOTE_MIN_WIDTH)).toBe('length 12.09 × height 3.42 m');
  });
});
