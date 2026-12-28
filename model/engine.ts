import type { Config } from './config.js';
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
import {Channel, detectionChannels, isExisting} from './channels.js';
import {
  CodeReview,
  DetectionChannel,
  DetectionPolicy,
} from './detection/index.js';
import {
  detectionValue,
  knownResolutionEconomics,
  knownConsequenceValue,
  resolveAtRelease,
} from './economics.js';
import {
  DiscoveryStreams,
  buildMultiplier,
  Random,
  seedOf
} from './random.js';
import {BuildQueue} from './build-queue.js';
import {
  createNeedFactory,
  questionStatistics,
  snapshotQuestion,
} from './alignment-needs/index.js';
import type {AlignmentNeed, NeedFactory, ResolutionContext} from './alignment-needs/index.js';
import {complexityAdjustedSize, implementationComplexity} from './complexity.js';
import type {NeedComplexity} from './complexity.js';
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
  private readonly detectionPolicy: DetectionPolicy;
  private readonly codeReview: CodeReview;
  private readonly fixedScope: boolean;
  private readonly trackActualScope: boolean;
  private readonly discoveryStreams: DiscoveryStreams;
  private acceptedWork: number;
  private understoodScope: number;
  private readonly channels: DetectionChannel[];
  private expenditure: number;
  private readonly knownNeeds: AlignmentNeed[];
  private readonly needFactory: NeedFactory;
  private totalBuiltUnits: number;
  private nextBuildUnit: number;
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
    this.fixedScope = configuration.world_model === 'fixed_scope';
    this.trackActualScope = this.fixedScope
      || configuration.world_model === 'actual_scope';
    check(
      configuration.world_model === undefined
      || configuration.world_model === 'legacy'
      || this.trackActualScope,
      'invalid world model'
    );
    this.detectionPolicy = new DetectionPolicy(
      configuration, !!snapshot, snapshot?.examinationPolicyState);
    this.codeReview = new CodeReview(configuration);
    this.discoveryStreams = new DiscoveryStreams(seed);
    // Hidden needs are a Poisson mean. Confidence is the probability of zero
    // hidden needs: exp(-hiddenNeeds). Consequence severity is independent.
    this.acceptedWork = snapshot?.acceptedWork ?? configuration.I0;
    this.understoodScope = snapshot?.understoodScope ?? configuration.T0;
    this.channels = Array.from({length: Object.keys(Channel).length},
      (_, channel) => new DetectionChannel(configuration, channel, {
        scope: this.initialExposure(channel),
        expectedHiddenNeeds: snapshot?.hiddenNeeds[channel],
      }));
    this.validateEconomicConfiguration();
    this.expenditure = snapshot?.expenditure ?? 0;
    this.needFactory = createNeedFactory(
      configuration, seed, () => this.queue?.added ?? 0);
    this.knownNeeds = this.needFactory.restoreQuestions(
      snapshot?.knownNeeds ?? [],
      this.fixedScope && snapshot
        ? configuration.T0 - this.understoodScope : undefined);
    this.totalBuiltUnits = snapshot?.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot?.nextBuildUnit ?? 1;
    this.reconcileInitialScope();
    this.validateReviewConfiguration();
    this.elapsed = snapshot?.elapsedDays
      ?? this.expenditure / configuration.R;
    this.unsubmittedWork = snapshot?.unsubmittedWork ?? 0;
    this.unsubmittedReviewOpportunities = snapshot?.unsubmittedReviewOpportunities ?? 0;
    this.pendingReviews = snapshot?.pendingReviews?.map(x => ({ ...x })) ?? [];
    complexityAdjustedSize(1, configuration.requirements_complexity);
    complexityAdjustedSize(1, configuration.code_complexity);
    // Only already-realized discoveries are counted. Undiscovered consequences are
    // still drawn by the existing stochastic detection mechanism, not seeded.
    this.actualScope = this.fixedScope
      ? configuration.T0
      : this.understoodScope + this.knownScopeCorrection();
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

  private validateEconomicConfiguration(): void {
    check(
      Number.isFinite(this.configuration.scope_change_magnitude) &&
      this.configuration.scope_change_magnitude >= 0 &&
      Number.isFinite(this.configuration.confidence_decay) &&
      this.configuration.confidence_decay >= 0 &&
      this.configuration.R > 0 &&
      this.configuration.kB > 0 &&
      detectionChannels.every(channel => this.channels[channel].valid) &&
      this.detectionPolicy.valid &&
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

  private initialExposure(channel: number): number {
    if (!this.fixedScope) {
      return this.understoodScope;
    }
    return isExisting(channel)
      ? this.acceptedWork
      : Math.max(0, this.configuration.T0 - this.acceptedWork);
  }

  private reconcileInitialScope(): void {
    if (this.fixedScope && !this.options.snapshot) {
      // The initial understood estimate uses the existing scope-change prior,
      // not a second random world or pre-generated list of uncertainties.
      const expectedCorrection = questionStatistics(this.configuration, Channel.FutureWhat)
        .expectedScopeCorrection;
      this.understoodScope = this.configuration.initial_understood_scope ?? Math.max(
        this.acceptedWork,
        this.configuration.T0
        - this.channels[Channel.FutureWhat].expectedHiddenNeeds * expectedCorrection
      );
      check(
        Number.isFinite(this.understoodScope)
        && this.understoodScope >= this.acceptedWork,
        'invalid initial understood scope'
      );
      if (this.channels[Channel.ExistingWhat].expectedHiddenNeeds
        + this.channels[Channel.FutureWhat].expectedHiddenNeeds <= 1e-12) {
        check(
          Math.abs(this.understoodScope - this.configuration.T0) < 1e-8,
          'perfect understanding requires the true scope estimate'
        );
      }
    }

  }

  private validateReviewConfiguration(): void {
    check(
      !this.detectionPolicy.reviewRequired
      || (this.configuration.R >= 2 && this.detectionPolicy.validReviewTiming
        && this.codeReview.valid),
      'invalid review configuration'
    );
  }

  private pendingWork() {
    return this.unsubmittedWork + sum(this.pendingReviews.map(review => review.workUnits));
  }

  private exposedWork() {
    return this.acceptedWork + this.pendingWork();
  }

  private resolutionContext(exposedWork = this.exposedWork()): ResolutionContext {
    return {
      exposedWork,
      understoodScope: this.understoodScope,
      remainingImplementation: this.queue?.remaining,
    };
  }

  private knownScopeCorrection(): number {
    const context = this.resolutionContext();
    return sum(this.knownNeeds.map(need => need.resolve(context).scopeCorrection));
  }

  private validImplementation(): number {
    let validWork = this.exposedWork();
    for (const need of this.knownNeeds) {
      validWork -= need.resolve(this.resolutionContext(validWork))
        .implementationInvalidated;
    }
    return validWork;
  }

  private actualRemaining(): number {
    return Math.max(0, Math.max(0, this.actualScope) - this.validImplementation());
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

  private detectionScope(channel: number): number {
    return isExisting(channel)
      ? this.exposedWork()
      : this.understoodScope - this.exposedWork();
  }

  private actualDetectionScope(channel: number): number {
    return this.trackActualScope && !isExisting(channel)
      ? this.actualRemaining()
      : this.detectionScope(channel);
  }

  private submitForReview(needComplexity?: NeedComplexity) {
    if (this.unsubmittedWork > 1e-9) {
      const complexity = needComplexity ?? implementationComplexity(
        this.configuration,
        this.unsubmittedWork,
        this.understoodScope
      );
      this.pendingReviews.push({
        workUnits: this.unsubmittedWork,
        readyDay: this.detectionPolicy.reviewReadyDay(this.elapsed),
        feedbackOpportunities: this.unsubmittedReviewOpportunities,
        requirementsComplexity: complexity.requirements_complexity,
        codeComplexity: complexity.code_complexity
      });
      this.unsubmittedWork = 0;
      this.unsubmittedReviewOpportunities = 0;
    }
  }

  private discoverImplementation(probability: number) {
    const needs = this.needFactory.discoverImplementation(
      this.queue.unidentified, probability, this.implementationDiscovery);
    for (const need of needs) {
      const identified = this.queue.add(
        need, this.configuration, this.resolutionContext());
      if (!identified) {
        break;
      }
      this.log('implementation_need_identified', {
        ...identified,
        channel: Channel.FutureWhat,
      });
    }
  }

  private resizeImplementation(target: number, newNeeds?: AlignmentNeed[]) {
    const {increase, cancelledActive} = this.queue.resize(target);
    if (this.detectionPolicy.reviewRequired && this.unsubmittedWork > 1e-9 && cancelledActive) {
      this.submitForReview(cancelledActive);
    }
    const needs = newNeeds ?? this.needFactory.implementationNeeds(increase);
    for (const need of needs) {
      this.queue.add(need, this.configuration, this.resolutionContext());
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
        ...(this.detectionPolicy.reviewRequired
          ? { pendingWork: this.pendingWork(), day: this.elapsed }
          : {}),
        existingConfidence: this.confidence(Channel.ExistingWhat),
        futureConfidence: this.confidence(Channel.FutureWhat),
        existingWhatConfidence: this.channels[Channel.ExistingWhat].confidence,
        existingHowConfidence: this.channels[Channel.ExistingHow].confidence,
        futureWhatConfidence: this.channels[Channel.FutureWhat].confidence,
        futureHowConfidence: this.channels[Channel.FutureHow].confidence,
        ...(this.trackActualScope ? this.actualState() : {}),
        open_alignment_needs: this.knownNeeds.length + this.queue.count
          + this.pendingReviews.length,
        open_implementation_needs: this.queue.count + this.pendingReviews.length,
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

  private hiddenNeedCounts(): number[] {
    return this.channels.map(channel => channel.expectedHiddenNeeds);
  }

  private combinedHiddenNeeds(whatChannel: number): number {
    const howChannel = whatChannel === Channel.ExistingWhat
      ? Channel.ExistingHow
      : Channel.FutureHow;
    return this.channels[whatChannel].expectedHiddenNeeds
      + this.channels[howChannel].expectedHiddenNeeds;
  }

  private confidence(whatChannel: number): number {
    const howChannel = whatChannel === Channel.ExistingWhat
      ? Channel.ExistingHow : Channel.FutureHow;
    return this.channels[whatChannel].confidenceWith(this.channels[howChannel]);
  }

  private schedulePosition(): number {
    return this.detectionPolicy.position(
      this.elapsed, this.exposedWork(), this.understoodScope);
  }

  private closeDetectionPeriod(): void {
    const event = this.detectionPolicy.close(this.schedulePosition());
    if (event) {
      this.log(event.action, event.details);
    }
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
    const previousConfidence: Record<number, number> = {
      [Channel.ExistingWhat]: this.confidence(Channel.ExistingWhat),
      [Channel.FutureWhat]: this.confidence(Channel.FutureWhat),
    };
    const futureWhatConfidence = this.channels[Channel.FutureWhat].confidence;
    const expectedDiscoveries = this.advanceHiddenNeeds(effort, detectionChannel, workBuilt);
    // During building or resolution only, add existing-what hidden needs at the
    // ordinary channel decay rate times (1 - future-what confidence).
    // Integrate over the action since future-what confidence itself decays.
    if (this.configuration.action_dependent_decay
      && (workBuilt > 0 || resolvingNeed)
      && (!this.fixedScope || this.configuration.CI0 !== null
        || this.exposedWork() > 1e-9
        || workBuilt > 0)) {
      this.channels[Channel.ExistingWhat].addDependentDecay(
        effort, futureWhatConfidence);
    }
    this.transferRiskToExistingWork(workBuilt);
    this.pendingArea += this.pendingWork() * effort / this.configuration.R;
    if (this.detectionPolicy.reviewRequired) {
      this.unsubmittedWork += workBuilt;
    }
    else {
      this.acceptedWork += workBuilt;
    }
    this.peakPending = Math.max(this.peakPending, this.pendingWork());
    for (const channel of [Channel.ExistingWhat, Channel.FutureWhat]) {
      const averageConfidence = (previousConfidence[channel]
        + this.confidence(channel))
        / 2;
      this.confidenceIntegral[channel] += effort / this.configuration.R * averageConfidence;
      this.confidenceGapIntegral[channel] += effort / this.configuration.R * this.understoodScope
        * (1 - averageConfidence);
    }
    this.expenditure += effort;
    this.elapsed += effort / this.configuration.R;
    return expectedDiscoveries;
  }

  private advanceHiddenNeeds(
    effort: number,
    detectionChannel: number,
    workBuilt: number
  ): number {
    let expectedDiscoveries = 0;
    for (const channel of detectionChannels) {
      // Existing work does not accumulate hidden needs before any work exists.
      const noExistingWork = this.fixedScope && isExisting(channel) &&
        this.configuration.CI0 === null && this.exposedWork() <= 1e-9 && workBuilt === 0;
      const source = this.channels[channel];
      if (channel === detectionChannel) {
        expectedDiscoveries = source.applyDetectionDuringEffort(
          source.detection(this.actualDetectionScope(channel)),
          effort, !noExistingWork);
      } else {
        source.elapse(effort, !noExistingWork);
      }
    }
    return expectedDiscoveries;
  }

  private transferRiskToExistingWork(workBuilt: number): void {
    // Building moves exposure, not known questions. Conserve expected hidden needs for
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
        this.channels[futureChannel].transferTo(
          this.channels[existingChannel], fraction);
      }
    }
  }

  private idleUntil(day: number) {
    const idleDuration = Math.max(0, day - this.elapsed);
    check(idleDuration > 0, 'nonpositive idle');
    this.pendingArea += this.pendingWork() * idleDuration;
    const previousConfidence: Record<number, number> = {
      [Channel.ExistingWhat]: this.confidence(Channel.ExistingWhat),
      [Channel.FutureWhat]: this.confidence(Channel.FutureWhat),
    };
    for (const channel of detectionChannels)
      if (!this.fixedScope || !isExisting(channel)
        || this.configuration.CI0 !== null
        || this.exposedWork() > 1e-9) {
        this.channels[channel].idle(idleDuration);
      }
    for (const channel of [Channel.ExistingWhat, Channel.FutureWhat]) {
      const averageConfidence = (previousConfidence[channel]
        + this.confidence(channel))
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
    const fallback = implementationComplexity(
      this.configuration, batch.workUnits, this.understoodScope);
    const complexity = {
      requirements_complexity: batch.requirementsComplexity
        ?? fallback.requirements_complexity,
      code_complexity: batch.codeComplexity ?? fallback.code_complexity,
    };
    const cost = this.codeReview.cost(batch.workUnits, complexity);
    this.spend(cost);
    this.reviewEffort += cost;
    // Apply review discoveries only after spending the reviewer effort.
    const expectedDiscoveries = this.codeReview.applyDetection(
      this.channels[Channel.ExistingHow],
      this.exposedWork(),
      batch.feedbackOpportunities,
    );
    const found = this.discoverQuestions(Channel.CodeReview, expectedDiscoveries);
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

  private discoverQuestions(channel: number, expectedDiscoveries: number) {
    const discoveredCount = this.discoveryStreams.poisson(
      channel,
      Math.max(0, expectedDiscoveries)
    );
    this.discoveryCounts[channel] += discoveredCount;
    for (let i = 0; i < discoveredCount; i++) {
      const scopeGap = this.fixedScope
        ? this.configuration.T0 - this.understoodScope - this.knownScopeCorrection()
        : undefined;
      const actual = this.trackActualScope
        ? {scope: this.actualScope, validWork: this.validImplementation()}
        : undefined;
      const item = this.needFactory.discoverQuestion(
        channel, this.discoveryStreams.mark(channel), {
          exposedWork: this.exposedWork(),
          understoodScope: this.understoodScope,
          actual,
          scopeGap,
        });
      if (this.trackActualScope && !this.fixedScope) {
        this.actualScope += item.resolve(this.resolutionContext()).scopeCorrection;
      }
      this.knownNeeds.push(item);
    }
    return discoveredCount;
  }

  private learnByDoing(channel: number, activeEffort: number): void {
    if (!this.understoodScope) {
      return;
    }
    const expectedDiscoveries = this.channels[channel].learnByDoing(
      activeEffort, this.detectionScope(channel));
    this.log(
      'incidental',
      {
        channel: channel,
        found: this.discoverQuestions(Channel.CodeReview, expectedDiscoveries)
      }
    );
  }

  private detect(
    channel: number,
    activeEffort: number,
    physicalEffort = false
  ) {
    const detectionChannel = this.channels[channel];
    const overhead = detectionChannel.setupCost;
    this.spend(overhead);
    this.detectionEffortByChannel[channel] += overhead;
    if (isExisting(channel)) {
      this.existingDetectionEffort += overhead;
    }
    else {
      this.futureDetectionEffort += overhead;
    }
    const actual = detectionChannel.detection(this.actualDetectionScope(channel));
    const scale = this.trackActualScope && !isExisting(channel)
      ? detectionChannel.detection(this.detectionScope(channel)).effortScaleTo(actual)
      : 1;
    const estimated = physicalEffort ? activeEffort / scale : activeEffort;
    if (!physicalEffort) {
      activeEffort *= scale;
    }
    const expectedDiscoveries = this.spend(activeEffort, channel);
    this.detectionEffortByChannel[channel] += activeEffort;
    if (isExisting(channel)) {
      this.existingDetectionEffort += activeEffort;
    }
    else {
      this.futureDetectionEffort += activeEffort;
    }
    const discoveredCount = this.discoverQuestions(channel, expectedDiscoveries);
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
      this.discoverImplementation(
        actual.discoveryProbability(activeEffort));
    }
  }

  private reconcileDiscoveredScope(channel: number): void {
    if (this.fixedScope
      && (channel === Channel.ExistingWhat
        || channel === Channel.FutureWhat)
      && this.channels[Channel.ExistingWhat].expectedHiddenNeeds
      + this.channels[Channel.FutureWhat].expectedHiddenNeeds <= 1e-10) {
      const correction = this.configuration.T0 - this.understoodScope
        - this.knownScopeCorrection();
      if (Math.abs(correction) > 1e-9) {
        this.understoodScope += correction;
        this.scopeCorrectionUnits += correction;
        this.resizeImplementation(Math.max(0, this.understoodScope - this.exposedWork()));
      }
    }
  }

  private detectionCandidates(checkpoint = false) {
    const actions: Candidate[] = [];
    if (!this.detectionPolicy.allowsDetection(checkpoint)) {
      return actions;
    }
    for (const channel of detectionChannels) {
      const currentExposure = this.exposedWork();
      const relevantScope = isExisting(channel)
        ? currentExposure
        : this.understoodScope - currentExposure;
      const detectionChannel = this.channels[channel];
      const detection = detectionChannel.detection(relevantScope);
      if (relevantScope <= 1e-9 || !detection.possible
        || (!checkpoint && detectionChannel.expectedHiddenNeeds <= 0)) {
        continue;
      }
      const savingsPerDiscovery = detectionValue(
        this.configuration,
        channel,
        {exposedWork: currentExposure, understoodScope: this.understoodScope},
        this.needFactory,
        this.codeReview,
      );
      const candidates = this.detectionPolicy.candidates(
        detectionChannel, detection, savingsPerDiscovery, checkpoint);
      actions.push(...candidates.map(candidate => ({
        kind: 'review' as const, channel, ...candidate,
      })));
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
              * (-Math.expm1(-this.channels[candidate.channel].expectedHiddenNeeds))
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
    const {channel} = item;
    const cost = item.cost();
    this.spend(cost, -1, 0, true);
    this.resolutionEffort += cost;
    this.knownNeeds.splice(this.knownNeeds.indexOf(item), 1);
    const resolution = item.resolve(this.resolutionContext());
    const {scopeCorrection} = resolution;
    const loss = resolution.implementationInvalidated;
    const fraction = this.exposedWork() > 0 ? loss / this.exposedWork() : 0;
    this.acceptedWork -= fraction * this.acceptedWork;
    if (this.detectionPolicy.reviewRequired) {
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
    this.resizeImplementation(
      Math.max(0, this.understoodScope - this.exposedWork()),
      resolution.createNeeds());
    if (appliedScopeCorrection > 0 && !this.fixedScope) {
      for (const channel of detectionChannels) {
        this.channels[channel].addScope(appliedScopeCorrection);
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
      hiddenNeeds: this.hiddenNeedCounts(),
      expenditure: this.expenditure,
      knownNeeds: this.knownNeeds.map(snapshotQuestion),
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
      ...(this.detectionPolicy.scheduled ? {
        examinationPolicyState: this.detectionPolicy.snapshot()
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
      existingConfidence: Math.exp(-(
        hiddenNeeds[Channel.ExistingWhat] + hiddenNeeds[Channel.ExistingHow])),
      futureConfidence: Math.exp(-(
        hiddenNeeds[Channel.FutureWhat] + hiddenNeeds[Channel.FutureHow])),
      existingWhatConfidence: Math.exp(-hiddenNeeds[Channel.ExistingWhat]),
      existingHowConfidence: Math.exp(-hiddenNeeds[Channel.ExistingHow]),
      futureWhatConfidence: Math.exp(-hiddenNeeds[Channel.FutureWhat]),
      futureHowConfidence: Math.exp(-hiddenNeeds[Channel.FutureHow]),
      meanEffort: sum(effort.map(value => Math.min(this.budget, value)))
        / this.branches,
      lowerEffort: effort[lowerIndex],
      upperEffort: effort[upperIndex],
      completionFraction: effort.filter(Number.isFinite).length / this.branches,
      ...(this.detectionPolicy.reviewRequired ? {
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
        reviewRequired: this.detectionPolicy.reviewRequired,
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
        hiddenNeeds: this.hiddenNeedCounts(),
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
        scheduled: this.detectionPolicy.scheduled,
        examinationPeriods: this.detectionPolicy.periods,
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
      this.existingConfidenceAtFirstImplementation = this.confidence(Channel.ExistingWhat);
      this.futureConfidenceAtFirstImplementation = this.confidence(Channel.FutureWhat);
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
    if (this.detectionPolicy.reviewRequired && remainingWork <= 1e-9) {
      this.submitForReview();
    }
    if (this.pendingReviews.length && this.detectionPolicy.reviewIsReady(
      this.pendingReviews[0].readyDay, this.elapsed)) {
      this.completeReview();
      return true;
    }
    return false;
  }
  private updateSchedule(atRelease: boolean): void {
    const event = this.detectionPolicy.update(this.schedulePosition(), atRelease);
    if (event) {
      this.log(event.action, event.details);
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
      this.detectionPolicy.recordDetection();
      return true;
    }
    return false;
  }
  private attemptRelease(): Result | undefined {
    const eligible = this.knownNeeds.filter(item =>
      resolveAtRelease(this.configuration, item, this.resolutionContext()));
    if (eligible.length) {
      this.resolve(best(
        eligible,
        item => {
          const cost = item.cost();
          const consequenceValue = knownConsequenceValue(
            this.configuration,
            item,
            this.resolutionContext()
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
      this.combinedHiddenNeeds(Channel.ExistingWhat),
      this.combinedHiddenNeeds(Channel.FutureWhat)
    ) <= -Math.log(this.configuration.CG) + 1e-10 && !eligible.length) {
      this.checkAccounting();
      return this.result(true);
    }
    const detections = this.channels.map(channel =>
      channel.detection(this.actualDetectionScope(channel.id)));
    const releaseDetectionPlan = acceptancePlan(
      detections, this.hiddenNeedCounts(), this.configuration.CG);
    if (releaseDetectionPlan?.length) {
      const count = this.knownNeeds.length;
      for (const {channel, totalCost} of releaseDetectionPlan) {
        this.detect(
          channel,
          totalCost - this.channels[channel].setupCost,
          true
        );
        if (this.knownNeeds.length !== count) {
          break;
        }
      }
      return undefined;
    }
    const {channel, activeEffort} = acceptanceIncrement(
      detections, this.hiddenNeedCounts(), this.configuration.CG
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
    this.closeDetectionPeriod();
    if (this.detectionPolicy.reviewRequired && remainingWork <= 1e-9) {
      check(this.pendingReviews.length > 0, 'missing pending review');
      const until = Math.min(
        this.pendingReviews[0].readyDay, this.detectionPolicy.nextTime);
      this.idleUntil(until);
      return;
    }

    this.buildNextUnit(remainingWork);
  }
  private acquireImplementationIfNeeded(remainingWork: number): boolean {
    // With no identified implementation, building is not a legal action.
    // Acquire work through future-what detection; choose the existing detection
    // duration that minimizes effort per expected fraction of work identified.
    if (remainingWork > 1e-9 && this.queue.identified <= 1e-9) {
      const detection = this.channels[Channel.FutureWhat].detection(
        this.detectionScope(Channel.FutureWhat));
      this.detect(Channel.FutureWhat, detection.efficientEffort());
      if (this.detectionPolicy.inPeriod) {
        this.detectionPolicy.recordDetection();
      }
      return true;
    }
    return false;
  }
  private performScheduledDetection(): boolean {
    // A scheduled checkpoint always executes one detection, independent of
    // the economic trigger or detection priorities. The neutral score only
    // allocates that detection to a channel and amount of investigation.
    const review = this.detectionPolicy.scheduled
      ? best(
        this.detectionCandidates(true),
        candidate => [candidate.net]
      )
      : undefined;
    if (review) {
      this.detect(review.channel, review.effort);
      this.detectionPolicy.recordDetection();
      return true;
    }
    return false;
  }
  private buildNextUnit(remainingWork: number): void {
    if (this.firstBuild === undefined) {
      this.firstBuild = this.expenditure;
      this.confidenceAtFirstBuild = this.confidence(Channel.FutureWhat);
    }
    const limit = Math.min(remainingWork, this.nextBuildUnit - this.totalBuiltUnits);
    const build = this.queue.nextBuild(limit, this.resolutionContext());
    const buildUnits = build.amount;
    const cost = build.cost * this.currentMultiplier();
    this.spend(cost, -1, buildUnits);
    this.buildingEffort += cost;
    this.builtUnits += buildUnits;
    const completed = this.queue.consume(buildUnits, cost);
    this.totalBuiltUnits += buildUnits;
    if (this.detectionPolicy.reviewRequired && completed) {
      this.submitForReview(completed);
    }
    this.log('build');
    this.recordBuildFeedback(!!completed);

  }
  private recordBuildFeedback(implementationCompleted: boolean): void {
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      const opportunity = Number(this.discoveryStreams.b.random() < this.configuration.betaB);
      if (opportunity > 0) {
        if (this.detectionPolicy.reviewRequired) {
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
