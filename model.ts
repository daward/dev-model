/** Stable public entry point for the Continuous Alignment model. */
import {resolveConfiguration, validateConfiguration} from './model/config.js';
import type {Config} from './model/config.js';
import {questionStatistics} from './model/alignment-needs/index.js';
import {forecast as projectForecast, simulateWithForecasts} from './model/forecast.js';
import type {ForecastOptions, Options, Snapshot} from './model/common/types.js';

export {config, defaults} from './model/config.js';
export type {Config, Policy, ExaminationTrigger} from './model/config.js';
export {legacyDetectionEffectiveness} from './model/detection/index.js';
export {Channel, DiscoverySource} from './model/common/types.js';
export type {
  Forecast,
  ForecastOptions,
  Options as SimulationOptions,
  Result as SimulationResult,
  PendingReview,
  Participation,
  PersonSnapshot,
  ImplementationNeedSnapshot,
  QuestionSnapshot,
  NeedComplexity,
  StoryResolution,
  Snapshot,
  ResearchCheckpoint,
  Event,
} from './model/common/types.js';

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
