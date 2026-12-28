import type {Config} from '../config.js';
import {simulateProject} from '../engine.js';
import type {SimulationResult} from '../types.js';
import {forecast} from './forecast.js';
import type {Forecast, Options, Result} from './types.js';

/** Preserve the public simulation API with optional checkpoint forecasts. */
export function simulateWithForecasts(
  configuration: Config,
  seed: number,
  options: Options = {},
): Result {
  const {
    branches = 0, onForecastSamples, onCheckpoint, onPartial, ...simulationOptions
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
        checkpoint: checkpoint.checkpoint,
        budget: options.budget,
        timingAnalytic: options.timingAnalytic,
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
