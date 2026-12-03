import type { Vec3 } from './transforms';

/**
 * (usage finding #5) The mark of our own car in the 3D view.
 *
 * In the render frame the car is the origin — every box of a nuScenes frame is
 * stored relative to it — and forward is −z (`egoToThree`: ego x → three −z).
 * Until this mark the car's place was the empty patch in the LiDAR points and
 * its heading could not be seen at all.
 *
 * It is a MARKER: a flat arrow on the ground, the same shape as the grey arrow
 * of the top-view editor. Its size is chosen to be visible, it is not the
 * car's outline (Immutable Rule #6 — the legend next to it says so).
 */

/** Just above the ground plane of the ego frame (y = 0), so it is not lost in it. */
export const EGO_MARKER_HEIGHT = 0.02;

/** Tip to notch and half-width of the arrow, metres. */
const TIP = 2.6;
const TAIL = 1.4;
const NOTCH = 0.7;
const HALF_WIDTH = 1.1;

/**
 * The arrow's outline as a closed loop of four points in the render frame
 * (x right, y up, z backwards): tip (forward), right tail, notch, left tail.
 * Drawn as one line loop — one draw call.
 */
export function egoMarkerOutline(): Vec3[] {
  return [
    [0, EGO_MARKER_HEIGHT, -TIP],
    [HALF_WIDTH, EGO_MARKER_HEIGHT, TAIL],
    [0, EGO_MARKER_HEIGHT, NOTCH],
    [-HALF_WIDTH, EGO_MARKER_HEIGHT, TAIL],
  ];
}

/** What the 3D view writes next to the mark's sample in its corner. */
export const EGO_MARKER_LEGEND = 'ego vehicle · a marker, not its size';

/** (F12) The same in Korean. It keeps both halves: what it is, and that its size means nothing (Rule #6). */
export const EGO_MARKER_LEGEND_KO = '우리 차의 위치 표시 · 실제 크기가 아닙니다';
