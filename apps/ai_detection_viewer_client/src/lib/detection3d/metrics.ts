import type { MatchRecord, Matching } from './match';
import type { ErrorName, ScoringRules } from './rules';

/**
 * (F10 step B) From the matched list to the numbers: AP per class and
 * threshold, mAP, the five errors, and the combined score.
 *
 * Ported from nuscenes-devkit (read 2026-11-30, `master`):
 *   eval/detection/algo.py       accumulate (the curve part), calc_ap, calc_tp
 *   eval/common/utils.py         cummean
 *   eval/detection/data_classes  DetectionMetricData.max_recall_ind / no_predictions,
 *                                DetectionMetrics.mean_dist_aps / mean_ap / tp_errors /
 *                                tp_scores / nd_score
 *   eval/detection/evaluate.py   which errors are NaN for which class
 * and from numpy what those lean on: `np.interp` (incl. repeated x values),
 * `np.nanmean`, `np.nancumsum`.
 *
 * The numbers describe ONE FILE against THESE LABELS by THESE RULES. Nothing
 * here knows — or says — how good a model is.
 */

/** Recall is sampled at 0, 0.01, … 1 (devkit `DetectionMetricData.nelem`). */
const STEPS = 101;

/**
 * `np.interp(xs, xp, fp, left, right)` for ascending `xp` that may REPEAT
 * values (recall stays the same while false alarms come in). numpy takes the
 * LAST index j with xp[j] <= x; exactly on xp[j], or on the last point, it
 * returns fp[j] without interpolating.
 */
export function interp(
  xs: readonly number[],
  xp: readonly number[],
  fp: readonly number[],
  left: number = fp[0],
  right: number = fp[fp.length - 1],
): number[] {
  const n = xp.length;
  return xs.map((x) => {
    if (x > xp[n - 1]) return right;
    if (x < xp[0]) return left;
    // binary search for the last j with xp[j] <= x
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (x >= xp[mid]) lo = mid + 1;
      else hi = mid;
    }
    const j = lo - 1;
    if (j === n - 1 || xp[j] === x) return fp[j];
    return fp[j] + ((fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j])) * (x - xp[j]);
  });
}

/**
 * The running mean that skips NaN (devkit `cummean`): entry i is the mean of
 * the non-NaN values up to i. All NaN → all 1 (the worst error); a NaN before
 * the first number → 0 there.
 */
export function cumulativeMean(values: readonly number[]): number[] {
  if (values.every((v) => Number.isNaN(v))) return values.map(() => 1);
  const out: number[] = [];
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (!Number.isNaN(v)) {
      sum += v;
      count += 1;
    }
    out.push(count === 0 ? 0 : sum / count);
  }
  return out;
}

/** The curves of one class at one threshold, sampled at the 101 recall steps. */
export type MetricData = {
  precision: number[];
  /** The model score at which each recall step is reached; 0 beyond the recall the file achieves. */
  confidence: number[];
  errors: Record<ErrorName, number[]>;
};

/**
 * The curve part of the devkit's `accumulate`. `null` stands for its
 * `no_predictions()`: the class has no label, or no box matched one — AP is
 * then 0 and every error 1.
 *
 * @param records     One class at one threshold, in matching order.
 * @param labelCount  The scored labels of the class ("npos").
 */
export function accumulate(
  records: readonly MatchRecord[],
  labelCount: number,
  rules: ScoringRules,
): MetricData | null {
  if (labelCount === 0) return null;
  const matched = records.filter((record) => record.errors !== null);
  if (matched.length === 0) return null;

  const precision: number[] = [];
  const recall: number[] = [];
  const confidence: number[] = [];
  let truePositives = 0;
  let falsePositives = 0;
  for (const record of records) {
    if (record.labelId !== null) truePositives += 1;
    else falsePositives += 1;
    precision.push(truePositives / (falsePositives + truePositives));
    recall.push(truePositives / labelCount);
    confidence.push(record.score);
  }
  const grid = Array.from({ length: STEPS }, (_, i) => i / (STEPS - 1));
  const precisionAt = interp(grid, recall, precision, precision[0], 0);
  const confidenceAt = interp(grid, recall, confidence, confidence[0], 0);

  // Each error: its running mean over the matches (best score first), read off
  // at the score of every recall step. np.interp needs ascending x, hence the
  // three reversals.
  const matchScores = matched.map((record) => record.score).reverse();
  const stepScores = [...confidenceAt].reverse();
  const errors = {} as Record<ErrorName, number[]>;
  for (const name of rules.errors) {
    const running = cumulativeMean(matched.map((record) => (record.errors as Record<ErrorName, number>)[name]));
    errors[name] = interp(stepScores, matchScores, [...running].reverse()).reverse();
  }
  return { precision: precisionAt, confidence: confidenceAt, errors };
}

/** The first recall step that counts: just above `minRecall` (devkit: `round(100 * min_recall) + 1`). */
const firstStep = (rules: ScoringRules) => Math.round(100 * rules.minRecall) + 1;

/**
 * AP (devkit `calc_ap`): the mean of (precision − minPrecision, not below 0)
 * over the recall steps above `minRecall`, scaled so a perfect curve gives 1.
 */
export function averagePrecision(data: MetricData | null, rules: ScoringRules): number {
  if (!data) return 0;
  const kept = data.precision.slice(firstStep(rules)).map((p) => Math.max(0, p - rules.minPrecision));
  return kept.reduce((sum, p) => sum + p, 0) / kept.length / (1 - rules.minPrecision);
}

/**
 * One error of one class (devkit `calc_tp`): its mean over the recall steps
 * from just above `minRecall` to the highest recall the file reaches. 1 when
 * the file does not get past `minRecall` at all.
 */
export function meanError(data: MetricData | null, name: ErrorName, rules: ScoringRules): number {
  if (!data) return 1;
  const first = firstStep(rules);
  let last = 0; // devkit `max_recall_ind`: the last step with a confidence that is not 0
  data.confidence.forEach((c, i) => {
    if (c !== 0) last = i;
  });
  if (last < first) return 1;
  const kept = data.errors[name].slice(first, last + 1);
  return kept.reduce((sum, e) => sum + e, 0) / kept.length;
}

export type ClassScore = {
  class: string;
  /** Scored labels of the class in the frames looked at. */
  labels: number;
  /** Scored model boxes of the class (every score). */
  boxes: number;
  /** AP at each of `rules.matchThresholds`, in that order. */
  ap: number[];
  /** Their mean. */
  meanAp: number;
  /** Each error at `rules.errorThreshold`; NaN = not reported for this class. */
  errors: Record<ErrorName, number>;
};

export type Scores = {
  classes: ClassScore[];
  /**
   * mAP by the benchmark's rule: the mean over ALL classes of the rule table.
   * A class with no label in the frames counts as 0.
   */
  meanAp: number;
  /** The mean over the classes that HAVE a label — a secondary number; `null` when none has. */
  meanApLabelled: number | null;
  labelledClasses: number;
  /** Each error, averaged over the classes that report it. */
  errors: Record<ErrorName, number>;
  /** `1 − error`, not below 0 — what goes into the combined score. */
  errorScores: Record<ErrorName, number>;
  /** The combined score (nuScenes: NDS): (weight · mAP + Σ error scores) / (weight + number of errors). */
  combined: number;
};

const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const nanMean = (values: readonly number[]) => mean(values.filter((v) => !Number.isNaN(v)));

/**
 * Score a matching — all of it, or only the frames in `frameIds` (one scene).
 *
 * A box only ever competes for labels of its own frame, so a subset needs no
 * new matching: the subset's boxes are the same list with the other frames'
 * boxes taken out, in the same order.
 */
export function scoreMatching(matching: Matching, frameIds?: ReadonlySet<string>): Scores {
  const { rules } = matching;
  const inScope = (frameId: string) => !frameIds || frameIds.has(frameId);
  const labels = new Map<string, number>();
  const boxes = new Map<string, number>();
  for (const frame of matching.frames) {
    if (!inScope(frame.id)) continue;
    for (const label of frame.labels) {
      if (label.class !== null) labels.set(label.class, (labels.get(label.class) ?? 0) + 1);
    }
    for (const box of frame.boxes) boxes.set(box.class, (boxes.get(box.class) ?? 0) + 1);
  }

  const classes: ClassScore[] = rules.classes.map((className) => {
    const labelCount = labels.get(className) ?? 0;
    const recordsAt = (threshold: number) => {
      const all = matching.byThreshold.get(threshold)?.get(className) ?? [];
      return frameIds ? all.filter((record) => frameIds.has(record.frameId)) : all;
    };
    const ap = rules.matchThresholds.map((threshold) =>
      averagePrecision(accumulate(recordsAt(threshold), labelCount, rules), rules),
    );
    const data = accumulate(recordsAt(rules.errorThreshold), labelCount, rules);
    const notScored = rules.errorsNotScored[className] ?? [];
    const errors = {} as Record<ErrorName, number>;
    for (const name of rules.errors) {
      errors[name] = notScored.includes(name) ? Number.NaN : meanError(data, name, rules);
    }
    return { class: className, labels: labelCount, boxes: boxes.get(className) ?? 0, ap, meanAp: mean(ap), errors };
  });

  const meanAp = mean(classes.map((c) => c.meanAp));
  const labelled = classes.filter((c) => c.labels > 0);
  const errors = {} as Record<ErrorName, number>;
  const errorScores = {} as Record<ErrorName, number>;
  for (const name of rules.errors) {
    errors[name] = nanMean(classes.map((c) => c.errors[name]));
    errorScores[name] = Math.max(0, 1 - errors[name]);
  }
  const combined =
    (rules.meanApWeight * meanAp + rules.errors.reduce((sum, name) => sum + errorScores[name], 0)) /
    (rules.meanApWeight + rules.errors.length);

  return {
    classes,
    meanAp,
    meanApLabelled: labelled.length > 0 ? mean(labelled.map((c) => c.meanAp)) : null,
    labelledClasses: labelled.length,
    errors,
    errorScores,
    combined,
  };
}
