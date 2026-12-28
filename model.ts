/** Stable public entry point for the Continuous Alignment model. */
export { config, defaults } from './model/config.js';
export type {
  Config,
  AlignmentNeed,
  Policy,
  ExaminationTrigger,
  ExaminationPolicyState,
} from './model/config.js';
export {
  detectionEffectiveness,
  legacyDetectionEffectiveness,
  examinationSize,
  questionComplexity,
  affectedWork,
  invalidatedWork,
  resolutionWork,
  REVIEW_EFFORT_MAX_MULTIPLIER,
  implementationComplexity,
  reviewCost,
  effectiveConfidenceDecay,
  flow,
} from './model/economics.js';
export type { NeedComplexity } from './model/economics.js';
export { prior, buildMultiplier } from './model/random.js';
export {
  BuildQueue,
  IMPLEMENTATION_NEED_MEAN,
  implementationExtent,
} from './model/build-queue.js';
export type {
  BuildingUncertainty,
  StoryResolution,
} from './model/build-queue.js';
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
