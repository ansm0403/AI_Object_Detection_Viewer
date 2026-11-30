export type { DetectionResults, ModelBox3D, QuatWXYZ, Vec3 } from './types';
export { frameOfModelBoxId, isModelBoxId, modelBoxId } from './ids';
export {
  DEFAULT_MIN_SCORE_3D,
  countModelBoxes,
  scoreSliderFloor,
  selectModelBoxes,
  type ModelBoxFilter,
} from './select';
export {
  centerGroundDistance,
  type BoxGeometry,
  type ErrorName,
  type ScoringFrame,
  type ScoringLabel,
  type ScoringRules,
} from './rules';
export { prepareFrame, type Exclusion, type PreparedFrame } from './prepare';
export {
  labelKey,
  matchClass,
  matchFrames,
  matchFramesInSteps,
  type MatchRecord,
  type Matching,
  type PairErrors,
} from './match';
export {
  accumulate,
  averagePrecision,
  meanError,
  scoreMatching,
  type ClassScore,
  type MetricData,
  type Scores,
} from './metrics';
export {
  countOutcomes,
  countsByFrame,
  frameOutcomes,
  type BoxOutcome,
  type CountSummary,
  type FrameOutcomes,
  type LabelOutcome,
  type OutcomeCounts,
} from './outcomes';
export {
  RESULT_KINDS,
  countRows,
  describeRow,
  filterRows,
  resultRows,
  rowOfSelection,
  type ResultKind,
  type ResultRow,
} from './rows';
