/**
 * (F10 step C) Two limits of the nuScenes detection result FORMAT, kept in a
 * file of their own: the reader runs in the Web Worker and must not pull the
 * rule table (and through it the scorer) into the Worker's chunk.
 */

/**
 * The most boxes one frame of a result file may hold — `max_boxes_per_sample`
 * of nuscenes-devkit's `detection_cvpr_2019.json`. The devkit REFUSES a file
 * that goes over it (`load_prediction` asserts). This app reads such a file
 * and says so next to every number (the user's decision, 2026-11-30).
 */
export const NUSCENES_MAX_BOXES_PER_FRAME = 500;

/**
 * The range the format's documentation gives for `detection_score`. The
 * devkit's loader does not check it; a file outside it is read as it is and
 * the screen says how many boxes are outside.
 */
export const NUSCENES_SCORE_RANGE: readonly [number, number] = [0, 1];
