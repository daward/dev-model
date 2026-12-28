/** Stable public entry point for the Continuous Alignment model. */
export { config, defaults } from './model/config.js';
export type {
  Config,
  Policy,
  ExaminationTrigger,
  ExaminationPolicyState,
} from './model/config.js';
export {
  detectionEffectiveness,
  legacyDetectionEffectiveness,
  REVIEW_EFFORT_MAX_MULTIPLIER,
  reviewCost,
  effectiveConfidenceDecay,
  flow,
} from './model/economics.js';
export {
  examinationSize,
  questionComplexity,
  affectedWork,
  invalidatedWork,
  resolutionWork,
  implementationComplexity,
  IMPLEMENTATION_NEED_MEAN,
  implementationExtent,
  prior,
} from './model/alignment-need.js';
export type {
  AlignmentNeed,
  NeedComplexity,
  QuestionSnapshot,
  Resolution,
  StoryResolution,
} from './model/alignment-need.js';
export {buildMultiplier} from './model/random.js';
export {BuildQueue} from './model/build-queue.js';
export { deliveryQuality } from './model/result.js';
export type {
  PendingReview,
  Snapshot,
  ResearchCheckpoint,
  Forecast,
  Event,
  Result,
  Options,
} from './model/types.js';
export { simulate } from './model/engine.js';
