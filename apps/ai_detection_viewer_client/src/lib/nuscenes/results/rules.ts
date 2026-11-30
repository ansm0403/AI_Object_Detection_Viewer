import { centerGroundDistance, type ScoringRules } from '@/lib/detection3d/rules';
import { DETECTION_CLASSES } from './classes';
import { NUSCENES_MAX_BOXES_PER_FRAME } from './limits';

/**
 * (F10 step B) The rule table of the nuScenes detection benchmark — the ONE
 * place its values are written down. The scorer (`lib/detection3d`) receives
 * this table and knows nothing else about nuScenes.
 *
 * Every value was read from nuscenes-devkit (`master`, 2026-11-30):
 *  - `eval/detection/configs/detection_cvpr_2019.json` — class_range, dist_fcn
 *    ("center_distance"), dist_ths, dist_th_tp, min_recall, min_precision,
 *    max_boxes_per_sample, mean_ap_weight;
 *  - `eval/detection/constants.py` — the class order (DETECTION_NAMES) and the
 *    error order (TP_METRICS: trans, scale, orient, vel, attr);
 *  - `eval/detection/evaluate.py` — a traffic cone reports no attribute,
 *    velocity or heading error, a barrier no attribute or velocity error;
 *  - `eval/detection/algo.py` — a barrier's heading repeats after π ("only
 *    determined up to 180 degree");
 *  - `eval/common/loaders.py` `filter_eval_boxes` — labels with no LiDAR and no
 *    radar point are dropped; bicycles and motorcycles inside a bicycle rack
 *    are dropped (labels and model boxes).
 */
export const NUSCENES_DETECTION_RULES: ScoringRules = {
  classes: DETECTION_CLASSES,
  classRange: {
    car: 50,
    truck: 50,
    bus: 50,
    trailer: 50,
    construction_vehicle: 50,
    pedestrian: 40,
    motorcycle: 40,
    bicycle: 40,
    traffic_cone: 30,
    barrier: 30,
  },
  distance: centerGroundDistance,
  matchThresholds: [0.5, 1, 2, 4],
  errorThreshold: 2,
  minRecall: 0.1,
  minPrecision: 0.1,
  dropLabelsWithoutPoints: true,
  regionExcludedClasses: ['bicycle', 'motorcycle'],
  errors: ['trans', 'scale', 'orient', 'vel', 'attr'],
  errorsNotScored: {
    traffic_cone: ['attr', 'vel', 'orient'],
    barrier: ['attr', 'vel'],
  },
  headingPeriod: { barrier: Math.PI },
  meanApWeight: 5,
  maxBoxesPerFrame: NUSCENES_MAX_BOXES_PER_FRAME,
};

/** The benchmark's names for the five errors and the combined score, with their units. */
export const NUSCENES_ERROR_NAMES = {
  trans: { short: 'ATE', name: 'translation', unit: 'm' },
  scale: { short: 'ASE', name: 'scale', unit: '1 − IoU' },
  orient: { short: 'AOE', name: 'orientation', unit: 'rad' },
  vel: { short: 'AVE', name: 'velocity', unit: 'm/s' },
  attr: { short: 'AAE', name: 'attribute', unit: '1 − acc.' },
} as const;

/** What the benchmark calls the combined score. */
export const NUSCENES_COMBINED_SCORE = 'NDS';
