import { prepareFrame, type PreparedFrame } from './prepare';
import { angleDiff, yawOf } from './quat';
import type { ErrorName, ScoringFrame, ScoringLabel, ScoringRules } from './rules';
import type { ModelBox3D } from './types';

/**
 * (F10 step B) Pairing model boxes with labels — the devkit's `accumulate`
 * (`eval/detection/algo.py`), line for line, up to the point where it starts
 * computing curves.
 *
 * For ONE class and ONE distance threshold:
 *  1. take every model box of the class, of every frame, and sort them by
 *     score, highest first;
 *  2. each box in turn looks, IN ITS OWN FRAME, at the labels of the class
 *     that have no partner yet and takes the nearest one;
 *  3. it is a match only if that distance is BELOW the threshold. A box whose
 *     nearest free label is too far is a false alarm — it does not go on to
 *     look for a farther one.
 *
 * The result is the list of boxes in that order, each with what became of it.
 * Everything else is read off this list: precision / recall curves and AP
 * (all scores), and the found / missed / false-alarm counts at ONE minimum
 * score — the boxes above that score are simply the head of the list, and a
 * box further down can never have taken a label from one further up.
 */

/** The errors of one matched pair. NaN = cannot be said for this pair (no velocity, no attribute). */
export type PairErrors = Record<ErrorName, number>;

export type MatchRecord = {
  boxId: string;
  frameId: string;
  score: number;
  /** The label this box was matched with; `null` = none (a false alarm at this threshold). */
  labelId: string | null;
  /**
   * The nearest label of the class that was still free when this box's turn
   * came, and how far it was — for a match that IS the matched label. `null`
   * and Infinity when no label of the class was left in the frame.
   */
  nearestLabelId: string | null;
  nearestDistance: number;
  /** Measured for matched boxes only. */
  errors: PairErrors | null;
};

/** `1 − IoU` of two boxes as if they stood on the same spot with the same heading (size only). devkit `scale_iou`. */
function scaleError(label: ScoringLabel, box: ModelBox3D): number {
  const intersection =
    Math.min(label.size[0], box.size[0]) *
    Math.min(label.size[1], box.size[1]) *
    Math.min(label.size[2], box.size[2]);
  const labelVolume = label.size[0] * label.size[1] * label.size[2];
  const boxVolume = box.size[0] * box.size[1] * box.size[2];
  return 1 - intersection / (labelVolume + boxVolume - intersection);
}

function pairErrors(label: ScoringLabel, box: ModelBox3D, period: number): PairErrors {
  const velocity =
    label.velocity && box.velocity
      ? Math.hypot(box.velocity[0] - label.velocity[0], box.velocity[1] - label.velocity[1])
      : Number.NaN;
  return {
    // Always the centre distance over the ground, whatever `rules.distance` is.
    trans: Math.hypot(box.center[0] - label.center[0], box.center[1] - label.center[1]),
    scale: scaleError(label, box),
    orient: Math.abs(angleDiff(yawOf(label.rotation), yawOf(box.rotation), period)),
    vel: velocity,
    // A label without an attribute says nothing about the model's: NaN, ignored later.
    attr: label.attribute === null ? Number.NaN : label.attribute === box.attribute ? 0 : 1,
  };
}

/**
 * The boxes of one class in the devkit's order, matched at one threshold.
 *
 * Order: `sorted((score, index))[::-1]` — by score, highest first, and for
 * EQUAL scores the box that comes LATER in the input first (the input order is
 * frame by frame, box by box). That detail only matters for tied scores, and a
 * file with rounded scores has many.
 */
export function matchClass(
  frames: readonly PreparedFrame[],
  className: string,
  threshold: number,
  rules: ScoringRules,
): MatchRecord[] {
  const period = rules.headingPeriod[className] ?? 2 * Math.PI;
  const candidates: { box: ModelBox3D; frame: PreparedFrame }[] = [];
  for (const frame of frames) {
    for (const box of frame.boxes) if (box.class === className) candidates.push({ box, frame });
  }
  const order = candidates
    .map((_, index) => index)
    .sort((a, b) => candidates[b].box.score - candidates[a].box.score || b - a);

  const taken = new Set<string>();
  const records: MatchRecord[] = [];
  for (const index of order) {
    const { box, frame } = candidates[index];
    let nearest: ScoringLabel | null = null;
    let nearestDistance = Infinity;
    for (const label of frame.labels) {
      if (label.class !== className || taken.has(label.id)) continue;
      const distance = rules.distance(label, box);
      // `<`: of two labels at the same distance the earlier one wins.
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = label;
      }
    }
    const matched = nearest !== null && nearestDistance < threshold;
    if (matched && nearest) taken.add(nearest.id);
    records.push({
      boxId: box.id,
      frameId: frame.id,
      score: box.score,
      labelId: matched && nearest ? nearest.id : null,
      nearestLabelId: nearest ? nearest.id : null,
      nearestDistance,
      errors: matched && nearest ? pairErrors(nearest, box, period) : null,
    });
  }
  return records;
}

/** Everything matched: every class at every threshold of the rules. */
export type Matching = {
  rules: ScoringRules;
  frames: PreparedFrame[];
  /** threshold → class → the class's boxes in matching order. */
  byThreshold: Map<number, Map<string, MatchRecord[]>>;
  /** threshold → model box id → its record (for the frame on screen). */
  byBox: Map<number, Map<string, MatchRecord>>;
  /** threshold → label id → the record of the box that took it. */
  byLabel: Map<number, Map<string, MatchRecord>>;
};

/**
 * Prepare and match a whole result against the labels. Label ids must be
 * unique within a frame; they are made unique across frames here, since the
 * same object keeps its id from frame to frame.
 */
export function matchFrames(frames: readonly ScoringFrame[], rules: ScoringRules): Matching {
  const steps = matchFramesInSteps(frames, rules);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * The same matching, handed out in pieces: it yields after every class of
 * every threshold (40 pieces for nuScenes) and returns the `Matching` at the
 * end. A whole file takes about 0.15 s; done in one go on the page's own
 * thread that is a visible hitch (measured: the page stood still for 0.2 s).
 * The caller runs a few pieces, lets the page draw, and goes on.
 */
export function* matchFramesInSteps(
  frames: readonly ScoringFrame[],
  rules: ScoringRules,
): Generator<void, Matching, void> {
  const prepared = frames.map((frame) => prepareFrame(frame, rules));
  // "Taken" is per (frame, label) in the devkit. The same object appears in
  // many frames under one id, so the bookkeeping key names the frame too.
  const keyed = prepared.map((frame) => ({
    ...frame,
    labels: frame.labels.map((label) => ({ ...label, id: labelKey(frame.id, label.id) })),
  }));
  const byThreshold = new Map<number, Map<string, MatchRecord[]>>();
  const byBox = new Map<number, Map<string, MatchRecord>>();
  const byLabel = new Map<number, Map<string, MatchRecord>>();
  for (const threshold of rules.matchThresholds) {
    const perClass = new Map<string, MatchRecord[]>();
    const boxes = new Map<string, MatchRecord>();
    const labels = new Map<string, MatchRecord>();
    for (const className of rules.classes) {
      const records = matchClass(keyed, className, threshold, rules);
      perClass.set(className, records);
      for (const record of records) {
        boxes.set(record.boxId, record);
        if (record.labelId !== null) labels.set(record.labelId, record);
      }
      yield;
    }
    byThreshold.set(threshold, perClass);
    byBox.set(threshold, boxes);
    byLabel.set(threshold, labels);
  }
  return { rules, frames: prepared, byThreshold, byBox, byLabel };
}

/** The key a label has inside a `Matching` (its id is only unique within its frame). */
export function labelKey(frameId: string, labelId: string): string {
  return `${frameId}|${labelId}`;
}
