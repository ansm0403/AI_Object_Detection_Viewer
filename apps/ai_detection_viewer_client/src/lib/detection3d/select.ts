import type { ModelBox3D } from './types';

/**
 * (F10) This tool's resting value of the minimum score for 3D results.
 *
 * A result file usually holds every guess of the model down to a very low
 * score (the public Megvii file: 82 boxes per frame from 0.10 up, 28 of them
 * at 0.30 or more). Drawn all at once they bury the scene, so the view starts
 * at 0.30 and the slider goes down to the lowest score in the file.
 * A VIEW default — the file is never filtered when it is read.
 */
export const DEFAULT_MIN_SCORE_3D = 0.3;

export type ModelBoxFilter = {
  /** Boxes scoring below this are left out. */
  minScore: number;
  /** Class names to keep; an EMPTY set keeps every class (the store's convention). */
  classes: ReadonlySet<string>;
};

/**
 * The model boxes a view shows, in the order they are listed: highest score
 * first, and for equal scores the file's own order (so the list never
 * reshuffles between renders).
 *
 * Filtering happens here, at the selector level (Error Defaults): the result
 * in memory always holds every box of the file.
 */
export function selectModelBoxes(
  boxes: readonly ModelBox3D[] | undefined,
  filter: ModelBoxFilter,
): ModelBox3D[] {
  if (!boxes) return [];
  const everyClass = filter.classes.size === 0;
  return boxes
    .map((box, order) => ({ box, order }))
    .filter(
      ({ box }) => box.score >= filter.minScore && (everyClass || filter.classes.has(box.class)),
    )
    .sort((a, b) => b.box.score - a.box.score || a.order - b.order)
    .map(({ box }) => box);
}

/** How many boxes `selectModelBoxes` would keep — without building the list (one number per frame of a scene). */
export function countModelBoxes(
  boxes: readonly ModelBox3D[] | undefined,
  filter: ModelBoxFilter,
): number {
  if (!boxes) return 0;
  const everyClass = filter.classes.size === 0;
  let count = 0;
  for (const box of boxes) {
    if (box.score >= filter.minScore && (everyClass || filter.classes.has(box.class))) count += 1;
  }
  return count;
}

/**
 * The two ends of the score slider for a file.
 *
 * Scores are normally 0 … 1, and the slider is 0 … 1 with its low end raised
 * to the lowest score in the file (rounded DOWN to the slider's step): below
 * it nothing more can come in.
 *
 * A file whose scores go OUTSIDE 0 … 1 (the format says they should not, the
 * benchmark's tool does not check) widens the slider to the file's own range,
 * so that every box of the file can be reached with it — a box below 0 would
 * otherwise be in AP and never in the counts (step C, the user's decision).
 *
 * No box at all (`null`) → 0 … 1.
 */
export function scoreSliderRange(
  lowestScore: number | null,
  highestScore: number | null,
  step = 0.01,
): { min: number; max: number } {
  const usable = (value: number | null): value is number => value !== null && Number.isFinite(value);
  const snap = (value: number) => Number(value.toFixed(4));
  const max = usable(highestScore) && highestScore > 1 ? snap(Math.ceil(highestScore / step - 1e-9) * step) : 1;
  if (!usable(lowestScore)) return { min: 0, max };
  const floored = snap(Math.floor(lowestScore / step + 1e-9) * step);
  // Never above the top end: a file whose every score is the same still gets a slider.
  return { min: Math.min(floored, max), max };
}
