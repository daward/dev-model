import type {SimulationOptions, SimulationResult} from '../types.js';

/** Distribution of delivery outcomes projected from an observed checkpoint. */
export interface Forecast {
  /** Requested expenditure threshold (person-days). */
  checkpoint: number;
  /** Accepted implementation at the checkpoint (work units). */
  acceptedWork: number;
  /** Actual expenditure at the checkpoint (person-days). */
  expenditure: number;
  /** Confidence in existing and future work, respectively. */
  existingConfidence: number;
  futureConfidence: number;
  /** Mean projected delivery expenditure, capped at the simulation budget. */
  meanEffort: number;
  /** Tenth and ninetieth percentiles of projected delivery expenditure. */
  lowerEffort: number;
  upperEffort: number;
  /** Fraction of forecast branches that complete within the budget. */
  completionFraction: number;
  /** Projected delivery duration in elapsed days. */
  meanDays?: number;
  lowerDays?: number;
  upperDays?: number;
  /** Implementation awaiting review (work units). */
  pendingWork?: number;
  /** Channel-specific confidence: existing/future what and how. */
  existingWhatConfidence?: number;
  existingHowConfidence?: number;
  futureWhatConfidence?: number;
  futureHowConfidence?: number;
}

/** The public result also includes any requested forecasts. */
export interface Result extends SimulationResult {
  forecasts: Forecast[];
}

/** Options for a forecast from an observed project state. */
export interface ForecastOptions {
  seed: number;
  branches: number;
  checkpoint?: number;
  budget?: number;
  timingAnalytic?: SimulationOptions['timingAnalytic'];
  onForecastSamples?: (
    checkpoint: number,
    expenditure: number,
    effortSamples: number[],
    elapsedDays?: number,
    daySamples?: number[],
  ) => void;
}

/** Public execution options, including optional checkpoint forecasts. */
export interface Options extends Omit<SimulationOptions, 'onPartial'> {
  branches?: number;
  onForecastSamples?: ForecastOptions['onForecastSamples'];
  onPartial?: (result: Result, reason: string) => void;
}
