export {
  DETECTION_CLASSES,
  DETECTION_CLASS_CHIPS,
  DETECTION_CLASS_SET,
  detectionClassOfLabel,
  type DetectionClass,
} from './classes';
export { BOX_PROBLEMS, readResultBox, type BoxProblem, type BoxReading } from './read-box';
export {
  createResultScanner,
  parseLenientJson,
  replaceNonFinite,
  type ResultScanner,
  type ScanOutput,
} from './scanner';
export {
  buildResultFile,
  describeRejection,
  readResultStream,
  type KnownFrames,
  type ReadProgress,
  type RejectReason,
  type ResultFileOutcome,
  type ResultFileSummary,
  type ResultInputs,
  type SceneCoverage,
} from './read-file';
export { placeModelBoxes, type PlacedModelBox } from './place';
export {
  RESULT_KEPT,
  RESULT_KEPT_KO,
  SYNTHETIC_RESULT,
  describeCoverage,
  describeInputs,
  describeLeftOut,
  describeScoreRange,
  formatFileSize,
  formatReadTime,
} from './describe';
export {
  REJECTED_TITLE,
  REJECTED_TITLE_KO,
  RESULT_KEPT_SENTENCE,
  SPLIT_TEXT,
  describeAccepted,
  describeBoxLimit,
  describePartialRead,
  describeResultFile,
  describeScoreOutliers,
  describeSplits,
  type ResultDialogModel,
  type ResultDialogNotice,
  type ResultDialogRow,
  type SceneSplit,
  type SplitNote,
  type SplitOf,
} from './dialog-text';
export { NUSCENES_MAX_BOXES_PER_FRAME, NUSCENES_SCORE_RANGE } from './limits';
export { SAMPLE_RESULT_FILE } from './sample';
export { selectLabelIdsOfClasses } from './label-classes';
export { knownFramesOf } from './known-frames';
export { NUSCENES_COMBINED_SCORE, NUSCENES_DETECTION_RULES, NUSCENES_ERROR_NAMES } from './rules';
export { labelVelocity, scoringFramesOf } from './scoring-input';
export { frameWithModelBox } from './photo';
