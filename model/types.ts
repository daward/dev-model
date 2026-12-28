import type {BuildQueue, StoryResolution} from './build-queue.js';
import type {AlignmentNeed, ExaminationPolicyState} from './config.js';

/** Implementation awaiting mandatory review before it can be accepted. */
export interface PendingReview {
  /** Implementation awaiting review, in work units. */
  workUnits: number;
  /** Earliest elapsed day on which the review can occur. */
  readyDay: number;
  /** Feedback opportunities accumulated during implementation. */
  feedbackOpportunities: number;
  /** If omitted, complexity is estimated from the review's scope. */
  requirementsComplexity?: number;
  codeComplexity?: number;
}

/**
 * State from which a simulation can resume, independent of the format
 * used by external APIs or saved data.
 */
export interface Snapshot {
  pendingReviews?: PendingReview[];
  /** Implementation completed but not yet submitted for review. */
  unsubmittedWork?: number;
  /** Feedback opportunities not yet submitted for review. */
  unsubmittedReviewOpportunities?: number;
  /** Elapsed calendar days, including time waiting for reviews. */
  elapsedDays?: number;
  /** Accepted implementation (work units). */
  acceptedWork: number;
  /** Understood scope (work units). */
  understoodScope: number;
  /** Expected hidden alignment needs, indexed by detection channel. */
  hiddenNeeds: number[];
  /** Expenditure (person-days). */
  expenditure: number;
  /** Discovered alignment needs still awaiting resolution. */
  knownNeeds: AlignmentNeed[];
  /** All implementation units built, including work later invalidated. */
  totalBuiltUnits: number;
  /** Next whole implementation unit at which to draw feedback. */
  nextBuildUnit: number;
  queue?: BuildQueue;
  /** Building-rate multiplier carried over from a partially built unit. */
  carriedBuildRate?: number | null;
  examinationPolicyState?: ExaminationPolicyState;
}

/** Observed state when expenditure first reaches a requested threshold. */
export interface ResearchCheckpoint {
  /** Requested expenditure threshold (person-days). */
  checkpoint: number;
  /** Actual expenditure when the checkpoint was reached (person-days). */
  expenditure: number;
  /** Building expenditure (person-days). */
  buildingEffort: number;
  /** Existing-work detection expenditure (person-days). */
  existingDetectionEffort: number;
  /** Future-work detection expenditure (person-days). */
  futureDetectionEffort: number;
  /** Resolution expenditure (person-days). */
  resolutionEffort: number;
  reviewEffort: number;
  /** Accepted implementation (work units). */
  acceptedWork: number;
  /** Understood scope (work units). */
  understoodScope: number;
  /** Implementation awaiting review (work units). */
  pendingWork: number;
  actualScope?: number;
  actualRemainingWork?: number;
}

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

/** State recorded after a simulation action, plus action-specific details. */
export interface Event {
  action: string;
  /** Cumulative expenditure (person-days). */
  expenditure: number;
  /** Accepted implementation (work units). */
  acceptedWork: number;
  /** Understood scope (work units). */
  understoodScope: number;
  /** Confidence in existing and future work, respectively. */
  existingConfidence: number;
  futureConfidence: number;
  [eventField: string]: number | string;
}

/**
 * Simulation outcome with optional metrics for the selected world and policies.
 * Report and research serializers translate these fields at their boundaries.
 */
export interface Result {
  /** Accepted implementation and understood scope (work units). */
  acceptedWork: number;
  understoodScope: number;
  /** Total expenditure (person-days). */
  effort: number;
  /** Elapsed time (days). */
  days: number;
  /** Invalidated implementation (work units). */
  invalidatedWork: number;
  /** Net correction to understood scope (work units). */
  scopeCorrection: number;
  /** Building, detection and resolution expenditure (person-days). */
  buildingEffort: number;
  existingDetectionEffort: number;
  futureDetectionEffort: number;
  resolutionEffort: number;
  /** Expenditure before the first build action (person-days). */
  firstBuildEffort: number;
  /** Future-work confidence before the first build action. */
  futureConfidenceAtFirstBuild: number;
  /** Discovered questions concerning existing and future work, respectively. */
  existingQuestions: number;
  futureQuestions: number;
  /** Final confidence in existing and future work. */
  existingConfidence: number;
  futureConfidence: number;
  /** Mean confidence over the simulated period. */
  meanExistingConfidence: number;
  meanFutureConfidence: number;
  /** Time-integrated confidence shortfall weighted by understood scope. */
  existingConfidenceGap: number;
  futureConfidenceGap: number;
  forecasts: Forecast[];
  checkpoints?: ResearchCheckpoint[];
  events?: Event[];
  resolvedStories?: StoryResolution[];
  storiesCompleted: number;
  storiesCancelled: number;
  storiesAdded: number;
  /** Implementation built during this simulation (work units). */
  builtUnits: number;
  /** Maximum expenditure allowed by the simulation (person-days). */
  expenditure_limit: number;
  /** Detection expenditure by channel (person-days). */
  examination_existing_what: number;
  examination_future_what: number;
  examination_existing_how: number;
  examination_future_how: number;
  /** Discovered alignment needs by channel. */
  discoveries_existing_what: number;
  discoveries_future_what: number;
  discoveries_existing_how: number;
  discoveries_future_how: number;
  codeReviewQuestions: number;
  /** Final confidence by detection channel. */
  existingWhatConfidence: number;
  existingHowConfidence: number;
  futureWhatConfidence: number;
  futureHowConfidence: number;

  // Review accounting is present only when mandatory review is enabled.
  reviewEffort?: number;
  idle_days?: number;
  reviewed_batches?: number;
  peak_pending?: number;
  mean_pending?: number;
  pending_investment?: number;

  /** Number of discovered needs still unresolved. */
  open_questions: number;
  // Delivery audit metrics are absent if the simulation does not complete.
  /** Probability that at least one known need has a consequence. */
  known_U?: number;
  latent_questions?: number;
  known_bugs?: number;
  known_changes?: number;
  known_invalidated?: number;
  known_scope_added?: number;
  known_scope_removed?: number;
  known_repair?: number;
  known_surplus?: number;
  latent_bugs?: number;
  latent_changes?: number;
  latent_invalidated?: number;
  latent_scope_added?: number;
  latent_scope_removed?: number;
  latent_repair?: number;
  latent_surplus?: number;
  qa_bugs?: number;
  qa_changes?: number;
  qa_invalidated?: number;
  qa_scope_added?: number;
  qa_scope_removed?: number;
  qa_repair?: number;
  qa_surplus?: number;
  qa_build_effort?: number;

  // Release panic is measured only once implementation first finishes.
  first_implementation_effort?: number;
  first_implementation_day?: number;
  first_implementation_CI?: number;
  first_implementation_CF?: number;
  release_panic_effort?: number;
  release_panic_pct?: number;
  release_panic_days?: number;

  alignment_needs_identified: number;
  alignment_needs_open: number;
  implementation_needs_identified: number;
  implementation_needs_open: number;
  examination_periods?: number;
  timing_decisions?: number;
  timing_deferrals?: number;

  // Scope and delivery accounting depend on the selected world model.
  actualScope?: number;
  actualRemainingWork?: number;
  initial_actual_scope?: number;
  initial_actual_remaining_work?: number;
  initial_understood_scope?: number;
  actual_useful_work?: number;
  actual_unnecessary_work?: number;
  total_building_waste_units?: number;
  actual_completion_fraction?: number;
  delivery_plus_remaining_build_effort?: number;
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
      channel: number;
      /** Active detection effort (person-days). */
      activeEffort: number;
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
