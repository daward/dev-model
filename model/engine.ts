import type { Config, AlignmentNeed, ExaminationTrigger, ExaminationPolicyState } from './config.js';
import type {
  Options,
  Result,
  Event,
  Forecast,
  ResearchCheckpoint,
  Snapshot,
  PendingReview
} from './types.js';
import { check, sum, best } from './common.js';
import {
  Channel,
  detectionChannels,
  isExisting,
  uncertaintyShare,
  boundedScopeCorrection,
  combined,
  confidence,
  detectionSensitivity,
  detectionCost,
  examinationSize,
  questionComplexity,
  invalidatedWork,
  resolutionWork,
  resolutionExpense,
  detectionValue,
  knownResolutionEconomics,
  knownConsequenceValue,
  resolveAtRelease,
  implementationComplexity,
  reviewCost,
  reviewDiscoveryFraction,
  detectionRate,
  decay,
  flow,
  detectionEffectiveness,
  efficientDetectionEffort,
  detectionDurations,
  consequenceProbability,
} from './economics.js';
import {
  scopeDistribution,
  DiscoveryStreams,
  buildMultiplier,
  Random,
  seedOf
} from './random.js';
import { BuildQueue, implementationExtent, IMPLEMENTATION_NEED_MEAN } from './build-queue.js';
import type { BuildingUncertainty } from './build-queue.js';
import { acceptancePlan, acceptanceIncrement } from './acceptance.js';
import type { Candidate } from './timing.js';
import { forecastConfig } from './forecast.js';
import { assembleResult } from './result.js';

/** Run one simulation from its starting configuration or an observed snapshot. */
export function simulate(
  configuration: Config,
  seed: number,
  options: Options = {}
): Result {
  return new Simulation(configuration, seed, options).run();
}

/** All mutable state belongs to this one simulation. The actions below use
 * the same state and economic equations; there is no second decision engine.
 */
class Simulation {
  private readonly trigger: ExaminationTrigger;
  private readonly interval: number | undefined;
  private readonly scheduled: boolean;
  private readonly fixedScope: boolean;
  private readonly trackActualScope: boolean;
  private nextExamination: number;
  private examinationActive: boolean;
  private examinationPeriods: number = 0;
  private scheduledDetectionPerformed: boolean;
  private readonly discoveryStreams: DiscoveryStreams;
  private readonly decayRates: number[];
  private acceptedWork: number;
  private understoodScope: number;
  private readonly hiddenNeeds: number[];
  private expenditure: number;
  private readonly knownNeeds: AlignmentNeed[];
  private totalBuiltUnits: number;
  private nextBuildUnit: number;
  private readonly reviewRequired: boolean;
  private readonly latency: number;
  private elapsed: number;
  private unsubmittedWork: number;
  private unsubmittedReviewOpportunities: number;
  private readonly pendingReviews: PendingReview[];
  private actualScope: number;
  private readonly initialActual: ReturnType<Simulation['actualState']> | undefined;
  private readonly queue: BuildQueue;
  private readonly startingExpenditure: number;
  private readonly startingExposedWork: number;
  private readonly startingScope: number;
  private readonly budget: number;
  private readonly implementationDiscovery: Random;
  private carriedRate: number | null;
  private readonly startElapsed: number;
  private reviewEffort: number = 0;
  private idleDays: number = 0;
  private reviewedBatches: number = 0;
  private peakPending: number;
  private pendingArea: number = 0;
  private readonly initialIdentified: number;
  private readonly detectionEffortByChannel: number[] = [0, 0, 0, 0, 0];
  private buildingEffort: number = 0;
  private existingDetectionEffort: number = 0;
  private futureDetectionEffort: number = 0;
  private resolutionEffort: number = 0;
  private invalidatedWorkUnits: number = 0;
  private scopeCorrectionUnits: number = 0;
  private builtUnits: number = 0;
  private firstBuild: number | undefined = undefined;
  private confidenceAtFirstBuild: number | undefined = undefined;
  private timingDecisions: number = 0;
  private timingDeferrals: number = 0;
  private readonly deferUntilBuiltUnits: number;
  private forcedDetectionAction: NonNullable<Options['timingFirstAction']>['review'];
  private forcedResolutionIndex: number | undefined;
  private firstImplementationEffort: number | undefined = undefined;
  private firstImplementationDay: number | undefined = undefined;
  private existingConfidenceAtFirstImplementation: number | undefined = undefined;
  private futureConfidenceAtFirstImplementation: number | undefined = undefined;
  private readonly events: Event[] = [];
  private readonly confidenceIntegral: number[] = [0, 0];
  private readonly confidenceGapIntegral: number[] = [0, 0];
  private readonly discoveryCounts: number[] = [0, 0, 0, 0, 0];
  private readonly forecasts: Forecast[] = [];
  private readonly checkpointTargets: number[];
  private readonly checkpoints: ResearchCheckpoint[] = [];
  private nextCheckpointIndex: number = 0;
  private readonly branches: number;
  constructor(
    private readonly configuration: Config,
    private readonly seed: number,
    private readonly options: Options
  ) {
    const snapshot = options.snapshot;
    this.trigger = configuration.examination_trigger ?? 'economic';
    this.interval = configuration.examination_interval;
    this.scheduled = this.trigger !== 'economic';
    this.fixedScope = configuration.world_model === 'fixed_scope';
    this.trackActualScope = this.fixedScope
      || configuration.world_model === 'actual_scope';
    const restoredSchedule = snapshot?.examinationPolicyState;
    this.validateSchedule(restoredSchedule);
    this.nextExamination = restoredSchedule?.next ?? 0;
    this.examinationActive = restoredSchedule?.active ?? false;
    this.scheduledDetectionPerformed = restoredSchedule?.reviewed ?? false;
    this.discoveryStreams = new DiscoveryStreams(seed);
    this.decayRates = decay(configuration);
    this.validateEconomicConfiguration();
    // Hidden needs are a Poisson mean. Confidence is the probability of zero
    // hidden needs: exp(-hiddenNeeds). Consequence severity is independent.
    this.acceptedWork = snapshot?.acceptedWork ?? configuration.I0;
    this.understoodScope = snapshot?.understoodScope ?? configuration.T0;
    this.hiddenNeeds = this.initialHiddenNeeds();
    this.expenditure = snapshot?.expenditure ?? 0;
    this.knownNeeds = snapshot?.knownNeeds.map(need => ({...need})) ?? [];
    this.totalBuiltUnits = snapshot?.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot?.nextBuildUnit ?? 1;
    this.reconcileInitialScope();
    this.reviewRequired = configuration.reviewRequired ?? false;
    this.latency = configuration.tDB ?? 0;
    this.validateReviewConfiguration();
    this.elapsed = snapshot?.elapsedDays
      ?? this.expenditure / configuration.R;
    this.unsubmittedWork = snapshot?.unsubmittedWork ?? 0;
    this.unsubmittedReviewOpportunities = snapshot?.unsubmittedReviewOpportunities ?? 0;
    this.pendingReviews = snapshot?.pendingReviews?.map(x => ({ ...x })) ?? [];
    examinationSize(1, configuration.requirements_complexity);
    examinationSize(1, configuration.code_complexity);
    // Only already-realized discoveries are counted. Undiscovered consequences are
    // still drawn by the existing stochastic examination mechanism, not seeded.
    this.actualScope = this.fixedScope
      ? configuration.T0
      : this.understoodScope + sum(this.knownNeeds.map(item => item.scopeCorrection));
    this.initialActual = this.trackActualScope ? this.actualState() : undefined;
    if (snapshot && !snapshot.queue
      && this.unsubmittedWork > 1e-9) {
      throw Error('Snapshot must include active implementation need');
    }
    this.queue = snapshot?.queue?.copy()
      ?? new BuildQueue(Math.max(0, this.understoodScope - this.exposedWork()));
    this.startingExpenditure = this.expenditure;
    this.startingExposedWork = this.exposedWork();
    this.startingScope = this.understoodScope;
    this.budget = options.budget
      ?? 10 * configuration.T0 / configuration.kB;
    // A separate stream keeps implementation acquisition independent of question discovery.
    this.implementationDiscovery = new Random(seedOf(seed, 1000037, 712));
    this.carriedRate = snapshot?.carriedBuildRate ?? null;
    this.startElapsed = this.elapsed;
    this.peakPending = this.pendingWork();
    this.initialIdentified = this.knownNeeds.length
      + (snapshot?.queue
        ? 0
        : this.pendingReviews.length);
    this.deferUntilBuiltUnits = options.timingFirstAction?.deferBuild ?? 0;
    this.forcedDetectionAction = options.timingFirstAction?.review;
    this.forcedResolutionIndex = options.timingFirstAction?.resolve;
    this.checkpointTargets = options.checkpoints ?? [];
    this.branches = options.branches ?? 0;
  }

  private validateSchedule(restoredSchedule: ExaminationPolicyState | undefined): void {
    check(
      this.configuration.world_model === undefined
      || this.configuration.world_model === 'legacy'
      || this.trackActualScope,
      'invalid world model'
    );
    check(
      ['economic', 'progress', 'time'].includes(this.trigger) &&
      (this.scheduled
        ? Number.isFinite(this.interval) && this.interval! >= .01
        && (this.trigger !== 'progress' || this.interval! <= 100)
        : this.interval === undefined),
      'invalid examination policy'
    );
    check(
      !this.scheduled || !this.options.snapshot || !!restoredSchedule,
      'scheduled examination snapshot requires policy state'
    );
    check(
      !restoredSchedule
      || (this.scheduled && Number.isSafeInteger(restoredSchedule.next)
        && restoredSchedule.next >= 0
        && typeof restoredSchedule.active === 'boolean'
        && (!restoredSchedule.active || restoredSchedule.next > 0)),
      'invalid examination policy state'
    );
  }

  private validateEconomicConfiguration(): void {
    check(
      Number.isFinite(this.configuration.scope_change_magnitude) &&
      this.configuration.scope_change_magnitude >= 0 &&
      Number.isFinite(this.configuration.confidence_decay) &&
      this.configuration.confidence_decay >= 0 &&
      this.configuration.R > 0 &&
      this.configuration.kB > 0 &&
      detectionChannels.every(channel => {
        const effectiveness = detectionEffectiveness(this.configuration, channel);
        const sensitivity = detectionSensitivity(this.configuration, channel);
        return Number.isFinite(effectiveness) &&
          effectiveness >= 0 &&
          effectiveness <= 1 &&
          detectionCost(this.configuration, channel) >= 0 &&
          Number.isFinite(sensitivity) &&
          sensitivity > 0;
      }) &&
      this.configuration.kR > 0 &&
      this.configuration.thetaI > 0 &&
      this.configuration.thetaF > 0 &&
      this.configuration.CG > 0 &&
      this.configuration.CG < 1 &&
      this.configuration.build_variability >= 0 &&
      this.configuration.build_variability < 1,
      'invalid configuration'
    );
  }

  private initialHiddenNeeds(): number[] {
    return this.options.snapshot?.hiddenNeeds.slice() ?? Array.from(
      { length: Object.keys(Channel).length },
      (_, channel) => {
        if (channel === Channel.CodeReview) {
          return 0;
        }

        const initialConfidence = isExisting(channel)
          ? this.configuration.CI0
          : this.configuration.CF0;
        if (initialConfidence !== null) {
          return uncertaintyShare * -Math.log(initialConfidence);
        }

        // Initial needs are proportional to the relevant scope, divided
        // equally between what and how. Legacy worlds use total scope.
        let relevantScope = this.understoodScope;
        if (this.fixedScope) {
          relevantScope = isExisting(channel)
            ? this.acceptedWork
            : Math.max(0, this.configuration.T0 - this.acceptedWork);
        }
        return uncertaintyShare * (this.configuration.density * relevantScope);
      }
    );
  }

  private reconcileInitialScope(): void {
    if (this.fixedScope && !this.options.snapshot) {
      // The initial understood estimate uses the existing scope-change prior,
      // not a second random world or pre-generated list of uncertainties.
      const expectedCorrection = sum(scopeDistribution(this.configuration, Channel.FutureWhat).map(({probability, scopeCorrection}) => probability * scopeCorrection));
      this.understoodScope = this.configuration.initial_understood_scope ?? Math.max(
        this.acceptedWork,
        this.configuration.T0
        - this.hiddenNeeds[Channel.FutureWhat] * expectedCorrection
      );
      check(
        Number.isFinite(this.understoodScope)
        && this.understoodScope >= this.acceptedWork,
        'invalid initial understood scope'
      );
      if (this.hiddenNeeds[Channel.ExistingWhat]
        + this.hiddenNeeds[Channel.FutureWhat] <= 1e-12) {
        check(
          Math.abs(this.understoodScope - this.configuration.T0) < 1e-8,
          'perfect understanding requires the true scope estimate'
        );
      }
    }
    if (this.fixedScope && this.options.snapshot) {
      let scopeGap = this.configuration.T0 - this.understoodScope;
      for (const {channel, scopeCorrection} of this.knownNeeds) {
        check(
          Math.abs(scopeCorrection
            - boundedScopeCorrection(channel, scopeCorrection, scopeGap)) < 1e-8,
          'snapshot scope correction exceeds fixed target'
        );
        scopeGap -= scopeCorrection;
      }
    }
  }

  private validateReviewConfiguration(): void {
    const reviewerCost = this.configuration.fDB ?? .25;
    const reviewRate = this.configuration.kDB ?? 5;
    check(
      !this.reviewRequired
      || (this.configuration.R >= 2 && Number.isFinite(this.latency)
        && this.latency >= 0
        && Number.isFinite(reviewerCost)
        && reviewerCost > 0
        && Number.isFinite(reviewRate)
        && reviewRate >= 0),
      'invalid review configuration'
    );
  }

  private pendingWork() {
    return this.unsubmittedWork + sum(this.pendingReviews.map(review => review.workUnits));
  }

  private exposedWork() {
    return this.acceptedWork + this.pendingWork();
  }

  private actualRemaining() {
    // Existing unresolved consequences may require rebuilding. Reuse the
    // same invalidation formula as the audit, without generating any marks.
    let validWork = this.exposedWork();
    for (const {channel, severity} of this.knownNeeds) {
      validWork -= invalidatedWork(
        this.configuration,
        channel,
        validWork,
        severity
      );
    }
    return Math.max(0, Math.max(0, this.actualScope) - validWork);
  }

  private actualState() {
    return ({
      actualScope: Math.max(0, this.actualScope),
      actualRemainingWork: this.actualRemaining(),
      ...(this.fixedScope ? {
        actual_useful_work: Math.max(0, this.configuration.T0 - this.actualRemaining()),
        actual_unnecessary_work: Math.max(
          0,
          this.exposedWork()
          - (this.configuration.T0 - this.actualRemaining())
        )
      } : {})
    });
  }

  private detectionSize(channel: number) {
    return examinationSize(
      isExisting(channel)
        ? this.exposedWork()
        : this.understoodScope - this.exposedWork(),
      questionComplexity(this.configuration, channel)
    );
  }

  private actualDetectionSize(channel: number) {
    return this.trackActualScope && !isExisting(channel)
      ? examinationSize(
        this.actualRemaining(),
        questionComplexity(this.configuration, channel)
      )
      : this.detectionSize(channel);
  }

  private submitForReview(item?: BuildingUncertainty) {
    if (this.unsubmittedWork > 1e-9) {
      const complexity = item ? {
        requirements_complexity: item.requirements_complexity,
        code_complexity: item.code_complexity
      } : implementationComplexity(
        this.configuration,
        this.unsubmittedWork,
        this.understoodScope
      );
      this.pendingReviews.push({
        workUnits: this.unsubmittedWork,
        readyDay: this.elapsed + this.latency,
        feedbackOpportunities: this.unsubmittedReviewOpportunities,
        requirementsComplexity: complexity.requirements_complexity,
        codeComplexity: complexity.code_complexity
      });
      this.unsubmittedWork = 0;
      this.unsubmittedReviewOpportunities = 0;
    }
  }

  private identifyImplementation(amount: number) {
    const extent = implementationExtent(this.seed, this.queue.added, amount);
    return this.queue.identifyFromDetection(
      extent,
      this.configuration,
      this.understoodScope
    );
  }

  private discoverImplementation(probability: number) {
    const unknown = this.queue.unidentified;
    const opportunities = Math.ceil(unknown / IMPLEMENTATION_NEED_MEAN);
    for (let i = 0; i < opportunities; i++) {
      if (this.implementationDiscovery.random() >= probability) {
        continue;
      }
      if (!this.identifyImplementation(this.queue.unidentified)) {
        break;
      }
      const item = this.queue.items[this.queue.items.length - 1];
      this.log(
        'implementation_need_identified',
        {
          size: item.initial,
          requirements_complexity: item.requirements_complexity,
          code_complexity: item.code_complexity,
          channel: Channel.FutureWhat
        }
      );
    }
  }

  private resizeImplementation(target: number) {
    const active = this.queue.items[0];
    const increase = this.queue.resize(target);
    if (this.reviewRequired && this.unsubmittedWork > 1e-9 && active
      && !this.queue.items.includes(active)) {
      this.submitForReview(active);
    }
    let remainder = increase;
    while (remainder > 1e-9) {
      const previous = this.queue.identified;
      if (!this.identifyImplementation(remainder)) {
        break;
      }
      remainder -= this.queue.identified - previous;
    }
  }

  private currentMultiplier() {
    return this.carriedRate ?? buildMultiplier(
      this.seed,
      Math.trunc(this.nextBuildUnit),
      this.configuration.build_variability
    );
  }

  private log(action: string, details: Record<string, number> = {}) {
    if (this.options.trace || this.options.onEvent) {
      const event = {
        action,
        expenditure: this.expenditure,
        acceptedWork: this.acceptedWork,
        understoodScope: this.understoodScope,
        ...(this.reviewRequired
          ? { pendingWork: this.pendingWork(), day: this.elapsed }
          : {}),
        existingConfidence: confidence(this.hiddenNeeds, Channel.ExistingWhat),
        futureConfidence: confidence(this.hiddenNeeds, Channel.FutureWhat),
        existingWhatConfidence: Math.exp(-this.hiddenNeeds[Channel.ExistingWhat]),
        existingHowConfidence: Math.exp(-this.hiddenNeeds[Channel.ExistingHow]),
        futureWhatConfidence: Math.exp(-this.hiddenNeeds[Channel.FutureWhat]),
        futureHowConfidence: Math.exp(-this.hiddenNeeds[Channel.FutureHow]),
        ...(this.trackActualScope ? this.actualState() : {}),
        open_alignment_needs: this.knownNeeds.length + this.queue.items.length
          + this.pendingReviews.length,
        open_implementation_needs: this.queue.items.length + this.pendingReviews.length,
        open_question_needs: this.knownNeeds.length,
        identified_alignment_needs: this.initialIdentified + this.queue.added
          + sum(this.discoveryCounts),
        ...details
      };
      if (this.options.trace) {
        this.events.push(event);
      }
      this.options.onEvent?.(event);
    }
  }

  private schedulePosition() {
    return this.trigger === 'time'
      ? this.elapsed
      : this.understoodScope > 1e-9
        ? 100 * this.exposedWork() / this.understoodScope
        : 100;
  }

  private due() {
    return this.scheduled
      && (this.trigger !== 'progress'
        || this.nextExamination * this.interval! < 100 - 1e-9)
      && this.schedulePosition() + 1e-9 >= this.nextExamination * this.interval!;
  }

  private consumeDue() {
    this.nextExamination = Math.max(
      this.nextExamination,
      Math.floor((this.schedulePosition() + 1e-9) / this.interval!) + 1
    );
  }

  private closeExamination() {
    if (!this.scheduled || !this.examinationActive) {
      return;
    }
    this.consumeDue();
    this.examinationActive = false;
    this.log(
      'examination_period_end',
      {
        position: this.schedulePosition(),
        next_trigger: this.nextExamination * this.interval!
      }
    );
  }

  private spend(
    effort: number,
    detectionChannel = -1,
    workBuilt = 0,
    resolvingNeed = false
  ) {
    if (this.expenditure + effort > this.budget + 1e-8) {
      throw Error('resource limit');
    }
    const previousHiddenNeeds = this.hiddenNeeds.slice();
    const removed = this.advanceHiddenNeeds(effort, detectionChannel, workBuilt);
    // During building or resolution only, add existing-what hazard at the
    // ordinary channel decay rate times (1 - future-what confidence).
    // Integrate over the action since future-what confidence itself decays.
    if (this.configuration.action_dependent_decay
      && (workBuilt > 0 || resolvingNeed)
      && (!this.fixedScope || this.configuration.CI0 !== null
        || this.exposedWork() > 1e-9
        || workBuilt > 0)) {
      const additionalHazard = this.decayRates[Channel.FutureWhat] * effort
        / this.configuration.R;
      this.hiddenNeeds[Channel.ExistingWhat] += Math.max(
        0,
        additionalHazard
        + Math.exp(-previousHiddenNeeds[Channel.FutureWhat])
        * Math.expm1(-additionalHazard)
      );
    }
    this.transferRiskToExistingWork(workBuilt);
    this.pendingArea += this.pendingWork() * effort / this.configuration.R;
    if (this.reviewRequired) {
      this.unsubmittedWork += workBuilt;
    }
    else {
      this.acceptedWork += workBuilt;
    }
    this.peakPending = Math.max(this.peakPending, this.pendingWork());
    for (const channel of [Channel.ExistingWhat, Channel.FutureWhat]) {
      const averageConfidence = (confidence(previousHiddenNeeds, channel)
        + confidence(this.hiddenNeeds, channel))
        / 2;
      this.confidenceIntegral[channel] += effort / this.configuration.R * averageConfidence;
      this.confidenceGapIntegral[channel] += effort / this.configuration.R * this.understoodScope
        * (1 - averageConfidence);
    }
    this.expenditure += effort;
    this.elapsed += effort / this.configuration.R;
    return removed;
  }

  private advanceHiddenNeeds(
    effort: number,
    detectionChannel: number,
    workBuilt: number
  ): number {
    let removed = 0;
    for (const channel of detectionChannels) {
      // Existing work does not acquire risk before any work exists.
      const noExistingWork = this.fixedScope && isExisting(channel) &&
        this.configuration.CI0 === null && this.exposedWork() <= 1e-9 && workBuilt === 0;
      const decayPerEffort = noExistingWork
        ? 0
        : this.decayRates[channel] / this.configuration.R;
      const detectionPerEffort = channel === detectionChannel
        && this.actualDetectionSize(channel) > 0
        ? detectionRate(this.configuration, channel)
        / this.actualDetectionSize(channel)
        : 0;
      const [remainingHiddenNeeds, discoveredHazard] = flow(
        this.hiddenNeeds[channel],
        decayPerEffort,
        detectionPerEffort,
        effort
      );
      this.hiddenNeeds[channel] = remainingHiddenNeeds;
      if (channel === detectionChannel) {
        removed = discoveredHazard;
      }
    }
    return removed;
  }

  private transferRiskToExistingWork(workBuilt: number): void {
    // Building moves exposure, not known questions. Conserve total hazard for
    // each what/how pair; use actual remaining work in the actual-scope world.
    if (this.configuration.risk_transfer_on_build && workBuilt > 0) {
      const remaining = this.trackActualScope
        ? this.actualRemaining()
        : Math.max(0, this.understoodScope - this.exposedWork());
      const fraction = remaining > 0 ? Math.min(1, workBuilt / remaining) : 1;
      for (const {futureChannel, existingChannel} of [
        {futureChannel: Channel.FutureWhat, existingChannel: Channel.ExistingWhat},
        {futureChannel: Channel.FutureHow, existingChannel: Channel.ExistingHow},
      ]) {
        const transferredNeeds = this.hiddenNeeds[futureChannel] * fraction;
        this.hiddenNeeds[futureChannel] -= transferredNeeds;
        this.hiddenNeeds[existingChannel] += transferredNeeds;
      }
    }
  }

  private idleUntil(day: number) {
    const idleDuration = Math.max(0, day - this.elapsed);
    check(idleDuration > 0, 'nonpositive idle');
    this.pendingArea += this.pendingWork() * idleDuration;
    const previousHiddenNeeds = this.hiddenNeeds.slice();
    for (const channel of detectionChannels)
      if (!this.fixedScope || !isExisting(channel)
        || this.configuration.CI0 !== null
        || this.exposedWork() > 1e-9) {
        this.hiddenNeeds[channel] += this.decayRates[channel] * idleDuration;
      }
    for (const channel of [Channel.ExistingWhat, Channel.FutureWhat]) {
      const averageConfidence = (confidence(previousHiddenNeeds, channel)
        + confidence(this.hiddenNeeds, channel))
        / 2;
      this.confidenceIntegral[channel] += idleDuration * averageConfidence;
      this.confidenceGapIntegral[channel] += idleDuration * this.understoodScope * (1 - averageConfidence);
    }
    this.elapsed += idleDuration;
    this.idleDays += idleDuration;
    this.log('wait_review', { duration: idleDuration });
  }

  private completeReview() {
    const batch = this.pendingReviews[0];
    check(batch.readyDay <= this.elapsed + 1e-9, 'review not ready');
    const complexity = {
      requirements_complexity: batch.requirementsComplexity
        ?? implementationComplexity(
          this.configuration,
          batch.workUnits,
          this.understoodScope
        ).requirements_complexity,
      code_complexity: batch.codeComplexity
        ?? implementationComplexity(
          this.configuration,
          batch.workUnits,
          this.understoodScope
        ).code_complexity
    };
    const cost = reviewCost(this.configuration, batch.workUnits, complexity);
    this.spend(cost);
    this.reviewEffort += cost;
    // Feedback applies only after reviewer effort has been spent; confidence gain is independent of deliberate examination.
    const removed = this.hiddenNeeds[Channel.ExistingHow]
      * reviewDiscoveryFraction(
        this.configuration,
        this.exposedWork(),
        batch.feedbackOpportunities
      );
    this.hiddenNeeds[Channel.ExistingHow] -= removed;
    const found = this.discover(Channel.CodeReview, removed);
    this.pendingReviews.shift();
    this.acceptedWork += batch.workUnits;
    this.reviewedBatches++;
    this.log(
      'code_review',
      {
        accepted: batch.workUnits, found, cost, ...complexity
      }
    );
  }

  private discover(channel: number, expectedDiscoveries: number) {
    const discoveredCount = this.discoveryStreams.poisson(
      channel,
      Math.max(0, expectedDiscoveries)
    );
    this.discoveryCounts[channel] += discoveredCount;
    for (let i = 0; i < discoveredCount; i++) {
      const item = this.discoveryStreams.mark(this.configuration, channel);
      if (this.trackActualScope) {
        if (this.fixedScope) {
          // Revealed scope corrects a scalar estimate of the fixed target.
          // Already discovered corrections are reserved until resolution.
          const scopeGap = this.configuration.T0 - this.understoodScope
            - sum(this.knownNeeds.map(item => item.scopeCorrection));
          item.scopeCorrection = boundedScopeCorrection(channel, item.scopeCorrection, scopeGap);
        }
        else {
          this.actualScope += item.scopeCorrection;
        } // historical realization mode
        this.knownNeeds.push(item);
        item.resolutionWork = resolutionWork(
          this.configuration,
          channel,
          isExisting(channel) ? this.exposedWork() : this.actualRemaining()
        );
      }
      else {
        item.resolutionWork = resolutionWork(
          this.configuration,
          channel,
          isExisting(channel)
            ? this.exposedWork()
            : this.understoodScope - this.exposedWork()
        );
        this.knownNeeds.push(item);
      }
    }
    return discoveredCount;
  }

  private learnByDoing(channel: number, activeEffort: number): void {
    if (!this.understoodScope) {
      return;
    }
    const incidentalRate = this.configuration.kDB ??
      (detectionRate(this.configuration, channel)
        * (this.configuration.incidentalScale ?? 1));
    const removed = this.hiddenNeeds[channel] *
      (-Math.expm1(-incidentalRate * activeEffort / this.detectionSize(channel)));
    this.hiddenNeeds[channel] -= removed;
    this.log(
      'incidental',
      {
        channel: channel,
        found: this.discover(Channel.CodeReview, removed)
      }
    );
  }

  private detect(
    channel: number,
    activeEffort: number,
    physicalEffort = false
  ) {
    const overhead = detectionCost(this.configuration, channel);
    this.spend(overhead);
    this.detectionEffortByChannel[channel] += overhead;
    if (isExisting(channel)) {
      this.existingDetectionEffort += overhead;
    }
    else {
      this.futureDetectionEffort += overhead;
    }
    const size = this.actualDetectionSize(channel);
    const scale = this.trackActualScope && !isExisting(channel)
      ? size / this.detectionSize(channel)
      : 1;
    const estimated = physicalEffort ? activeEffort / scale : activeEffort;
    if (!physicalEffort) {
      activeEffort *= scale;
    }
    const removed = this.spend(activeEffort, channel);
    this.detectionEffortByChannel[channel] += activeEffort;
    if (isExisting(channel)) {
      this.existingDetectionEffort += activeEffort;
    }
    else {
      this.futureDetectionEffort += activeEffort;
    }
    const discoveredCount = this.discover(channel, removed);
    this.reconcileDiscoveredScope(channel);
    this.log(
      'review',
      {
        channel: channel,
        found: discoveredCount,
        cost: activeEffort + overhead,
        ...(this.trackActualScope
          ? { estimated_cost: estimated + overhead }
          : {})
      }
    );
    // Future-what detection identifies work as well as uncovering discrepancies.
    if (channel === Channel.FutureWhat && this.queue.unidentified > 1e-9) {
      this.discoverImplementation(-Math.expm1(-detectionRate(this.configuration, channel) * activeEffort / size));
    }
  }

  private reconcileDiscoveredScope(channel: number): void {
    if (this.fixedScope
      && (channel === Channel.ExistingWhat
        || channel === Channel.FutureWhat)
      && this.hiddenNeeds[Channel.ExistingWhat]
      + this.hiddenNeeds[Channel.FutureWhat] <= 1e-10) {
      const correction = this.configuration.T0 - this.understoodScope
        - sum(this.knownNeeds.map(item => item.scopeCorrection));
      if (Math.abs(correction) > 1e-9) {
        this.understoodScope += correction;
        this.scopeCorrectionUnits += correction;
        this.resizeImplementation(Math.max(0, this.understoodScope - this.exposedWork()));
      }
    }
  }

  private detectionCandidates(mandatory = false) {
    const actions: Candidate[] = [];
    if (this.scheduled
      && (!mandatory || !this.examinationActive
        || this.scheduledDetectionPerformed)) {
      return actions;
    }
    for (const channel of detectionChannels) {
      const currentExposure = this.exposedWork();
      const relevantScope = isExisting(channel)
        ? currentExposure
        : this.understoodScope - currentExposure;
      const rate = detectionRate(this.configuration, channel)
        / this.detectionSize(channel);
      if (relevantScope <= 1e-9 || rate <= 0
        || (!mandatory && this.hiddenNeeds[channel] <= 0)) {
        continue;
      }
      const meanSeverity = consequenceProbability(channel) / 2;
      const savingsPerDiscovery = detectionValue(
        this.configuration,
        channel,
        currentExposure,
        this.understoodScope,
        meanSeverity
      );
      const sensitivity = mandatory
        ? 1
        : detectionSensitivity(this.configuration, channel);
      for (const activeEffort of detectionDurations(rate)) {
        const cost = detectionCost(this.configuration, channel) + activeEffort;
        // Only existing risk is a saving; problems created by spending
        // time on detection cannot pay for the detection itself.
        const [, discoveries] = flow(this.hiddenNeeds[channel], 0, rate, activeEffort);
        const benefit = discoveries * savingsPerDiscovery;
        const net = benefit - sensitivity * cost;
        if (net > 0 || mandatory) {
          actions.push({
            kind: 'review',
            channel,
            effort: activeEffort,
            net,
            benefit,
            cost
          });
        }
      }
    }
    return actions;
  }

  private selectAction() {
    const actions = this.detectionCandidates();
    for (const item of this.knownNeeds) {
      const { cost, benefit, net } = knownResolutionEconomics(
        this.configuration,
        item,
        this.exposedWork(),
        this.understoodScope
      );
      if (net > 0) {
        actions.push({
          kind: 'resolve',
          channel: item.channel,
          effort: 0,
          item,
          net,
          benefit,
          cost
        });
      }
    }
    // Building earns its required implementation cost, so its incremental
    // value is zero. Prefer a positive saving; otherwise build if legal.
    return best(
      actions,
      candidate => {
        switch (this.configuration.decision_policy) {
          case 'efficiency': return [candidate.net / candidate.cost];
          case 'exposure': return [
            candidate.kind === 'review'
              ? this.understoodScope
              * (-Math.expm1(-this.hiddenNeeds[candidate.channel]))
              : 0,
            candidate.net
          ];
          case 'resolution_first': return [
            Number(candidate.kind === 'resolve'),
            candidate.net / candidate.cost
          ];
          case 'consequence_first': return [
            Number(candidate.kind === 'resolve'),
            candidate.benefit,
            candidate.net / candidate.cost
          ];
          default: return [candidate.net];
        }
      }
    );
  }

  private resolve(item: AlignmentNeed) {
    const {channel, scopeCorrection, severity} = item;
    const cost = resolutionExpense(this.configuration, item);
    this.spend(cost, -1, 0, true);
    this.resolutionEffort += cost;
    this.knownNeeds.splice(this.knownNeeds.indexOf(item), 1);
    const loss = invalidatedWork(
      this.configuration,
      channel,
      this.exposedWork(),
      severity
    );
    const fraction = this.exposedWork() > 0 ? loss / this.exposedWork() : 0;
    this.acceptedWork -= fraction * this.acceptedWork;
    if (this.reviewRequired) {
      this.unsubmittedWork *= 1 - fraction;
      for (const batch of this.pendingReviews) {
        batch.workUnits *= 1 - fraction;
      }
    }
    const appliedScopeCorrection = Math.max(-this.understoodScope, scopeCorrection);
    this.understoodScope += appliedScopeCorrection;
    // Normally resolution transfers an already-realized change into T.
    // If clipping prevents removing nonexistent scope, reconcile the
    // excess with the scalar so it cannot create phantom work.
    if (this.trackActualScope && !this.fixedScope) {
      this.actualScope += appliedScopeCorrection - scopeCorrection;
    }
    this.invalidatedWorkUnits += loss;
    this.scopeCorrectionUnits += appliedScopeCorrection;
    this.resizeImplementation(Math.max(0, this.understoodScope - this.exposedWork()));
    if (appliedScopeCorrection > 0 && !this.fixedScope) {
      for (const channel of detectionChannels) {
        this.hiddenNeeds[channel] += uncertaintyShare * this.configuration.density
          * appliedScopeCorrection;
      }
    }
    this.log(
      'resolve',
      {
        channel: channel,
        n: appliedScopeCorrection,
        invalidatedWork: loss,
        ...(this.trackActualScope ? { cost } : {})
      }
    );
  }

  private snapshot(): Snapshot {
    return ({
      acceptedWork: this.acceptedWork,
      understoodScope: this.understoodScope,
      hiddenNeeds: this.hiddenNeeds,
      expenditure: this.expenditure,
      knownNeeds: this.knownNeeds,
      totalBuiltUnits: this.totalBuiltUnits,
      nextBuildUnit: this.nextBuildUnit,
      queue: this.queue,
      pendingReviews: this.pendingReviews,
      unsubmittedWork: this.unsubmittedWork,
      unsubmittedReviewOpportunities: this.unsubmittedReviewOpportunities,
      elapsedDays: this.elapsed,
      carriedBuildRate: this.totalBuiltUnits > this.nextBuildUnit - 1 + 1e-9
        ? this.currentMultiplier()
        : null,
      ...(this.scheduled ? {
        examinationPolicyState: {
          next: this.nextExamination,
          active: this.examinationActive,
          reviewed: this.scheduledDetectionPerformed
        }
      } : {})
    });
  }

  private capture(checkpoint: number): void {
    const snapshot = this.snapshot();
    const configuration = forecastConfig(this.configuration, snapshot);
    const samples = this.sampleForecast(checkpoint, configuration, snapshot);
    this.forecasts.push(this.summarizeForecast(checkpoint, snapshot, samples));
  }

  private sampleForecast(
    checkpoint: number, configuration: Config, snapshot: Snapshot
  ): { effort: number[]; days: number[] } {
    const random = new Random(seedOf(this.seed, 7919, Math.trunc(checkpoint * 1000)));
    const effort: number[] = [];
    const days: number[] = [];
    for (let index = 0; index < this.branches; index++) {
      try {
        const result = simulate(
          configuration,
          random.below48(),
          {
            snapshot,
            budget: this.budget,
            timingAnalytic: this.options.timingAnalytic
          }
        );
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
    return { effort, days };
  }

  private summarizeForecast(
    checkpoint: number,
    snapshot: Snapshot,
    samples: { effort: number[]; days: number[] }
  ): Forecast {
    const {
      acceptedWork,
      hiddenNeeds,
      expenditure,
      elapsedDays: elapsed = expenditure / this.configuration.R
    } = snapshot;
    const { effort, days } = samples;
    const lowerIndex = Math.max(0, Math.ceil(.1 * this.branches) - 1);
    const upperIndex = Math.ceil(.9 * this.branches) - 1;
    const pendingInvestment = this.pendingWork();
    this.options.onForecastSamples?.(
      checkpoint,
      expenditure,
      effort.slice(),
      elapsed,
      days.slice()
    );
    return {
      checkpoint,
      acceptedWork,
      expenditure,
      existingConfidence: confidence(hiddenNeeds, Channel.ExistingWhat),
      futureConfidence: confidence(hiddenNeeds, Channel.FutureWhat),
      existingWhatConfidence: Math.exp(-hiddenNeeds[Channel.ExistingWhat]),
      existingHowConfidence: Math.exp(-hiddenNeeds[Channel.ExistingHow]),
      futureWhatConfidence: Math.exp(-hiddenNeeds[Channel.FutureWhat]),
      futureHowConfidence: Math.exp(-hiddenNeeds[Channel.FutureHow]),
      meanEffort: sum(effort.map(value => Math.min(this.budget, value)))
        / this.branches,
      lowerEffort: effort[lowerIndex],
      upperEffort: effort[upperIndex],
      completionFraction: effort.filter(Number.isFinite).length / this.branches,
      ...(this.reviewRequired ? {
        pendingWork: pendingInvestment,
        meanDays: days.every(Number.isFinite)
          ? sum(days) / this.branches
          : Infinity,
        lowerDays: days[lowerIndex],
        upperDays: days[upperIndex]
      } : {})
    };
  }

  private result(complete: boolean) {
    return assembleResult(
      this.configuration,
      this.seed,
      this.options,
      complete,
      {
        acceptedWork: this.acceptedWork,
        understoodScope: this.understoodScope,
        budget: this.budget,
        detectionEffortByChannel: this.detectionEffortByChannel,
        discoveryCounts: this.discoveryCounts,
        expenditure: this.expenditure,
        elapsed: this.elapsed,
        startElapsed: this.startElapsed,
        startingExpenditure: this.startingExpenditure,
        reviewRequired: this.reviewRequired,
        reviewEffort: this.reviewEffort,
        idleDays: this.idleDays,
        reviewedBatches: this.reviewedBatches,
        peakPending: this.peakPending,
        pendingArea: this.pendingArea,
        pendingWork: () => this.pendingWork(),
        invalidatedWorkUnits: this.invalidatedWorkUnits,
        scopeCorrectionUnits: this.scopeCorrectionUnits,
        buildingEffort: this.buildingEffort,
        existingDetectionEffort: this.existingDetectionEffort,
        futureDetectionEffort: this.futureDetectionEffort,
        resolutionEffort: this.resolutionEffort,
        firstBuild: this.firstBuild,
        confidenceAtFirstBuild: this.confidenceAtFirstBuild,
        hiddenNeeds: this.hiddenNeeds,
        confidenceIntegral: this.confidenceIntegral,
        confidenceGapIntegral: this.confidenceGapIntegral,
        forecasts: this.forecasts,
        queue: this.queue,
        builtUnits: this.builtUnits,
        firstImplementationEffort: this.firstImplementationEffort,
        firstImplementationDay: this.firstImplementationDay,
        existingConfidenceAtFirstImplementation: this.existingConfidenceAtFirstImplementation,
        futureConfidenceAtFirstImplementation: this.futureConfidenceAtFirstImplementation,
        initialIdentified: this.initialIdentified,
        pendingReviews: this.pendingReviews,
        knownNeeds: this.knownNeeds,
        scheduled: this.scheduled,
        examinationPeriods: this.examinationPeriods,
        timingDecisions: this.timingDecisions,
        timingDeferrals: this.timingDeferrals,
        trackActualScope: this.trackActualScope,
        actualState: () => this.actualState(),
        initialActual: this.initialActual,
        fixedScope: this.fixedScope,
        startingScope: this.startingScope,
        checkpointTargets: this.checkpointTargets,
        checkpoints: this.checkpoints,
        events: this.events
      }
    );
  }

  run(): Result {
    this.log('initial');
    try {
      for (let step = 0; step < 100000; step++) {
        const completed = this.step();
        if (completed) {
          return completed;
        }
      }
      throw Error('step limit');
    } catch (error) {
      if (this.options.onPartial && error instanceof Error &&
        ['resource limit', 'step limit'].includes(error.message)) {
        this.options.onPartial(this.result(false), error.message);
      }
      throw error;
    }
  }

  private step(): Result | undefined {
    const remainingWork = this.queue.remaining;
    this.recordProgress(remainingWork);
    this.recordCheckpoints();
    if (this.processReadyReview(remainingWork)) {
      return undefined;
    }

    const atRelease = remainingWork <= 1e-9 && this.pendingWork() <= 1e-9;
    this.updateSchedule(atRelease);
    if (atRelease) {
      return this.attemptRelease();
    }

    const action = this.builtUnits + 1e-9 >= this.deferUntilBuiltUnits
      ? this.selectAction()
      : undefined;
    if (this.applyForcedAction()) {
      return undefined;
    }
    if (action?.kind === 'resolve') {
      this.resolve(action.item!);
      return undefined;
    }
    this.performWork(action, remainingWork);
    return undefined;
  }

  private recordProgress(remainingWork: number): void {
    if (remainingWork <= 1e-9 && this.firstImplementationEffort === undefined) {
      this.firstImplementationEffort = this.expenditure;
      this.firstImplementationDay = this.elapsed;
      this.existingConfidenceAtFirstImplementation = confidence(this.hiddenNeeds, Channel.ExistingWhat);
      this.futureConfidenceAtFirstImplementation = confidence(this.hiddenNeeds, Channel.FutureWhat);
    }
    check(
      Math.abs(remainingWork
        - Math.max(0, this.understoodScope - this.exposedWork())) < 1e-6
      && this.queue.identified <= remainingWork + 1e-6,
      'queue balance'
    );

  }
  private recordCheckpoints(): void {
    while (this.nextCheckpointIndex < this.checkpointTargets.length
      && this.expenditure >= this.checkpointTargets[this.nextCheckpointIndex] - 1e-9) {
      this.checkpoints.push({
        checkpoint: this.checkpointTargets[this.nextCheckpointIndex],
        expenditure: this.expenditure,
        buildingEffort: this.buildingEffort,
        existingDetectionEffort: this.existingDetectionEffort,
        futureDetectionEffort: this.futureDetectionEffort,
        resolutionEffort: this.resolutionEffort,
        reviewEffort: this.reviewEffort,
        acceptedWork: this.acceptedWork,
        understoodScope: this.understoodScope,
        pendingWork: this.pendingWork(),
        ...(this.trackActualScope ? this.actualState() : {})
      });
      if (this.branches) {
        this.capture(this.checkpointTargets[this.nextCheckpointIndex]);
      }
      this.nextCheckpointIndex++;
    }

  }
  private processReadyReview(remainingWork: number): boolean {
    if (this.reviewRequired && remainingWork <= 1e-9) {
      this.submitForReview();
    }
    if (this.reviewRequired && this.pendingReviews.length
      && this.pendingReviews[0].readyDay <= this.elapsed + 1e-9) {
      this.completeReview();
      return true;
    }
    return false;
  }
  private updateSchedule(atRelease: boolean): void {
    if (this.scheduled) {
      if (atRelease) {
        this.closeExamination();
        if (this.due()) {
          this.consumeDue();
        }
      }
      else if (!this.examinationActive && this.due()) {
        const milestone = this.nextExamination * this.interval!;
        this.consumeDue();
        this.examinationActive = true;
        this.examinationPeriods++;
        this.scheduledDetectionPerformed = false;
        this.log(
          'examination_period_start',
          { milestone, position: this.schedulePosition() }
        );
      }
    }

  }
  private applyForcedAction(): boolean {
    if (this.forcedResolutionIndex !== undefined) {
      const item = this.knownNeeds[this.forcedResolutionIndex];
      check(!!item, 'resolution requires a known need');
      this.forcedResolutionIndex = undefined;
      this.resolve(item);
      return true;
    }
    if (this.forcedDetectionAction) {
      const forcedDetection = this.forcedDetectionAction;
      this.forcedDetectionAction = undefined;
      this.detect(forcedDetection.channel, forcedDetection.activeEffort);
      if (this.scheduled) {
        this.scheduledDetectionPerformed = true;
      }
      return true;
    }
    return false;
  }
  private attemptRelease(): Result | undefined {
    const eligible = this.knownNeeds.filter(item =>
      resolveAtRelease(this.configuration, item, this.exposedWork()));
    if (eligible.length) {
      this.resolve(best(
        eligible,
        item => {
          const cost = resolutionExpense(this.configuration, item);
          const consequenceValue = knownConsequenceValue(
            this.configuration,
            item,
            this.exposedWork()
          );
          const net = consequenceValue - this.configuration.thetaR * cost;
          switch (this.configuration.decision_policy) {
            case 'legacy': return [-cost];
            case 'efficiency':
            case 'resolution_first': return [net / cost];
            case 'consequence_first': return [consequenceValue, net / cost];
            default: return [net];
          }
        }
      )!);
      return undefined;
    }
    if (Math.max(
      combined(this.hiddenNeeds, Channel.ExistingWhat),
      combined(this.hiddenNeeds, Channel.FutureWhat)
    ) <= -Math.log(this.configuration.CG) + 1e-10 && !eligible.length) {
      this.checkAccounting();
      return this.result(true);
    }
    const sizes = Array.from(
      { length: Object.keys(Channel).length },
      (_, channel) => this.actualDetectionSize(channel)
    );
    const releaseDetectionPlan = acceptancePlan(this.configuration, sizes, this.hiddenNeeds);
    if (releaseDetectionPlan?.length) {
      const count = this.knownNeeds.length;
      for (const {channel, totalCost} of releaseDetectionPlan) {
        this.detect(
          channel,
          totalCost - detectionCost(this.configuration, channel),
          true
        );
        if (this.knownNeeds.length !== count) {
          break;
        }
      }
      return undefined;
    }
    const {channel, activeEffort} = acceptanceIncrement(
      this.configuration,
      sizes,
      this.hiddenNeeds
    );
    this.detect(channel, activeEffort, true);
    return undefined;

  }
  private checkAccounting(): void {
    check(
      Math.abs(
        this.expenditure - this.startingExpenditure - this.buildingEffort -
        this.existingDetectionEffort - this.futureDetectionEffort - this.resolutionEffort - this.reviewEffort
      ) < 1e-6 &&
      Math.abs(this.acceptedWork - this.startingExposedWork - this.builtUnits
        + this.invalidatedWorkUnits) < 1e-6 &&
      Math.abs(this.understoodScope - this.startingScope
        - this.scopeCorrectionUnits) < 1e-6,
      'accounting'
    );

  }
  private performWork(
    action: Candidate | undefined,
    remainingWork: number
  ): void {
    if (this.options.timingLookahead && remainingWork > 1e-9) {
      this.timingDecisions++;
      if (!action && this.queue.identified > 1e-9) {
        this.timingDeferrals++;
      }
    }
    if (action?.kind === 'review') {
      this.detect(action.channel, action.effort);
      return;
    }

    if (this.acquireImplementationIfNeeded(remainingWork)) {
      return;
    }
    if (this.performScheduledDetection()) {
      return;
    }
    this.closeExamination();
    if (this.reviewRequired && remainingWork <= 1e-9) {
      check(this.pendingReviews.length > 0, 'missing pending review');
      const until = this.trigger === 'time'
        ? Math.min(
          this.pendingReviews[0].readyDay,
          this.nextExamination * this.interval!
        )
        : this.pendingReviews[0].readyDay;
      this.idleUntil(until);
      return;
    }

    this.buildNextUnit(remainingWork);
  }
  private acquireImplementationIfNeeded(remainingWork: number): boolean {
    // With no identified implementation, building is not a legal action.
    // Acquire work through future-what detection; choose the existing examination
    // duration that minimizes effort per expected fraction of work identified.
    if (remainingWork > 1e-9 && this.queue.identified <= 1e-9) {
      const rate = detectionRate(this.configuration, Channel.FutureWhat)
        / this.detectionSize(Channel.FutureWhat);
      const setupCost = detectionCost(this.configuration, Channel.FutureWhat);
      if (rate <= 0) {
        throw Error('resource limit');
      }
      this.detect(
        Channel.FutureWhat,
        efficientDetectionEffort(rate, setupCost)
      );
      if (this.examinationActive) {
        this.scheduledDetectionPerformed = true;
      }
      return true;
    }
    return false;
  }
  private performScheduledDetection(): boolean {
    // A scheduled checkpoint always executes one examination, independent of
    // the economic trigger or examination priorities. The neutral score only
    // allocates that examination to a channel and amount of investigation.
    const review = this.scheduled
      ? best(
        this.detectionCandidates(true),
        candidate => [candidate.net]
      )
      : undefined;
    if (review) {
      this.detect(review.channel, review.effort);
      this.scheduledDetectionPerformed = true;
      return true;
    }
    return false;
  }
  private buildNextUnit(remainingWork: number): void {
    if (this.firstBuild === undefined) {
      this.firstBuild = this.expenditure;
      this.confidenceAtFirstBuild = confidence(this.hiddenNeeds, Channel.FutureWhat);
    }
    const item = this.queue.items[0];
    check(
      !!item && item.remaining > 1e-9,
      'building requires detected implementation work'
    );
    const buildUnits = Math.min(
      remainingWork,
      this.nextBuildUnit - this.totalBuiltUnits,
      item.remaining
    );
    const cost = buildUnits / this.configuration.kB * this.currentMultiplier();
    this.spend(cost, -1, buildUnits);
    this.buildingEffort += cost;
    this.builtUnits += buildUnits;
    const implementationCompleted = this.queue.consume(buildUnits, cost);
    this.totalBuiltUnits += buildUnits;
    if (this.reviewRequired && implementationCompleted) {
      this.submitForReview(item);
    }
    this.log('build');
    this.recordBuildFeedback(implementationCompleted);

  }
  private recordBuildFeedback(implementationCompleted: boolean): void {
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      const opportunity = Number(this.discoveryStreams.b.random() < this.configuration.betaB);
      if (opportunity > 0) {
        if (this.reviewRequired) {
          if (implementationCompleted && this.pendingReviews.length) {
            this.pendingReviews[this.pendingReviews.length - 1].feedbackOpportunities += opportunity;
          }
          else {
            this.unsubmittedReviewOpportunities += opportunity;
          }
        }
        else {
          this.learnByDoing(
            Channel.ExistingHow,
            opportunity / this.configuration.kB
          );
        }
      }
    }

  }
}
