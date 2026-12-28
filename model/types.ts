import type {BuildQueue} from './build-queue.js';
import type {StoryResolution} from './build-queue.js';
import type {ExaminationPolicyState} from './config.js';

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

/** Serialized question data. Only the snapshot boundary needs these fields. */
export interface QuestionSnapshot {
  channel: number;
  resolutionWork: number;
  scopeCorrection: number;
  severity: number;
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
  knownNeeds: QuestionSnapshot[];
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

/** Cumulative expenditure by activity, in person-days. */
export interface ExpenditureSummary {
  total: number;
  limit: number;
  building: number;
  resolution: number;
  existingDetection: number;
  futureDetection: number;
  existingWhatDetection: number;
  futureWhatDetection: number;
  existingHowDetection: number;
  futureHowDetection: number;
  /** Expenditure before the first build action. */
  beforeFirstBuild: number;
  /** Delivery expenditure plus the audited cost of remaining work. */
  includingRemainingBuild?: number;
}

/** True scope and useful implementation accounting, in work units. */
export interface ActualImplementation {
  scope: number;
  remainingWork: number;
  initialScope: number;
  initialRemainingWork: number;
  usefulWork?: number;
  unnecessaryWork?: number;
  wasteUnits?: number;
  completionFraction?: number;
}

/** Implementation as understood by the team, and actual work when tracked. */
export interface ImplementationSummary {
  acceptedWork: number;
  understoodScope: number;
  initialUnderstoodScope?: number;
  builtUnits: number;
  invalidatedWork: number;
  scopeCorrection: number;
  storiesCompleted: number;
  storiesCancelled: number;
  storiesAdded: number;
  resolvedStories?: StoryResolution[];
  actual?: ActualImplementation;
}

/** Final and time-averaged confidence in existing and future work. */
export interface ConfidenceSummary {
  existing: number;
  future: number;
  existingWhat: number;
  existingHow: number;
  futureWhat: number;
  futureHow: number;
  meanExisting: number;
  meanFuture: number;
  /** Time-integrated confidence shortfall weighted by understood scope. */
  existingGap: number;
  futureGap: number;
  futureBeforeFirstBuild: number;
}

/** Counts of alignment and implementation needs, including discoveries. */
export interface AlignmentNeedsSummary {
  identified: number;
  open: number;
  implementationIdentified: number;
  implementationOpen: number;
  openQuestions: number;
  existingQuestions: number;
  futureQuestions: number;
  codeReviewQuestions: number;
  existingWhat: number;
  futureWhat: number;
  existingHow: number;
  futureHow: number;
}

/** Consequences of a set of alignment needs at delivery. */
export interface ConsequenceSummary {
  bugs: number;
  changes: number;
  invalidatedWork: number;
  scopeAdded: number;
  scopeRemoved: number;
  /** Remaining implementation required to repair delivery (work units). */
  repair: number;
  /** Excess implementation (work units). */
  surplus: number;
}

/** Consequences of observed and sampled latent needs after delivery. */
export interface DeliveryAudit {
  known: ConsequenceSummary;
  latent: ConsequenceSummary;
  combined: ConsequenceSummary;
  /** Probability that at least one known need has a consequence. */
  knownConsequenceProbability: number;
  latentQuestions: number;
  /** Expenditure required to build the remaining audited work. */
  repairEffort: number;
}

/** Implementation completion and expenditure incurred after that point. */
export interface ReleaseSummary {
  implementationEffort: number;
  implementationDay: number;
  existingConfidenceAtImplementation: number;
  futureConfidenceAtImplementation: number;
  panicEffort: number;
  panicPercentage: number;
  panicDays: number;
}

/** Mandatory review activity, pending implementation and waiting time. */
export interface ReviewSummary {
  effort: number;
  idleDays: number;
  batches: number;
  peakPending: number;
  meanPending: number;
  pendingWork: number;
}

/** Diagnostic counts for scheduled examination and legacy timing probes. */
export interface TimingSummary {
  examinationPeriods?: number;
  decisions?: number;
  deferrals?: number;
}

/** Simulation outcome, grouped by the model concepts it measures. */
export interface Result {
  /** Elapsed time in days, including waiting for mandatory reviews. */
  days: number;
  expenditure: ExpenditureSummary;
  implementation: ImplementationSummary;
  confidence: ConfidenceSummary;
  alignmentNeeds: AlignmentNeedsSummary;
  audit?: DeliveryAudit;
  release?: ReleaseSummary;
  reviews?: ReviewSummary;
  timing?: TimingSummary;
  forecasts: Forecast[];
  checkpoints?: ResearchCheckpoint[];
  events?: Event[];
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
