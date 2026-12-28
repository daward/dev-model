import type { Config, AlignmentNeed } from './config.js';
import type {
  Options,
  Result,
  Forecast,
  PendingReview,
  ResearchCheckpoint,
  Event
} from './types.js';
import type { BuildQueue } from './build-queue.js';
import { sum } from './common.js';
import { Channel, confidence, ids, invalidatedWork } from './economics.js';
import { prior, Streams, seedOf, draw } from './random.js';
/** Audit delivery quality using the observed needs and sampled latent needs. */
export function deliveryQuality(
  configuration: Config,
  acceptedWork: number,
  understoodScope: number,
  hiddenNeeds: number[],
  knownNeeds: AlignmentNeed[],
  seed: number,
) {
  const audit = new Streams(seedOf(seed, 104729, 987654321));
  const latentNeeds: AlignmentNeed[] = [];
  for (const channel of ids) {
    for (let k = audit.poisson(hiddenNeeds[channel]); k > 0; k--) {
      latentNeeds.push(draw(configuration, channel, audit.q));
    }
  }
  function evaluate(items: AlignmentNeed[]) {
    let validWork = acceptedWork;
    let scope = configuration.world_model === 'fixed_scope'
      ? configuration.T0
      : understoodScope;
    let missing = 0;
    let removed = 0;
    let bugs = 0;
    let changes = 0;
    for (const {channel, scopeCorrection, severity} of items) {
      const loss = invalidatedWork(configuration, channel, validWork, severity);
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
      invalidated: acceptedWork - validWork,
      scope_added: missing,
      scope_removed: removed,
      repair: Math.max(0, scope - validWork),
      surplus: Math.max(0, validWork - scope)
    };
  }
  const quality: Record<string, number> = {
    open_questions: knownNeeds.length,
    known_U: 1
      - knownNeeds.reduce(
        (confidence, need) => {
          const [probability] = prior(configuration, need.channel);
          return confidence * (1 - probability);
        },
        1
      ),
    latent_questions: latentNeeds.length
  };
  for (const {name, items} of [
    {name: 'known', items: knownNeeds},
    {name: 'latent', items: latentNeeds},
    {name: 'qa', items: [...knownNeeds, ...latentNeeds]},
  ]) {
    for (const [k, v] of Object.entries(evaluate(items))) {
      quality[name + '_' + k] = v;
    }
  }
  quality.qa_build_effort = quality.qa_repair / configuration.kB;
  return quality;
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
  forecasts: Forecast[];
  queue: BuildQueue;
  pendingReviews: PendingReview[];
  knownNeeds: AlignmentNeed[];
  actualState: () => ActualState;
  initialActual: ActualState | undefined;
  checkpoints: ResearchCheckpoint[];
  events: Event[];
}
export function assembleResult(
  configuration: Config,
  seed: number,
  options: Options,
  complete: boolean,
  state: ResultState
): Result {
  const {
    acceptedWork,
    understoodScope,
    budget,
    detectionEffortByChannel,
    discoveryCounts,
    expenditure,
    elapsed,
    startElapsed,
    startingExpenditure,
    reviewRequired,
    reviewEffort,
    idleDays,
    reviewedBatches,
    peakPending,
    pendingArea,
    pendingWork,
    invalidatedWorkUnits,
    scopeCorrectionUnits,
    buildingEffort,
    existingDetectionEffort,
    futureDetectionEffort,
    resolutionEffort,
    firstBuild,
    confidenceAtFirstBuild,
    hiddenNeeds,
    confidenceIntegral,
    confidenceGapIntegral,
    forecasts,
    queue,
    builtUnits,
    firstImplementationEffort,
    firstImplementationDay,
    existingConfidenceAtFirstImplementation,
    futureConfidenceAtFirstImplementation,
    initialIdentified,
    pendingReviews,
    knownNeeds,
    scheduled,
    examinationPeriods,
    timingDecisions,
    timingDeferrals,
    trackActualScope,
    actualState,
    initialActual,
    fixedScope,
    startingScope,
    checkpointTargets,
    checkpoints,
    events
  } = state;
  const result: Result = {
    acceptedWork: acceptedWork,
    understoodScope: understoodScope,
    expenditure_limit: budget,
    examination_existing_what: detectionEffortByChannel[Channel.ExistingWhat],
    examination_future_what: detectionEffortByChannel[Channel.FutureWhat],
    examination_existing_how: detectionEffortByChannel[Channel.ExistingHow],
    examination_future_how: detectionEffortByChannel[Channel.FutureHow],
    discoveries_existing_what: discoveryCounts[Channel.ExistingWhat],
    discoveries_future_what: discoveryCounts[Channel.FutureWhat],
    discoveries_existing_how: discoveryCounts[Channel.ExistingHow],
    discoveries_future_how: discoveryCounts[Channel.FutureHow],
    effort: expenditure,
    days: reviewRequired ? elapsed : expenditure / configuration.R,
    ...(reviewRequired ? {
      reviewEffort,
      idle_days: idleDays,
      reviewed_batches: reviewedBatches,
      peak_pending: peakPending,
      mean_pending: pendingArea / Math.max(1e-12, elapsed - startElapsed),
      pending_investment: pendingWork()
    } : {}),
    invalidatedWork: invalidatedWorkUnits,
    scopeCorrection: scopeCorrectionUnits,
    buildingEffort,
    existingDetectionEffort,
    futureDetectionEffort,
    resolutionEffort,
    firstBuildEffort: firstBuild ?? 0,
    futureConfidenceAtFirstBuild: confidenceAtFirstBuild
      ?? confidence(hiddenNeeds, Channel.FutureWhat),
    existingQuestions: discoveryCounts[Channel.ExistingWhat]
      + discoveryCounts[Channel.CodeReview]
      + discoveryCounts[Channel.ExistingHow],
    codeReviewQuestions: discoveryCounts[Channel.CodeReview],
    futureQuestions: discoveryCounts[Channel.FutureWhat]
      + discoveryCounts[Channel.FutureHow],
    existingConfidence: confidence(hiddenNeeds, Channel.ExistingWhat),
    futureConfidence: confidence(hiddenNeeds, Channel.FutureWhat),
    existingWhatConfidence: Math.exp(-hiddenNeeds[Channel.ExistingWhat]),
    existingHowConfidence: Math.exp(-hiddenNeeds[Channel.ExistingHow]),
    futureWhatConfidence: Math.exp(-hiddenNeeds[Channel.FutureWhat]),
    futureHowConfidence: Math.exp(-hiddenNeeds[Channel.FutureHow]),
    meanExistingConfidence: elapsed > startElapsed
      ? confidenceIntegral[0]
      / (reviewRequired
        ? elapsed - startElapsed
        : (expenditure - startingExpenditure) / configuration.R)
      : 1,
    meanFutureConfidence: elapsed > startElapsed
      ? confidenceIntegral[1]
      / (reviewRequired
        ? elapsed - startElapsed
        : (expenditure - startingExpenditure) / configuration.R)
      : 1,
    existingConfidenceGap: confidenceGapIntegral[0],
    futureConfidenceGap: confidenceGapIntegral[1],
    forecasts,
    ...(complete
      ? deliveryQuality(
        configuration,
        acceptedWork,
        understoodScope,
        hiddenNeeds,
        knownNeeds,
        seed
      )
      : { open_questions: knownNeeds.length }),
    storiesCompleted: queue.completed,
    storiesCancelled: queue.cancelled,
    storiesAdded: queue.added,
    builtUnits,
    ...(firstImplementationEffort === undefined ? {} : {
      first_implementation_effort: firstImplementationEffort,
      first_implementation_day: firstImplementationDay,
      first_implementation_CI: existingConfidenceAtFirstImplementation,
      first_implementation_CF: futureConfidenceAtFirstImplementation,
      release_panic_effort: expenditure - firstImplementationEffort,
      release_panic_pct: 100 * (expenditure - firstImplementationEffort)
        / (configuration.T0 / configuration.kB),
      release_panic_days: elapsed - firstImplementationDay!
    })
  };
  Object.assign(
    result,
    {
      alignment_needs_identified: initialIdentified + queue.added + sum(discoveryCounts),
      alignment_needs_open: queue.items.length + pendingReviews.length + knownNeeds.length,
      implementation_needs_identified: queue.added,
      implementation_needs_open: queue.items.length + pendingReviews.length
    }
  );
  if (scheduled) {
    result.examination_periods = examinationPeriods;
  }
  if (options.timingLookahead) {
    result.timing_decisions = timingDecisions;
    result.timing_deferrals = timingDeferrals;
  }
  if (trackActualScope) {
    Object.assign(
      result,
      actualState(),
      {
        initial_actual_scope: initialActual!.actualScope,
        initial_actual_remaining_work: initialActual!.actualRemainingWork
      }
    );
  }
  if (fixedScope) {
    result.initial_understood_scope = startingScope;
    // Audit estimates latent incorrect work once; there is no latent scope to add.
    if (complete) {
      const remaining = Number(result.qa_repair);
      result.actualRemainingWork = remaining;
      result.actual_useful_work = configuration.T0 - remaining;
      result.actual_unnecessary_work = Math.max(
        0,
        acceptedWork - Number(result.actual_useful_work)
      );
      result.total_building_waste_units = invalidatedWorkUnits + Number(result.actual_unnecessary_work);
      result.actual_completion_fraction = configuration.T0 > 0
        ? Number(result.actual_useful_work) / configuration.T0
        : 1;
      result.delivery_plus_remaining_build_effort = expenditure + Number(result.qa_build_effort);
    }
  }
  if (checkpointTargets.length) {
    result.checkpoints = checkpoints.slice();
  }
  if (options.trace) {
    result.events = events;
    result.resolvedStories = queue.resolved;
  }
  return result;
}
