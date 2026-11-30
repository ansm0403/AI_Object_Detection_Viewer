/**
 * (F10) The class names of the nuScenes DETECTION task, and how this app's
 * label classes map onto them.
 *
 * A result file names each box with one of ten names. The labels use 23
 * category names (`vehicle.bus.bendy`, `human.pedestrian.adult`, …), which the
 * detection task folds into those ten and partly leaves out. Source:
 * nuscenes-devkit, `eval/detection/README.md` ("Detection classes" table) and
 * `eval/detection/utils.py` (`category_to_detection_name`).
 *
 * This app's parser has already shortened SIX of the label categories for its
 * own screens (`lib/nuscenes/parser` `CATEGORY_MAP`: `car`, `bicycle`,
 * `person`, `truck`, `bus`, `motorcycle`) and kept the others as the dataset
 * writes them. The table below is written against THOSE names — the names a
 * `Detection3D.class` actually has — and a test checks it against the parser's
 * map, so the two cannot drift apart.
 *
 * nuScenes-specific on purpose: everything about this dataset's result files
 * lives in this folder (`lib/nuscenes/results`).
 */

/** The ten names a result file may use, in the benchmark's own order. */
export const DETECTION_CLASSES = [
  'car',
  'truck',
  'bus',
  'trailer',
  'construction_vehicle',
  'pedestrian',
  'motorcycle',
  'bicycle',
  'traffic_cone',
  'barrier',
] as const;

export type DetectionClass = (typeof DETECTION_CLASSES)[number];

/**
 * The same ten names in the order the class chips show them: first the six
 * the label chips already have, in their order (`pedestrian` where `person`
 * is), then the four that only the detection task names. The chip row scrolls
 * sideways when it is too wide, so the common classes come first.
 */
export const DETECTION_CLASS_CHIPS: readonly DetectionClass[] = [
  'car',
  'pedestrian',
  'bicycle',
  'truck',
  'bus',
  'motorcycle',
  'trailer',
  'construction_vehicle',
  'traffic_cone',
  'barrier',
];

export const DETECTION_CLASS_SET: ReadonlySet<string> = new Set(DETECTION_CLASSES);

/**
 * `Detection3D.class` (this app's label class) → detection class.
 *
 *  - `person` is exactly the benchmark's `pedestrian`: the parser folds the
 *    same four categories into it (adult, child, construction worker, police
 *    officer) and no other.
 *  - `bus` is both bus categories (bendy and rigid), as in the benchmark.
 *  - Every label class that is NOT here is left out of the detection task:
 *    animals, strollers, wheelchairs, personal mobility, debris, pushable
 *    objects, bicycle racks, ambulances and police cars.
 */
const LABEL_TO_DETECTION: Readonly<Record<string, DetectionClass>> = {
  car: 'car',
  truck: 'truck',
  bus: 'bus',
  'vehicle.trailer': 'trailer',
  'vehicle.construction': 'construction_vehicle',
  person: 'pedestrian',
  motorcycle: 'motorcycle',
  bicycle: 'bicycle',
  'movable_object.trafficcone': 'traffic_cone',
  'movable_object.barrier': 'barrier',
};

/** The detection class a label of this app's class counts as, or `null` when the task leaves it out. */
export function detectionClassOfLabel(labelClass: string): DetectionClass | null {
  return Object.prototype.hasOwnProperty.call(LABEL_TO_DETECTION, labelClass)
    ? LABEL_TO_DETECTION[labelClass]
    : null;
}

export const __testing = { LABEL_TO_DETECTION };
