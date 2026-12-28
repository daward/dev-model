import {Channel} from '../types.js';
import {check, sum} from '../common.js';
import type {Config} from '../config.js';
import {simulateProject} from '../engine.js';
import {Random, seedOf} from '../random.js';
import type {Snapshot} from '../types.js';
import {forecastConfig} from './configuration.js';
import type {Forecast, ForecastOptions} from './types.js';

interface ForecastSamples {
  effort: number[];
  days: number[];
}

/** Project delivery outcomes using only the observed project state. */
export function forecast(
  configuration: Config,
  snapshot: Snapshot,
  options: ForecastOptions & {expectedScopeCorrection: (channel: Channel) => number},
): Forecast {
  check(Number.isSafeInteger(options.branches) && options.branches > 0,
      'forecast requires a positive number of branches');
  const checkpoint = options.checkpoint ?? snapshot.expenditure;
  const budget = options.budget ?? 10 * configuration.T0 / configuration.kB;
  const samples = sampleForecast(
      forecastConfig(configuration, snapshot, options.expectedScopeCorrection), snapshot, {
        ...options, budget, checkpoint,
      });
  options.onForecastSamples?.(
      checkpoint, snapshot.expenditure, samples.effort.slice(),
      snapshot.elapsedDays ?? snapshot.expenditure / configuration.R,
      samples.days.slice());
  return summarizeForecast(configuration, snapshot, samples, {checkpoint, budget});
}

function sampleForecast(
  configuration: Config,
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
        timingAnalytic: options.timingAnalytic,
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
  configuration: Config,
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
    ...(configuration.reviewRequired ? {
      pendingWork: (snapshot.unsubmittedWork ?? 0) +
          sum((snapshot.pendingReviews ?? []).map(review => review.workUnits)),
      meanDays: days.every(Number.isFinite) ? sum(days) / branches : Infinity,
      lowerDays: days[lowerIndex],
      upperDays: days[upperIndex],
    } : {}),
  };
}
