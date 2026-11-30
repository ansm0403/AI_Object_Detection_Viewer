import { pointInBox } from './quat';
import type { ScoringFrame, ScoringLabel, ScoringRules } from './rules';
import type { ModelBox3D } from './types';

/**
 * (F10 step B) Which boxes of a frame take part in the scoring.
 *
 * A benchmark does not score everything: a label 70 m away, a label no sensor
 * saw, a bike in a bike rack. Those are taken out BEFORE anything is matched —
 * on both sides where the rule says so — and each box that is taken out keeps
 * its reason, so the screen can say "not scored: beyond 50 m" instead of
 * calling it a miss.
 *
 * The order is the devkit's (`filter_eval_boxes`): distance, then points, then
 * regions. A box that fails two rules is filed under the first.
 */

/** Why a box is left out of the scoring. */
export type Exclusion =
  /** Its class is not one the benchmark scores. */
  | 'class'
  /** At or beyond its class's distance from the vehicle. */
  | 'range'
  /** A label with no sensor point in it. */
  | 'points'
  /** Its centre is inside an exclusion region (a bicycle rack). */
  | 'region';

export type PreparedFrame = {
  id: string;
  /** The labels that are scored, in the frame's own order. */
  labels: ScoringLabel[];
  /** The model boxes that are scored, in the file's order. */
  boxes: ModelBox3D[];
  /** Every label that is NOT scored, with the reason. */
  labelExclusions: Map<string, Exclusion>;
  /** Every model box that is NOT scored, with the reason. */
  boxExclusions: Map<string, Exclusion>;
};

export function prepareFrame(frame: ScoringFrame, rules: ScoringRules): PreparedFrame {
  const scored = new Set(rules.classes);
  const regionClasses = new Set(rules.regionExcludedClasses);
  const groundDistance = (center: readonly number[]) =>
    Math.hypot(center[0] - frame.ego[0], center[1] - frame.ego[1]);
  const inRegion = (item: { class: string | null; center: [number, number, number] }) =>
    item.class !== null &&
    regionClasses.has(item.class) &&
    frame.regions.some((region) => pointInBox(region, item.center));

  const labels: ScoringLabel[] = [];
  const labelExclusions = new Map<string, Exclusion>();
  for (const label of frame.labels) {
    if (label.class === null || !scored.has(label.class)) labelExclusions.set(label.id, 'class');
    // `<` in the devkit keeps a box: AT the limit it is out.
    else if (!(groundDistance(label.center) < rules.classRange[label.class])) labelExclusions.set(label.id, 'range');
    else if (rules.dropLabelsWithoutPoints && label.points === 0) labelExclusions.set(label.id, 'points');
    else if (inRegion(label)) labelExclusions.set(label.id, 'region');
    else labels.push(label);
  }

  const boxes: ModelBox3D[] = [];
  const boxExclusions = new Map<string, Exclusion>();
  for (const box of frame.boxes) {
    if (!scored.has(box.class)) boxExclusions.set(box.id, 'class');
    else if (!(groundDistance(box.center) < rules.classRange[box.class])) boxExclusions.set(box.id, 'range');
    // (a model box has no point count: the devkit filters points on labels only)
    else if (inRegion(box)) boxExclusions.set(box.id, 'region');
    else boxes.push(box);
  }

  return { id: frame.id, labels, boxes, labelExclusions, boxExclusions };
}
