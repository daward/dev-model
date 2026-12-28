import type {Config} from './config.js';
import type {
  SimulationOptions,
  SimulationResult,
  ResearchCheckpoint,
  Event,
  ExpenditureSummary,
  ImplementationSummary,
  ConfidenceSummary,
  AlignmentNeedsSummary,
  DeliveryAudit,
  ReleaseSummary,
  ReviewSummary,
  ActualImplementation,
  TimingSummary,
  StoryResolution,
} from './types.js';
import {sum} from './common.js';
import {Channel} from './types.js';

interface ActualState {
  actualScope: number;
  actualRemainingWork: number;
  actual_useful_work?: number;
  actual_unnecessary_work?: number;
}
interface ResultState {
  acceptedWork: number;
  understoodScope: number;
  budget: number;
  expenditure: number;
  elapsed: number;
  startElapsed: number;
  startingExpenditure: number;
  reviewEffort: number;
  idleDays: number;
  reviewedBatches: number;
  peakPending: number;
  pendingArea: number;
  invalidatedWorkUnits: number;
  scopeCorrectionUnits: number;
  buildingEffort: number;
  existingDetectionEffort: number;
  futureDetectionEffort: number;
  resolutionEffort: number;
  builtUnits: number;
  initialIdentified: number;
  examinationPeriods: number;
  timingDecisions: number;
  timingDeferrals: number;
  startingScope: number;
  reviewRequired: boolean;
  scheduled: boolean;
  detectionEffortByChannel: number[];
  discoveryCounts: number[];
  hiddenNeeds: number[];
  confidenceIntegral: number[];
  confidenceGapIntegral: number[];
  checkpointTargets: number[];
  firstBuild: number | undefined;
  confidenceAtFirstBuild: number | undefined;
  firstImplementationEffort: number | undefined;
  firstImplementationDay: number | undefined;
  existingConfidenceAtFirstImplementation: number | undefined;
  futureConfidenceAtFirstImplementation: number | undefined;
  pendingWork: number;
  implementation: {
    count: number;
    added: number;
    completed: number;
    cancelled: number;
    resolved: StoryResolution[];
  };
  pendingReviewCount: number;
  openQuestions: number;
  audit?: DeliveryAudit;
  actual?: {
    initial: ActualState;
    current: ActualState;
  };
  checkpoints: ResearchCheckpoint[];
  events: Event[];
}
function summarizeExpenditure(state: ResultState): ExpenditureSummary {
  const {audit} = state;
  const detection = state.detectionEffortByChannel;
  return {
    total: state.expenditure,
    limit: state.budget,
    building: state.buildingEffort,
    resolution: state.resolutionEffort,
    existingDetection: state.existingDetectionEffort,
    futureDetection: state.futureDetectionEffort,
    existingWhatDetection: detection[Channel.ExistingWhat],
    futureWhatDetection: detection[Channel.FutureWhat],
    existingHowDetection: detection[Channel.ExistingHow],
    futureHowDetection: detection[Channel.FutureHow],
    beforeFirstBuild: state.firstBuild ?? 0,
    ...(state.actual && audit ? {
      includingRemainingBuild: state.expenditure + audit.repairEffort,
    } : {}),
  };
}

function summarizeActualImplementation(
  configuration: Config,
  state: ResultState,
): ActualImplementation | undefined {
  if (!state.actual) {
    return undefined;
  }
  const {initial, current: actual} = state.actual;
  const {audit} = state;
  const result: ActualImplementation = {
    scope: actual.actualScope,
    remainingWork: actual.actualRemainingWork,
    initialScope: initial.actualScope,
    initialRemainingWork: initial.actualRemainingWork,
    ...(actual.actual_useful_work === undefined ? {} : {
      usefulWork: actual.actual_useful_work,
    }),
    ...(actual.actual_unnecessary_work === undefined ? {} : {
      unnecessaryWork: actual.actual_unnecessary_work,
    }),
  };
  // Audit estimates latent incorrect work once; there is no latent scope to add.
  if (audit) {
    const usefulWork = configuration.T0 - audit.combined.repair;
    const unnecessaryWork = Math.max(0, state.acceptedWork - usefulWork);
    result.remainingWork = audit.combined.repair;
    result.usefulWork = usefulWork;
    result.unnecessaryWork = unnecessaryWork;
    result.wasteUnits = state.invalidatedWorkUnits + unnecessaryWork;
    result.completionFraction = configuration.T0 > 0
      ? usefulWork / configuration.T0
      : 1;
  }
  return result;
}

function summarizeImplementation(
  configuration: Config,
  state: ResultState,
  trace: boolean,
): ImplementationSummary {
  const actual = summarizeActualImplementation(configuration, state);
  return {
    acceptedWork: state.acceptedWork,
    understoodScope: state.understoodScope,
    builtUnits: state.builtUnits,
    invalidatedWork: state.invalidatedWorkUnits,
    scopeCorrection: state.scopeCorrectionUnits,
    storiesCompleted: state.implementation.completed,
    storiesCancelled: state.implementation.cancelled,
    storiesAdded: state.implementation.added,
    ...(actual ? {initialUnderstoodScope: state.startingScope, actual} : {}),
    ...(trace ? {resolvedStories: state.implementation.resolved} : {}),
  };
}

function summarizeConfidence(
  configuration: Config,
  state: ResultState,
): ConfidenceSummary {
  const hiddenNeeds = state.hiddenNeeds;
  const elapsed = state.reviewRequired
    ? state.elapsed - state.startElapsed
    : (state.expenditure - state.startingExpenditure) / configuration.R;
  const existing = Math.exp(-(
    hiddenNeeds[Channel.ExistingWhat] + hiddenNeeds[Channel.ExistingHow]));
  const future = Math.exp(-(
    hiddenNeeds[Channel.FutureWhat] + hiddenNeeds[Channel.FutureHow]));
  return {
    existing,
    future,
    existingWhat: Math.exp(-hiddenNeeds[Channel.ExistingWhat]),
    existingHow: Math.exp(-hiddenNeeds[Channel.ExistingHow]),
    futureWhat: Math.exp(-hiddenNeeds[Channel.FutureWhat]),
    futureHow: Math.exp(-hiddenNeeds[Channel.FutureHow]),
    meanExisting: state.elapsed > state.startElapsed
      ? state.confidenceIntegral[0] / elapsed
      : 1,
    meanFuture: state.elapsed > state.startElapsed
      ? state.confidenceIntegral[1] / elapsed
      : 1,
    existingGap: state.confidenceGapIntegral[0],
    futureGap: state.confidenceGapIntegral[1],
    futureBeforeFirstBuild: state.confidenceAtFirstBuild ?? future,
  };
}

function summarizeAlignmentNeeds(state: ResultState): AlignmentNeedsSummary {
  const discoveries = state.discoveryCounts;
  const implementationOpen =
      state.implementation.count + state.pendingReviewCount;
  return {
    identified: state.initialIdentified + state.implementation.added + sum(discoveries),
    open: implementationOpen + state.openQuestions,
    implementationIdentified: state.implementation.added,
    implementationOpen,
    openQuestions: state.openQuestions,
    existingQuestions: discoveries[Channel.ExistingWhat] +
        discoveries[Channel.CodeReview] + discoveries[Channel.ExistingHow],
    futureQuestions: discoveries[Channel.FutureWhat] +
        discoveries[Channel.FutureHow],
    codeReviewQuestions: discoveries[Channel.CodeReview],
    existingWhat: discoveries[Channel.ExistingWhat],
    futureWhat: discoveries[Channel.FutureWhat],
    existingHow: discoveries[Channel.ExistingHow],
    futureHow: discoveries[Channel.FutureHow],
  };
}

function summarizeRelease(
  configuration: Config,
  state: ResultState,
): ReleaseSummary | undefined {
  if (state.firstImplementationEffort === undefined) {
    return undefined;
  }
  const panicEffort = state.expenditure - state.firstImplementationEffort;
  return {
    implementationEffort: state.firstImplementationEffort,
    implementationDay: state.firstImplementationDay!,
    existingConfidenceAtImplementation:
        state.existingConfidenceAtFirstImplementation!,
    futureConfidenceAtImplementation:
        state.futureConfidenceAtFirstImplementation!,
    panicEffort,
    panicPercentage: 100 * panicEffort / (configuration.T0 / configuration.kB),
    panicDays: state.elapsed - state.firstImplementationDay!,
  };
}

function summarizeReviews(state: ResultState): ReviewSummary {
  return {
    effort: state.reviewEffort,
    idleDays: state.idleDays,
    batches: state.reviewedBatches,
    peakPending: state.peakPending,
    meanPending: state.pendingArea /
        Math.max(1e-12, state.elapsed - state.startElapsed),
    pendingWork: state.pendingWork,
  };
}

/** Build the simulation outcome from the final observed state. */
export function assembleResult(
  configuration: Config,
  options: SimulationOptions,
  state: ResultState,
): SimulationResult {
  const {audit} = state;
  const release = summarizeRelease(configuration, state);
  const timing: TimingSummary | undefined =
      state.scheduled || options.timingLookahead ? {
        ...(state.scheduled ? {examinationPeriods: state.examinationPeriods} : {}),
        ...(options.timingLookahead ? {
          decisions: state.timingDecisions,
          deferrals: state.timingDeferrals,
        } : {}),
      } : undefined;
  return {
    days: state.reviewRequired
      ? state.elapsed
      : state.expenditure / configuration.R,
    expenditure: summarizeExpenditure(state),
    implementation: summarizeImplementation(
      configuration, state, options.trace ?? false),
    confidence: summarizeConfidence(configuration, state),
    alignmentNeeds: summarizeAlignmentNeeds(state),
    ...(audit ? {audit} : {}),
    ...(release ? {release} : {}),
    ...(state.reviewRequired ? {reviews: summarizeReviews(state)} : {}),
    ...(timing ? {timing} : {}),
    ...(state.checkpointTargets.length ? {
      checkpoints: state.checkpoints.slice(),
    } : {}),
    ...(options.trace ? {events: state.events} : {}),
  };
}
