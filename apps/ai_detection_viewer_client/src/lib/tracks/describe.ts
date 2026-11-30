import { isModelBoxId } from '@/lib/detection3d/ids';
import { isPredictionId } from '@/lib/evaluation/parse';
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
export function describeNoPath(status: PathStatus): string | null {
  switch (status.kind) {
    case 'shown':
      return null;
    case 'no-selection':
      return 'select a box to see its path';
    case 'model-box':
      return 'model boxes have no path — they are not followed across frames';
    case 'one-frame':
      return 'this box is in one frame only — no path';
    case 'not-in-scene':
      return 'no path — the selected box is not in this scene';
    case 'hidden':
      return 'the selected box is hidden by the filters — no path';
  }
}

/** The switch in the timeline. */
export const PATH_SWITCH = {
  label: 'Path',
  title:
    'Path of the selected box through this scene: one dot per frame it is in, joined by straight lines. The dots are box positions; the lines are not measured. Bright = behind it, dim = ahead.',
  ariaOn: 'Hide the path of the selected box',
  ariaOff: 'Show the path of the selected box',
} as const;
