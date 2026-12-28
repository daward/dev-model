/** Stable public entry point for the Continuous Alignment model. */
import type {Config} from './model/config.js';
import {
  createNeedFactory as assembleNeedFactory, questionStatistics, auditDelivery,
} from './model/alignment-needs/index.js';
import {ReleasePolicy} from './model/release/index.js';
import {channelRecord} from './model/types.js';
import {createDetectionChannels} from './model/detection/index.js';
import {
  forecast as projectForecast, simulateWithForecasts,
} from './model/forecast/index.js';
import type {AlignmentNeed, ForecastOptions, NeedFactoryContext, Options, Snapshot} from './model/types.js';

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
  CodeReview,
} from './model/detection/index.js';

export type {
  AlignmentNeed,
  ImplementationNeed,
  DetectionChannel,
  Resolution,
  ResolutionContext,
  QuestionSnapshot,
  NeedComplexity,
  StoryResolution,
  Investment,
  InvestmentAvailability,
  InvestmentContext,
  Detection,
  Forecast,
  ForecastOptions,
  Options,
  Result,
} from './model/types.js';
export {buildMultiplier} from './model/random.js';
export {InvestmentQueue} from './model/investment-queue.js';
export type {
  PendingReview,
  Snapshot,
  ResearchCheckpoint,
  Event,
  SimulationOptions,
  SimulationResult,
} from './model/types.js';

export {simulateProject} from './model/engine.js';
export {Channel} from './model/types.js';

/** Compose a need factory with the project's release rule. */
export function createNeedFactory(
  configuration: Config,
  seed: number,
  project: NeedFactoryContext = {},
) {
  return assembleNeedFactory(configuration, seed, {
    ...project,
    releasePolicy: new ReleasePolicy(configuration),
    channels: createDetectionChannels(configuration),
  });
}

/** Audit a supplied state without running a simulation. */
export function deliveryQuality(
  configuration: Config,
  acceptedWork: number,
  understoodScope: number,
  hiddenNeeds: number[],
  knownNeeds: readonly AlignmentNeed[],
  seed: number,
) {
  return auditDelivery(configuration, {
    acceptedWork, understoodScope,
    hiddenNeeds: channelRecord(channel => hiddenNeeds[channel]), knownNeeds,
  }, createNeedFactory(configuration, seed), seed);
}

export function forecast(
  configuration: Config,
  snapshot: Snapshot,
  options: ForecastOptions,
) {
  return projectForecast(configuration, snapshot, {
    ...options,
    expectedScopeCorrection: channel =>
        questionStatistics(configuration, channel).expectedScopeCorrection,
  });
}

export function simulate(configuration: Config, seed: number, options: Options = {}) {
  return simulateWithForecasts(configuration, seed, {
    ...options,
    expectedScopeCorrection: channel =>
        questionStatistics(configuration, channel).expectedScopeCorrection,
  });
}
