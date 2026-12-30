/** Stable public entry point for the Continuous Alignment model. */
import {resolveConfiguration, validateConfiguration} from './model/config.js';
import type {Config, ModelConfiguration} from './model/config.js';
import {
  createNeedFactory as assembleNeedFactory, questionStatistics,
} from './model/alignment-needs/index.js';
import {ReleasePolicy, auditDelivery} from './model/release/index.js';
import {channelRecord} from './model/common/channels.js';
import {CodeReview as Review, createDetectionChannels} from './model/detection/index.js';
import type {ReviewExecution} from './model/detection/index.js';
import {simulateProject as runProject} from './model/engine.js';
import {
  forecast as projectForecast, simulateWithForecasts,
} from './model/forecast.js';
import type {AlignmentNeed, ForecastOptions, NeedFactoryContext, Options, PendingReview, SimulationOptions, Snapshot} from './model/common/types.js';

export { config, defaults } from './model/config.js';
export type {
  Config,
  Policy,
  ExaminationTrigger,
  ExaminationPolicyState,
} from './model/config.js';
export {legacyDetectionEffectiveness} from './model/detection/index.js';
export {effectiveConfidenceDecay} from './model/config.js';

/** A review uses the public saved configuration format. */
export class CodeReview extends Review {
  constructor(configuration: Config, batch?: PendingReview, execution?: ReviewExecution) {
    super({configuration: resolveConfiguration(configuration).codeReview, batch, execution});
  }
}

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
} from './model/common/types.js';
export {buildMultiplier} from './model/alignment-needs/index.js';
export {InvestmentQueue} from './model/investment-queue.js';
export type {
  PendingReview,
  Participation,
  PersonSnapshot,
  Snapshot,
  ResearchCheckpoint,
  Event,
  SimulationOptions,
  SimulationResult,
} from './model/common/types.js';

export function simulateProject(
  configuration: Config,
  seed: number,
  options: SimulationOptions = {},
) {
  validateConfiguration(configuration);
  return runProject({configuration: resolveConfiguration(configuration), seed, options});
}
export {Channel, DiscoverySource} from './model/common/types.js';

/** Compose a need factory with the project's release rule. */
export function createNeedFactory(
  configuration: Config,
  seed: number,
  project: NeedFactoryContext = {},
) {
  return needFactory({configuration: resolveConfiguration(configuration), seed, project});
}

function needFactory(
  {configuration: {project: projectConfig, resolution, implementation, release, detection},
    seed, project = {}}: {configuration: ModelConfiguration; seed: number; project?: NeedFactoryContext},
) {
  return assembleNeedFactory({
    configuration: {
      project: projectConfig,
      resolution,
      implementation,
    },
    seed,
    context: {
      ...project,
      releasePolicy: new ReleasePolicy({configuration: release}),
      channels: createDetectionChannels({configuration: detection}),
    },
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
  const resolved = resolveConfiguration(configuration);
  return auditDelivery({
    configuration: {
      actualScope: resolved.project.actualScope,
      fixedScope: resolved.project.fixedScope,
      buildingRate: resolved.resolution.buildingRate,
    },
    state: {
      acceptedWork,
      understoodScope,
      hiddenNeeds: channelRecord(channel => hiddenNeeds[channel]),
      knownNeeds,
    },
    factory: needFactory({configuration: resolved, seed}),
    seed,
  });
}

export function forecast(
  configuration: Config,
  snapshot: Snapshot,
  options: ForecastOptions,
) {
  validateConfiguration(configuration);
  const resolved = resolveConfiguration(configuration);
  return projectForecast({
    configuration: resolved,
    snapshot,
    options: {
      ...options,
      expectedScopeCorrection: channel =>
      questionStatistics({configuration: resolved.resolution, source: channel}).expectedScopeCorrection,
    },
  });
}

export function simulate(configuration: Config, seed: number, options: Options = {}) {
  validateConfiguration(configuration);
  const resolved = resolveConfiguration(configuration);
  return simulateWithForecasts({
    configuration: resolved,
    seed,
    options: {
      ...options,
      expectedScopeCorrection: channel =>
      questionStatistics({configuration: resolved.resolution, source: channel}).expectedScopeCorrection,
    },
  });
}
