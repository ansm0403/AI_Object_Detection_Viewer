import { tr, type Lang } from '@/lib/i18n';

/**
 * Where the side view and the front view sit next to the top view (F11).
 *
 * The editor is one cell of the workspace; its width goes from 316 px (a
 * 1024 px window with the 3D view next to it) to more than 1100 px. Wide, the
 * two views stand in a COLUMN on the right and the top view keeps its whole
 * height. Narrow, a column would leave the top view a sliver, so they lie in a
 * STRIP below it, side by side.
 *
 * Every number here was measured on mock-ups drawn on the running app at
 * 1536×700, 1400×700, 1280×720, 1152×720 and 1024×768, in both of the
 * editor's views (F11 design doc, decision 1). Pure (Immutable Rule #3): the
 * component only measures its element and applies what this returns.
 */
export type EditArrangement =
  /** The two views in a column on the right, `viewsExtent` px wide. */
  | { kind: 'column'; viewsExtent: number }
  /** The two views in a strip below, `viewsExtent` px tall. */
  | { kind: 'strip'; viewsExtent: number };

/** Below this width of the editor the views go below the top view. */
export const COLUMN_MIN_EDITOR_WIDTH = 600;
/** The column: this share of the editor's width, within these limits (px). */
const COLUMN_SHARE = 0.28;
const COLUMN_MIN = 240;
const COLUMN_MAX = 320;
/** The strip: this share of the editor's height, within these limits (px). */
const STRIP_SHARE = 0.36;
const STRIP_MIN = 170;
const STRIP_MAX = 220;
/** The gap between the views, px (the workspace's own gap). */
export const EDIT_VIEWS_GAP = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * @param width  Width of the editor's cell, CSS px.
 * @param height Its height. On the stacked (narrow-window) layout the cell has
 *               no height of its own; pass what was measured — the strip is
 *               clamped either way.
 */
export function arrangeEditViews(width: number, height: number): EditArrangement {
  if (width >= COLUMN_MIN_EDITOR_WIDTH) {
    return { kind: 'column', viewsExtent: clamp(Math.round(width * COLUMN_SHARE), COLUMN_MIN, COLUMN_MAX) };
  }
  return { kind: 'strip', viewsExtent: clamp(Math.round(height * STRIP_SHARE), STRIP_MIN, STRIP_MAX) };
}

/**
 * A side / front view narrower than this (px) has no room for the note next to
 * its name tag, and writes its size line short. Measured: at 154 and 186 px
 * the tag "Side view" and "front of the box →" lay on top of each other.
 */
export const ELEVATION_NOTE_MIN_WIDTH = 200;

/** The view's size line: "length 5.79 × height 2.98 m", or "5.79 × 2.98 m" where that does not fit. */
export function elevationSizeLine(
  kind: 'side' | 'front',
  across: number,
  height: number,
  viewWidth: number,
): string {
  const a = across.toFixed(2);
  const h = height.toFixed(2);
  if (viewWidth < ELEVATION_NOTE_MIN_WIDTH) return `${a} × ${h} m`;
  return `${kind === 'side' ? 'length' : 'width'} ${a} × height ${h} m`;
}

/**
 * (usage finding #25) What the arrow keys do while the pointer is over a side /
 * front view, in the order of the keys: ← is the first word, → the second.
 * The front view faces the box, so its ← is the box's RIGHT side. Below
 * `ELEVATION_NOTE_MIN_WIDTH` only the keys are named.
 */
export function elevationKeysLine(
  kind: 'side' | 'front',
  viewWidth: number,
  lang: Lang = 'en',
): string {
  if (viewWidth < ELEVATION_NOTE_MIN_WIDTH) return '← → · ↑ ↓';
  return tr(
    lang,
    `← → ${kind === 'side' ? 'back / front' : 'right / left'} · ↑ ↓ up / down`,
    `← → ${kind === 'side' ? '뒤 / 앞' : '오른쪽 / 왼쪽'} · ↑ ↓ 위 / 아래`,
  );
}
