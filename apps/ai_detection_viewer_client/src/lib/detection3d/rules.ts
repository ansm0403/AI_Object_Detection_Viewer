import type { ModelBox3D, QuatWXYZ, Vec3 } from './types';

/**
 * (F10 step B) What the scorer is GIVEN: the rule table of a benchmark, and
 * the frames to score in a shape no dataset owns.
 *
 * The scoring functions of this folder know nothing about nuScenes. Whatever
 * differs from one benchmark to the next is a VALUE in `ScoringRules` — the
 * class list, how far out each class is scored, how two boxes are compared and
 * how close is close enough, which boxes are left out, where the precision
 * curve is cut, which errors are measured, and how they are weighed into one
 * score. nuScenes' values live in `lib/nuscenes/results/rules`.
 *
 * (Only what nuScenes' benchmark needs is here. No field was added for a
 * benchmark nobody has read the rules of.)
 */

/** The five errors measured on matched pairs. */
export type ErrorName = 'trans' | 'scale' | 'orient' | 'vel' | 'attr';

/** A box as far as comparing two boxes goes. */
export type BoxGeometry = {
  /** Centre in the world frame (z up), metres. */
  center: Vec3;
  /** [width, length, height], metres. */
  size: Vec3;
  /** Orientation in the world frame, [w, x, y, z]. */
  rotation: QuatWXYZ;
};

export type ScoringRules = {
  /** The classes that are scored, in the order the means are taken over. */
  classes: readonly string[];
  /**
   * Per class, in metres: a box (label or model box) whose distance from the
   * vehicle over the ground is AT OR BEYOND this is left out before scoring.
   */
  classRange: Readonly<Record<string, number>>;
  /** How far apart a model box and a label are, for matching. */
  distance: (label: BoxGeometry, box: BoxGeometry) => number;
  /** A pair matches when its distance is BELOW the threshold. AP is the mean over these. */
  matchThresholds: readonly number[];
  /** The threshold whose matches the errors are measured on (one of `matchThresholds`). */
  errorThreshold: number;
  /** The precision curve is used above this recall … */
  minRecall: number;
  /** … and above this precision. */
  minPrecision: number;
  /** A label the sensors saw nothing of (0 points) is left out. */
  dropLabelsWithoutPoints: boolean;
  /**
   * Boxes of these classes are left out when their centre lies inside one of
   * the frame's exclusion regions (nuScenes: bicycles and motorcycles in a
   * bicycle rack — a rack is labelled as one box, its bikes are not).
   */
  regionExcludedClasses: readonly string[];
  /** The errors, in the order they are reported. */
  errors: readonly ErrorName[];
  /** Errors that mean nothing for a class and are not reported for it (a cone has no heading). */
  errorsNotScored: Readonly<Record<string, readonly ErrorName[]>>;
  /** Per class: the angle after which a heading repeats (default 2π; π for a class with no front). */
  headingPeriod: Readonly<Record<string, number>>;
  /** The weight of mAP in the combined score; each error counts 1. */
  meanApWeight: number;
  /** The benchmark refuses a file with more boxes than this in one frame. */
  maxBoxesPerFrame: number;
};

/** A label, in the scorer's terms. */
export type ScoringLabel = BoxGeometry & {
  id: string;
  /** Its class in the rule table's vocabulary; `null` = a kind of object the benchmark does not score. */
  class: string | null;
  /** Speed over the ground [vx, vy] m/s; a NaN part or `null` = unknown. */
  velocity: readonly [number, number] | null;
  /** The label's attribute, or `null` when it has none. */
  attribute: string | null;
  /** Sensor points inside the box; `null` = not recorded (the label is then kept). */
  points: number | null;
};

/** One frame to score. Everything is in ONE world frame. */
export type ScoringFrame = {
  id: string;
  /** Where the vehicle is, on the ground plane [x, y]. */
  ego: readonly [number, number];
  labels: readonly ScoringLabel[];
  /** The model's boxes for this frame — all of them, whatever their score. */
  boxes: readonly ModelBox3D[];
  /** Regions whose inside is not scored for `regionExcludedClasses`. */
  regions: readonly BoxGeometry[];
};

/**
 * The distance of the nuScenes benchmark: between the two CENTRES, over the
 * ground (x and y only). The size and the heading of the boxes play no part —
 * two pins on a map.
 */
export function centerGroundDistance(label: BoxGeometry, box: BoxGeometry): number {
  return Math.hypot(box.center[0] - label.center[0], box.center[1] - label.center[1]);
}
