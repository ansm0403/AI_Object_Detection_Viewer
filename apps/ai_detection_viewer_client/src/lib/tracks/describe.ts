import { isModelBoxId } from '@/lib/detection3d/ids';
import { isPredictionId } from '@/lib/evaluation/parse';
import { tr, type Lang } from '@/lib/i18n';
import type { Track } from './track';

/**
 * What the screen says about a path (F9). The wording lives here, as data, so
 * that it is tested and so that every view that draws a path says the same
 * thing (the convention of `lib/review/queue-text` and friends).
 */

/**
 * The two halves of the legend, kept apart on purpose (Immutable Rule #6):
 *  - a POINT is a box position that is in the data — or in the reviewer's edit
 *    of it, which is why it does not say "labelled";
 *  - the LINE between two points is drawn straight because nothing is known in
 *    between. It is not a measurement and not the way the object went.
 * "~0.5 s": the shipped keyframes are 0.40 – 0.60 s apart, median 0.50.
 */
export const PATH_LEGEND = {
  point: 'box position in each frame (~0.5 s apart)',
  line: 'straight line between frames — not measured',
} as const;

/** (F12) The legend in the language on screen. Both languages say that the line is not measured. */
export function pathLegend(lang: Lang): { point: string; line: string } {
  return {
    point: tr(lang, PATH_LEGEND.point, '프레임마다의 박스 위치 (약 0.5초 간격)'),
    line: tr(lang, PATH_LEGEND.line, '프레임 사이를 이은 직선 — 잰 것이 아닙니다'),
  };
}

/** Whether there is a path to draw for the selection, and if not, why. */
export type PathStatus =
  | { kind: 'shown'; frames: number }
  /** Nothing is selected. */
  | { kind: 'no-selection' }
  /** A model's box is selected — a 2D prediction (one photo) or a 3D model box (one frame): neither is followed across frames. */
  | { kind: 'model-box' }
  /** The object is in one frame only: there is nothing to join. */
  | { kind: 'one-frame' }
  /** The selected id has no box in this scene's frames. */
  | { kind: 'not-in-scene' }
  /** The selected box is filtered out of the 3D view (class / distance): a path without its box explains nothing. */
  | { kind: 'hidden' };

/**
 * @param hidden  The selected box is not drawn because of the filters (decided
 *                by the caller, with the same rule that hides the box).
 */
export function pathStatusOf(
  selectedObjectId: string | null,
  track: Track | null,
  hidden = false,
): PathStatus {
  if (selectedObjectId === null) return { kind: 'no-selection' };
  if (isPredictionId(selectedObjectId) || isModelBoxId(selectedObjectId)) return { kind: 'model-box' };
  const frames = track?.points.length ?? 0;
  if (frames === 0) return { kind: 'not-in-scene' };
  if (hidden) return { kind: 'hidden' };
  if (frames === 1) return { kind: 'one-frame' };
  return { kind: 'shown', frames };
}

/** The line shown instead of the legend when no path is drawn; `null` when one is. */
export function describeNoPath(status: PathStatus, lang: Lang = 'en'): string | null {
  switch (status.kind) {
    case 'shown':
      return null;
    case 'no-selection':
      return tr(lang, 'select a box to see its path', '박스를 고르면 지나간 길이 보입니다');
    case 'model-box':
      return tr(
        lang,
        'model boxes have no path — they are not followed across frames',
        '모델 박스는 프레임 사이를 이어서 추적하지 않아 길이 없습니다',
      );
    case 'one-frame':
      return tr(lang, 'this box is in one frame only — no path', '이 박스는 한 프레임에만 있어 길이 없습니다');
    case 'not-in-scene':
      return tr(lang, 'no path — the selected box is not in this scene', '고른 박스가 이 장면에 없어 길이 없습니다');
    case 'hidden':
      return tr(lang, 'the selected box is hidden by the filters — no path', '고른 박스가 필터에 가려져 길을 그리지 않습니다');
  }
}

/** The switch in the timeline. */
export const PATH_SWITCH = {
  label: 'Path',
  title:
    'Path of the selected box through this scene: one dot per frame it is in, joined by straight lines. The dots are box positions; the lines are not measured. Bright = behind it, dim = ahead.',
  ariaOn: 'Hide the path of the selected box',
  ariaOff: 'Show the path of the selected box',
  titleKo:
    '고른 박스가 이 장면에서 지나간 길입니다. 박스가 있는 프레임마다 점 하나를 찍고 직선으로 이었습니다. 점은 박스의 자리이고, 선은 잰 것이 아닙니다. 밝은 쪽이 지나온 길, 어두운 쪽이 앞으로 갈 길입니다.',
} as const;
