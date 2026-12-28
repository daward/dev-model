import type {BuildQueue, StoryResolution} from './build-queue.js';
import type {ExaminationPolicyState, Mark} from './config.js';

/** Implementation awaiting mandatory review before it can be accepted. */
export interface PendingReview {
  /** Implementation awaiting review, in work units. */
  amount: number;
  /** Earliest elapsed day on which the review can occur. */
  ready: number;
  /** Feedback opportunities accumulated during implementation. */
  opportunities: number;
  /** If omitted, complexity is estimated from the review's scope. */
  requirements_complexity?: number;
  code_complexity?: number;
}

/**
 * State from which a simulation can resume. Historical property names and
 * positional marks are retained for compatibility with saved snapshots.
 */
export interface Snapshot {
  pending?: PendingReview[];
  /** Implementation completed but not yet submitted for review. */
  openPending?: number;
  /** Feedback opportunities not yet submitted for review. */
  openOpportunities?: number;
  /** Elapsed calendar days, including time waiting for reviews. */
  elapsed?: number;
  /** Accepted implementation (work units). */
  I: number;
  /** Understood scope (work units). */
  T: number;
  /** Expected hidden alignment needs, indexed by detection channel. */
  H: number[];
  /** Expenditure (person-days). */
  E: number;
  /** Discovered alignment needs still awaiting resolution. */
  known: Mark[];
  /** All implementation units built, including work later invalidated. */
  gross: number;
  /** Next whole implementation unit at which to draw feedback. */
  trial: number;
  queue?: BuildQueue;
  /** Building-rate multiplier carried over from a partially built unit. */
  carried_rate?: number | null;
  examination_policy_state?: ExaminationPolicyState;
}

/** Observed state when expenditure first reaches a requested threshold. */
export interface ResearchCheckpoint {
  /** Requested expenditure threshold (person-days). */
  checkpoint: number;
  /** Actual expenditure when the checkpoint was reached (person-days). */
  expenditure: number;
  /** Building expenditure (person-days). */
  build: number;
  /** Existing-work detection expenditure (person-days). */
  detect_I: number;
  /** Future-work detection expenditure (person-days). */
  detect_F: number;
  /** Resolution expenditure (person-days). */
  resolution: number;
  review_effort: number;
  /** Accepted implementation (work units). */
  investment: number;
  /** Understood scope (work units). */
  scope: number;
  /** Implementation awaiting review (work units). */
  pending: number;
  actual_scope?: number;
  actual_remaining_work?: number;
}

/** Distribution of delivery outcomes projected from an observed checkpoint. */
export interface Forecast {
  /** Requested expenditure threshold (person-days). */
  checkpoint: number;
  /** Accepted implementation at the checkpoint (work units). */
  investment: number;
  /** Actual expenditure at the checkpoint (person-days). */
  expenditure: number;
  /** Confidence in existing and future work, respectively. */
  CI: number;
  CF: number;
  /** Mean projected delivery expenditure, capped at the simulation budget. */
  mean: number;
  /** Tenth and ninetieth percentiles of projected delivery expenditure. */
  lo: number;
  hi: number;
  /** Fraction of forecast branches that complete within the budget. */
  completion: number;
  /** Projected delivery duration in elapsed days. */
  mean_days?: number;
  lo_days?: number;
  hi_days?: number;
  /** Implementation awaiting review (work units). */
  pending?: number;
  /** Channel-specific confidence: existing/future what and how. */
  CIwhat?: number;
  CIhow?: number;
  CFwhat?: number;
  CFhow?: number;
}

/** State recorded after a simulation action, plus action-specific details. */
export interface Event {
  action: string;
  /** Cumulative expenditure (person-days). */
  E: number;
  /** Accepted implementation (work units). */
  I: number;
  /** Understood scope (work units). */
  T: number;
  /** Confidence in existing and future work, respectively. */
  CI: number;
  CF: number;
  [eventField: string]: number | string;
}

/**
 * Simulation outcome with optional metrics for the selected world and policies.
 * Historical metric keys are shared with reports and saved results.
 */
export interface Result {
  /** Total expenditure (person-days). */
  effort: number;
  /** Elapsed time (days). */
  days: number;
  /** Invalidated implementation (work units). */
  rework: number;
  /** Net correction to understood scope (work units). */
  newwork: number;
  /** Building, detection and resolution expenditure (person-days). */
  build: number;
  detect_I: number;
  detect_F: number;
  resolution: number;
  /** Expenditure before the first build action (person-days). */
  first_build: number;
  /** Future-work confidence before the first build action. */
  first_CF: number;
  /** Discovered questions concerning existing and future work, respectively. */
  questions_I: number;
  questions_F: number;
  /** Final confidence in existing and future work. */
  CI: number;
  CF: number;
  /** Mean confidence over the simulated period. */
  mean_CI: number;
  mean_CF: number;
  /** Time-integrated confidence shortfall weighted by understood scope. */
  gap_I: number;
  gap_F: number;
  forecasts: Forecast[];
  checkpoints?: ResearchCheckpoint[];
  events?: Event[];
  story_resolutions?: StoryResolution[];
  stories_completed: number;
  stories_cancelled: number;
  stories_added: number;
  /** Implementation built during this simulation (work units). */
  building_units: number;
  [metricName: string]:
      number | Forecast[] | ResearchCheckpoint[] | Event[] |
      StoryResolution[] | undefined;
}

/** Optional execution controls and observation callbacks for a simulation. */
export interface Options {
  /** @deprecated Omit; decisions now use direct marginal economic value. */
  timingAnalytic?: boolean | 'resolution-aware' | 'repeated';
  /**
   * @deprecated Omit unless the legacy timing counters are needed.
   * This option no longer performs lookahead or samples candidate actions.
   */
  timingLookahead?: {
    samples: number;
    maxStories: number;
  };
  /** Internal counterfactual first action, not a production timing policy. */
  timingFirstAction?: {
    review?: {
      /** Detection channel. */
      j: number;
      /** Active detection effort (person-days). */
      x: number;
    };
    /** Index of the known need to resolve first. */
    resolve?: number;
    /** Implementation units to build before allowing voluntary actions. */
    deferBuild?: number;
  };
  /** Include recorded events in the returned result. */
  trace?: boolean;
  onEvent?: (event: Event) => void;
  snapshot?: Snapshot;
  /** Maximum allowable expenditure (person-days). */
  budget?: number;
  /** Receives the incomplete result when the simulation hits a run limit. */
  onPartial?: (result: Result, reason: string) => void;
  /** Expenditure thresholds (person-days) for recording observations. */
  checkpoints?: number[];
  /** Number of forecast simulations to run at each checkpoint. */
  branches?: number;
  /** Receives sorted expenditure and elapsed-day forecast samples. */
  onForecastSamples?: (
      checkpoint: number,
      expenditure: number,
      effortSamples: number[],
      elapsedDays?: number,
      daySamples?: number[],
  ) => void;
}
