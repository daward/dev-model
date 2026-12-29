import {Channel} from './common/types.js';
import {check, sum} from './common/utils.js';
import type {ModelConfiguration} from './config.js';
import {simulateProject} from './engine.js';
import {Random, seedOf} from './common/random.js';
import type {Forecast, ForecastOptions, Snapshot, Options, Result, SimulationResult} from './common/types.js';

/** A forecast starts with observed needs, not hidden actual scope or resampled
 * consequences that have already been discovered. */
function forecastConfig(
  configuration: ModelConfiguration,
  {understoodScope, hiddenNeeds, knownNeeds}: Snapshot,
  expectedScopeCorrection: (channel: Channel) => number,
): ModelConfiguration {
  if (!configuration.project.fixedScope) {
    return configuration;
  }
  const discovered = sum(knownNeeds.map(need => need.scopeCorrection));
  const undiscovered = sum([Channel.ExistingWhat, Channel.FutureWhat].map(channel => hiddenNeeds[channel]
    * expectedScopeCorrection(channel)));
  const gap = discovered < 0
    ? Math.min(discovered, discovered + undiscovered)
    : Math.max(discovered, discovered + undiscovered);
  return {
    ...configuration,
    project: {
      ...configuration.project,
      actualScope: Math.max(1e-8, understoodScope + gap),
      initialUnderstoodScope: undefined,
    },
  };
}

interface ForecastSamples {
  effort: number[];
  days: number[];
}

/** Project delivery outcomes using only the observed project state. */
export function forecast(
  configuration: ModelConfiguration,
  snapshot: Snapshot,
  options: ForecastOptions & {expectedScopeCorrection: (channel: Channel) => number},
): Forecast {
  check(Number.isSafeInteger(options.branches) && options.branches > 0,
      'forecast requires a positive number of branches');
  const checkpoint = options.checkpoint ?? snapshot.expenditure;
  const budget = options.budget ?? 10 * configuration.project.actualScope / configuration.implementation.buildingRate;
  const samples = sampleForecast(
      forecastConfig(configuration, snapshot, options.expectedScopeCorrection), snapshot, {
        ...options, budget, checkpoint,
      });
  options.onForecastSamples?.(
      checkpoint, snapshot.expenditure, samples.effort.slice(),
      snapshot.elapsedDays ?? snapshot.expenditure / configuration.project.capacity,
      samples.days.slice());
  return summarizeForecast(configuration, snapshot, samples, {checkpoint, budget});
}

function sampleForecast(
  configuration: ModelConfiguration,
  snapshot: Snapshot,
  options: ForecastOptions & {checkpoint: number; budget: number},
): ForecastSamples {
  const random = new Random(seedOf(
      options.seed, 7919, Math.trunc(options.checkpoint * 1000)));
  const effort: number[] = [];
  const days: number[] = [];
  for (let index = 0; index < options.branches; index++) {
    try {
      const result = simulateProject(configuration, random.below48(), {
        snapshot,
        budget: options.budget,
      });
      effort.push(result.expenditure.total);
      days.push(result.days);
    } catch (error) {
      if (!(error instanceof Error) ||
          !['resource limit', 'step limit'].includes(error.message)) {
        throw error;
      }
      effort.push(Infinity);
      days.push(Infinity);
    }
  }
  days.sort((a, b) => a - b);
  effort.sort((a, b) => a - b);
  return {effort, days};
}

function summarizeForecast(
  configuration: ModelConfiguration,
  snapshot: Snapshot,
  samples: ForecastSamples,
  {checkpoint, budget}: {checkpoint: number; budget: number},
): Forecast {
  const {acceptedWork, hiddenNeeds, expenditure} = snapshot;
  const {effort, days} = samples;
  const branches = effort.length;
  const lowerIndex = Math.max(0, Math.ceil(0.1 * branches) - 1);
  const upperIndex = Math.ceil(0.9 * branches) - 1;
  return {
    checkpoint,
    acceptedWork,
    expenditure,
    existingConfidence: Math.exp(-(
      hiddenNeeds[Channel.ExistingWhat] + hiddenNeeds[Channel.ExistingHow])),
    futureConfidence: Math.exp(-(
      hiddenNeeds[Channel.FutureWhat] + hiddenNeeds[Channel.FutureHow])),
    existingWhatConfidence: Math.exp(-hiddenNeeds[Channel.ExistingWhat]),
    existingHowConfidence: Math.exp(-hiddenNeeds[Channel.ExistingHow]),
    futureWhatConfidence: Math.exp(-hiddenNeeds[Channel.FutureWhat]),
    futureHowConfidence: Math.exp(-hiddenNeeds[Channel.FutureHow]),
    meanEffort: sum(effort.map(value => Math.min(budget, value))) / branches,
    lowerEffort: effort[lowerIndex],
    upperEffort: effort[upperIndex],
    completionFraction: effort.filter(Number.isFinite).length / branches,
    ...(configuration.codeReview.required ? {
      pendingWork: (snapshot.unsubmittedWork ?? 0) +
          sum((snapshot.pendingReviews ?? []).map(review => review.workUnits)),
      meanDays: days.every(Number.isFinite) ? sum(days) / branches : Infinity,
      lowerDays: days[lowerIndex],
      upperDays: days[upperIndex],
    } : {}),
  };
}

/** Preserve the public simulation API with optional checkpoint forecasts. */
export function simulateWithForecasts(
  configuration: ModelConfiguration,
  seed: number,
  options: Options & {expectedScopeCorrection: (channel: Channel) => number},
): Result {
  const {
    branches = 0, onForecastSamples, onCheckpoint, onPartial,
    expectedScopeCorrection, ...simulationOptions
  } = options;
  const forecasts: Forecast[] = [];
  const withForecasts = (result: SimulationResult): Result => ({
    ...result, forecasts,
  });
  const result = simulateProject(configuration, seed, {
    ...simulationOptions,
    onCheckpoint: branches ? (checkpoint, snapshot) => {
      forecasts.push(forecast(configuration, snapshot, {
        seed,
        branches,
        expectedScopeCorrection,
        checkpoint: checkpoint.checkpoint,
        budget: options.budget,
        onForecastSamples,
      }));
      onCheckpoint?.(checkpoint, snapshot);
    } : onCheckpoint,
    onPartial: onPartial
        ? (partial, reason) => onPartial(withForecasts(partial), reason)
        : undefined,
  });
  return withForecasts(result);
}
