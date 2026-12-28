/** Stable public entry point for the Continuous Alignment model. */
export { config, defaults } from './model/config.js';
export type {
  Config,
  Policy,
  ExaminationTrigger,
  ExaminationPolicyState,
} from './model/config.js';
export {
  legacyDetectionEffectiveness,
  effectiveConfidenceDecay,
} from './model/detection/configuration.js';
export {CodeReview} from './model/detection/index.js';
export {createNeedFactory} from './model/alignment-needs/index.js';
export type {
  AlignmentNeed,
  Resolution,
  ResolutionContext,
  QuestionSnapshot,
} from './model/alignment-needs/index.js';
export type {NeedComplexity} from './model/complexity.js';
export type {StoryResolution} from './model/build-queue.js';
export {buildMultiplier} from './model/random.js';
export {BuildQueue} from './model/build-queue.js';
export { deliveryQuality } from './model/result.js';
export type {
  PendingReview,
  Snapshot,
  ResearchCheckpoint,
  Event,
  SimulationOptions,
  SimulationResult,
} from './model/types.js';
export {forecast, simulateWithForecasts as simulate} from './model/forecast/index.js';
export type {Forecast, ForecastOptions, Options, Result} from './model/forecast/index.js';
export {simulateProject} from './model/engine.js';
export type {Investment} from './model/investment/index.js';
