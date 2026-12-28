import type {Config} from './config.js';
import type {
  SimulationOptions,
  SimulationResult,
  PendingReview,
  ResearchCheckpoint,
  Event,
  ExpenditureSummary,
  ImplementationSummary,
  ConfidenceSummary,
  AlignmentNeedsSummary,
  ConsequenceSummary,
  DeliveryAudit,
  ReleaseSummary,
  ReviewSummary,
  ActualImplementation,
  TimingSummary,
  StoryResolution,
} from './types.js';
import {sum} from './common.js';
import {Channel, detectionChannels} from './types.js';
import {Streams, seedOf} from './random.js';
import {createNeedFactory, questionStatistics} from './alignment-needs/index.js';
import type {AlignmentNeed} from './types.js';
import {ReleasePolicy} from './release/index.js';
import {createDetectionChannels} from './detection/index.js';

/** Audit delivery quality using the observed needs and sampled latent needs. */
export function deliveryQuality(
  configuration: Config,
  acceptedWork: number,
  understoodScope: number,
  hiddenNeeds: number[],
  knownNeeds: readonly AlignmentNeed[],
  seed: number,
): DeliveryAudit {
  const audit = new Streams(seedOf(seed, 104729, 987654321));
  const factory = createNeedFactory(configuration, seed, {
    releasePolicy: new ReleasePolicy(configuration),
    channels: createDetectionChannels(configuration),
  });
  const latentNeeds: AlignmentNeed[] = [];
  for (const channel of detectionChannels) {
    for (let k = audit.poisson(hiddenNeeds[channel]); k > 0; k--) {
      latentNeeds.push(factory.discoverQuestion(channel, audit.q, {
        exposedWork: acceptedWork, understoodScope,
      }));
    }
  }
  function evaluate(items: readonly AlignmentNeed[]): ConsequenceSummary {
    let validWork = acceptedWork;
    let scope = configuration.world_model === 'fixed_scope'
      ? configuration.T0
      : understoodScope;
    let missing = 0;
    let removed = 0;
    let bugs = 0;
    let changes = 0;
    for (const need of items) {
      const resolution = need.resolve({exposedWork: validWork, understoodScope: scope});
      const {scopeCorrection, implementationInvalidated: loss} = resolution;
      validWork -= loss;
      if (configuration.world_model !== 'fixed_scope') {
        scope += Math.max(-scope, scopeCorrection);
        missing += Math.max(0, scopeCorrection);
        removed += Math.max(0, -scopeCorrection);
      }
      bugs += Number((configuration.world_model !== 'fixed_scope'
        && scopeCorrection > 0)
        || loss > 0);
      changes += Number((configuration.world_model !== 'fixed_scope'
        && scopeCorrection !== 0)
        || loss > 0);
    }
    return {
      bugs,
      changes,
      invalidatedWork: acceptedWork - validWork,
      scopeAdded: missing,
      scopeRemoved: removed,
      repair: Math.max(0, scope - validWork),
      surplus: Math.max(0, validWork - scope),
    };
  }
  const known = evaluate(knownNeeds);
  const latent = evaluate(latentNeeds);
  const combined = evaluate([...knownNeeds, ...latentNeeds]);

  return {
    known,
    latent,
    combined,
    knownConsequenceProbability: 1
      - knownNeeds.reduce(
        (confidence, need) => {
          const {consequenceProbability: probability} =
              questionStatistics(configuration, need.channel);
          return confidence * (1 - probability);
        },
        1
      ),
    latentQuestions: latentNeeds.length,
    repairEffort: combined.repair / configuration.kB,
  };
}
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
  trackActualScope: boolean;
  fixedScope: boolean;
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
  pendingWork: () => number;
  implementation: {
    count: number;
    added: number;
    completed: number;
    cancelled: number;
    resolved: StoryResolution[];
  };
  pendingReviews: PendingReview[];
  knownNeeds: readonly AlignmentNeed[];
  actualState: () => ActualState;
  initialActual: ActualState | undefined;
  checkpoints: ResearchCheckpoint[];
  events: Event[];
}
function summarizeExpenditure(
  state: ResultState,
  audit: DeliveryAudit | undefined,
): ExpenditureSummary {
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
    ...(state.fixedScope && audit ? {
      includingRemainingBuild: state.expenditure + audit.repairEffort,
    } : {}),
  };
}

function summarizeActualImplementation(
  configuration: Config,
  state: ResultState,
  audit: DeliveryAudit | undefined,
): ActualImplementation {
  const actual = state.actualState();
  const result: ActualImplementation = {
    scope: actual.actualScope,
    remainingWork: actual.actualRemainingWork,
    initialScope: state.initialActual!.actualScope,
    initialRemainingWork: state.initialActual!.actualRemainingWork,
    ...(actual.actual_useful_work === undefined ? {} : {
      usefulWork: actual.actual_useful_work,
    }),
    ...(actual.actual_unnecessary_work === undefined ? {} : {
      unnecessaryWork: actual.actual_unnecessary_work,
    }),
  };
  // Audit estimates latent incorrect work once; there is no latent scope to add.
  if (state.fixedScope && audit) {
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
  audit: DeliveryAudit | undefined,
  trace: boolean,
): ImplementationSummary {
  return {
    acceptedWork: state.acceptedWork,
    understoodScope: state.understoodScope,
    builtUnits: state.builtUnits,
    invalidatedWork: state.invalidatedWorkUnits,
    scopeCorrection: state.scopeCorrectionUnits,
    storiesCompleted: state.implementation.completed,
    storiesCancelled: state.implementation.cancelled,
    storiesAdded: state.implementation.added,
    ...(state.fixedScope ? {initialUnderstoodScope: state.startingScope} : {}),
    ...(state.trackActualScope ? {
      actual: summarizeActualImplementation(configuration, state, audit),
    } : {}),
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
      state.implementation.count + state.pendingReviews.length;
  return {
    identified: state.initialIdentified + state.implementation.added + sum(discoveries),
    open: implementationOpen + state.knownNeeds.length,
    implementationIdentified: state.implementation.added,
    implementationOpen,
    openQuestions: state.knownNeeds.length,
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
    pendingWork: state.pendingWork(),
  };
}

/** Build the simulation outcome from the final observed state. */
export function assembleResult(
  configuration: Config,
  seed: number,
  options: SimulationOptions,
  complete: boolean,
  state: ResultState,
): SimulationResult {
  const audit = complete ? deliveryQuality(
    configuration,
    state.acceptedWork,
    state.understoodScope,
    state.hiddenNeeds,
    state.knownNeeds,
    seed,
  ) : undefined;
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
    expenditure: summarizeExpenditure(state, audit),
    implementation: summarizeImplementation(
      configuration, state, audit, options.trace ?? false),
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
