import {Channel} from './common/types.js';
import {check, sum} from './common/utils.js';
import type {ModelConfiguration} from './config.js';
import {simulateProject} from './engine.js';
import {Random, seedOf} from './common/random.js';
import type {Forecast, ForecastOptions, Snapshot, Options, Result, SimulationResult} from './common/types.js';

/** A forecast starts with observed needs, not hidden actual scope or resampled
 * consequences that have already been discovered. */
function forecastConfig(
  {
    configuration,
    snapshot: {understoodScope, hiddenNeeds: confidenceDeficits, knownNeeds},
    expectedScopeCorrection,
  }: {
    configuration: ModelConfiguration;
    snapshot: Snapshot;
    expectedScopeCorrection: (channel: Channel) => number;
  },
): ModelConfiguration {
  if (!configuration.project.fixedScope) {
    return configuration;
  }
  const discovered = sum(knownNeeds.map(({scopeCorrection}) => scopeCorrection));
  const undiscovered = sum([Channel.ExistingWhat, Channel.FutureWhat].map(channel => confidenceDeficits[channel]
    * configuration.detection.channels[channel].density * expectedScopeCorrection(channel)));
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
  {
    configuration,
    snapshot,
    options,
  }: {
    configuration: ModelConfiguration;
    snapshot: Snapshot;
    options: ForecastOptions & {expectedScopeCorrection: (channel: Channel) => number};
  },
): Forecast {
  check(Number.isSafeInteger(options.branches) && options.branches > 0,
      'forecast requires a positive number of branches');
  const checkpoint = options.checkpoint ?? snapshot.expenditure;
  const budget = options.budget ?? 10 * configuration.project.actualScope / configuration.implementation.buildingRate;
  const samples = sampleForecast({
    configuration: forecastConfig({configuration, snapshot, expectedScopeCorrection: options.expectedScopeCorrection}),
    snapshot,
    options: {
      ...options,
      budget,
      checkpoint,
    },
  });
  options.onForecastSamples?.(
      checkpoint, snapshot.expenditure, samples.effort.slice(),
      snapshot.elapsedDays ?? snapshot.expenditure / configuration.project.capacity,
      samples.days.slice());
  return summarizeForecast({configuration, snapshot, samples, options: {checkpoint, budget}});
}

function sampleForecast(
  {
    configuration,
    snapshot,
    options: {seed, checkpoint, branches, budget},
  }: {
    configuration: ModelConfiguration;
    snapshot: Snapshot;
    options: ForecastOptions & {checkpoint: number; budget: number};
  },
): ForecastSamples {
  const random = new Random(seedOf(
      seed, 7919, Math.trunc(checkpoint * 1000)));
  const effort: number[] = [];
  const days: number[] = [];
  for (let index = 0; index < branches; index++) {
    try {
      const result = simulateProject({
        configuration,
        seed: random.below48(),
        options: {
          snapshot,
          budget,
        },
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
  {
    configuration: {codeReview},
    snapshot: {acceptedWork, hiddenNeeds: confidenceDeficits, expenditure, unsubmittedWork, pendingReviews},
    samples: {effort, days},
    options: {checkpoint, budget},
  }: {
    configuration: ModelConfiguration;
    snapshot: Snapshot;
    samples: ForecastSamples;
    options: {checkpoint: number; budget: number};
  },
): Forecast {
  const branches = effort.length;
  const lowerIndex = Math.max(0, Math.ceil(0.1 * branches) - 1);
  const upperIndex = Math.ceil(0.9 * branches) - 1;
  return {
    checkpoint,
    acceptedWork,
    expenditure,
    existingConfidence: Math.exp(-(
      confidenceDeficits[Channel.ExistingWhat] + confidenceDeficits[Channel.ExistingHow])),
    futureConfidence: Math.exp(-(
      confidenceDeficits[Channel.FutureWhat] + confidenceDeficits[Channel.FutureHow])),
    existingWhatConfidence: Math.exp(-confidenceDeficits[Channel.ExistingWhat]),
    existingHowConfidence: Math.exp(-confidenceDeficits[Channel.ExistingHow]),
    futureWhatConfidence: Math.exp(-confidenceDeficits[Channel.FutureWhat]),
    futureHowConfidence: Math.exp(-confidenceDeficits[Channel.FutureHow]),
    meanEffort: sum(effort.map(value => Math.min(budget, value))) / branches,
    lowerEffort: effort[lowerIndex],
    upperEffort: effort[upperIndex],
    completionFraction: effort.filter(Number.isFinite).length / branches,
    ...(codeReview.required ? {
      pendingWork: (unsubmittedWork ?? 0) +
          sum((pendingReviews ?? []).map(({workUnits}) => workUnits)),
    } : {}),
    meanDays: days.every(Number.isFinite) ? sum(days) / branches : Infinity,
    lowerDays: days[lowerIndex],
    upperDays: days[upperIndex],
  };
}

/** Preserve the public simulation API with optional checkpoint forecasts. */
export function simulateWithForecasts(
  {
    configuration,
    seed,
    options: {
      branches = 0,
      onForecastSamples,
      onCheckpoint,
      onPartial,
      expectedScopeCorrection,
      ...simulationOptions
    },
  }: {
    configuration: ModelConfiguration;
    seed: number;
    options: Options & {expectedScopeCorrection: (channel: Channel) => number};
  },
): Result {
  const forecasts: Forecast[] = [];
  const withForecasts = (result: SimulationResult): Result => ({
    ...result, forecasts,
  });
  const result = simulateProject({
    configuration,
    seed,
    options: {
      ...simulationOptions,
      onCheckpoint: branches ? (checkpoint, snapshot) => {
        forecasts.push(forecast({configuration, snapshot, options: {
          seed,
          branches,
          expectedScopeCorrection,
          checkpoint: checkpoint.checkpoint,
          budget: simulationOptions.budget,
          onForecastSamples,
        }}));
        onCheckpoint?.(checkpoint, snapshot);
      } : onCheckpoint,
      onPartial: onPartial
          ? (partial, reason) => onPartial(withForecasts(partial), reason)
          : undefined,
    },
  });
  return withForecasts(result);
}
