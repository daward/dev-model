import type { Config } from './config.js';
import type {
  SimulationOptions,
  SimulationResult,
  Event,
  ResearchCheckpoint,
  Snapshot,
  DiscoveryContext
} from './types.js';
import {check, complexityAdjustedSize, sum} from './common.js';
import {Channel, isExisting} from './types.js';
import {
  CodeReview,
  DetectionChannels,
  DetectionPolicy,
} from './detection/index.js';
import {ReleasePolicy} from './release/index.js';
import {
  DiscoveryStreams,
  buildMultiplier,
  Random,
  seedOf
} from './random.js';
import {InvestmentQueue} from './investment-queue.js';
import {
  AlignmentNeeds,
  createNeedFactory,
  questionStatistics,
  snapshotQuestion,
} from './alignment-needs/index.js';
import type {AlignmentNeed, Investment, InvestmentContext, ImplementationProgress, StoryResolution, NeedFactory, Resolution, ResolutionContext, ImplementationNeed} from './types.js';
import { assembleResult } from './result.js';

/** Run one simulation from its starting configuration or an observed snapshot. */
export function simulateProject(
  configuration: Config,
  seed: number,
  options: SimulationOptions = {}
): SimulationResult {
  return new Simulation(configuration, seed, options).run();
}

/** All mutable state belongs to this one simulation. The actions below use
 * the same state and economic equations; there is no second decision engine.
 */
class Simulation {
  private readonly detectionPolicy: DetectionPolicy;
  private readonly releasePolicy: ReleasePolicy;
  private readonly codeReview: CodeReview;
  private readonly fixedScope: boolean;
  private readonly trackActualScope: boolean;
  private readonly feedbackRandom: Random;
  private acceptedWork: number;
  private understoodScope: number;
  private readonly channels: DetectionChannels;
  private expenditure: number;
  private readonly needFactory: NeedFactory;
  private totalBuiltUnits: number;
  private nextBuildUnit: number;
  private elapsed: number;
  private actualScope: number;
  private readonly initialActual: ReturnType<Simulation['actualState']> | undefined;
  private readonly queue = new InvestmentQueue();
  private readonly alignmentNeeds = new AlignmentNeeds(this.queue);
  private readonly detectionInvestments: {
    readonly opportunities: readonly Investment[];
    readonly acquisition?: Investment;
  };
  private implementationAdded: number;
  private implementationCompleted: number;
  private implementationCancelled: number;
  private readonly resolvedImplementations: StoryResolution[];
  private remainingWork: number;
  private readonly investmentContext: InvestmentContext;
  private readonly startingExpenditure: number;
  private readonly startingExposedWork: number;
  private readonly startingScope: number;
  private readonly budget: number;
  private readonly implementationDiscovery: Random;
  private carriedRate: number | null;
  private readonly startElapsed: number;
  private idleDays: number = 0;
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
  private forcedDetectionAction: NonNullable<SimulationOptions['timingFirstAction']>['review'];
  private forcedResolutionIndex: number | undefined;
  private firstImplementationEffort: number | undefined = undefined;
  private firstImplementationDay: number | undefined = undefined;
  private existingConfidenceAtFirstImplementation: number | undefined = undefined;
  private futureConfidenceAtFirstImplementation: number | undefined = undefined;
  private readonly events: Event[] = [];
  private readonly checkpointTargets: number[];
  private readonly checkpoints: ResearchCheckpoint[] = [];
  private nextCheckpointIndex: number = 0;
  constructor(
    private readonly configuration: Config,
    private readonly seed: number,
    private readonly options: SimulationOptions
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
    check(
      configuration.decision_policy === 'legacy' ||
      configuration.decision_policy === 'net_value',
      'unsupported decision policy'
    );
    this.releasePolicy = new ReleasePolicy(configuration);
    this.codeReview = new CodeReview(configuration, snapshot);
    const discoveryStreams = new DiscoveryStreams(seed);
    this.feedbackRandom = discoveryStreams.b;
    // Hidden needs are a Poisson mean. Confidence is the probability of zero
    // hidden needs: exp(-hiddenNeeds). Consequence severity is independent.
    this.acceptedWork = snapshot?.acceptedWork ?? configuration.I0;
    this.understoodScope = snapshot?.understoodScope ?? configuration.T0;
    this.channels = new DetectionChannels(configuration, {
      initialScope: this.understoodScope,
      initialAccepted: this.acceptedWork,
      hiddenNeeds: snapshot?.hiddenNeeds,
      context: () => this.resolutionContext(),
      actualRemaining: () => this.actualRemaining(),
    }, discoveryStreams);
    this.validateEconomicConfiguration();
    this.expenditure = snapshot?.expenditure ?? 0;
    this.needFactory = createNeedFactory(
      configuration, seed, {
        releasePolicy: this.releasePolicy,
        channels: this.channels.questionChannels,
        nextImplementationIndex: () => this.implementationAdded ?? 0,
        resolutionContext: () => this.resolutionContext(),
      });
    const questions = this.needFactory.restoreQuestions(
      snapshot?.knownNeeds ?? [],
      this.fixedScope && snapshot
        ? configuration.T0 - this.understoodScope : undefined);
    this.detectionInvestments = this.channels.investments(
      this.needFactory, this.codeReview, this.detectionPolicy.scheduled);
    for (const investment of this.detectionInvestments.opportunities) {
      this.queue.add(investment);
    }
    for (const question of questions) {
      this.queue.add(question);
    }
    for (const need of snapshot?.implementation?.implementations ?? []) {
      this.queue.add(need.copy());
    }
    this.implementationAdded = snapshot?.implementation?.added ?? 0;
    this.implementationCompleted = snapshot?.implementation?.completed ?? 0;
    this.implementationCancelled = snapshot?.implementation?.cancelled ?? 0;
    this.resolvedImplementations = snapshot?.implementation?.resolved.map(
      story => ({...story})) ?? [];
    this.totalBuiltUnits = snapshot?.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot?.nextBuildUnit ?? 1;
    this.reconcileInitialScope();
    this.validateReviewConfiguration();
    this.elapsed = snapshot?.elapsedDays
      ?? this.expenditure / configuration.R;
    complexityAdjustedSize(1, configuration.requirements_complexity);
    complexityAdjustedSize(1, configuration.code_complexity);
    // Only already-realized discoveries are counted. Undiscovered consequences are
    // still drawn by the existing stochastic detection mechanism, not seeded.
    this.actualScope = this.fixedScope
      ? configuration.T0
      : this.understoodScope + this.knownScopeCorrection();
    this.initialActual = this.trackActualScope ? this.actualState() : undefined;
    if (snapshot && !snapshot.implementation
      && this.codeReview.hasUnsubmittedWork) {
      throw Error('Snapshot must include active implementation need');
    }
    this.remainingWork = snapshot?.remainingImplementation
      ?? Math.max(0, this.understoodScope - this.exposedWork());
    this.investmentContext = this.createInvestmentContext();
    this.startingExpenditure = this.expenditure;
    this.startingExposedWork = this.exposedWork();
    this.startingScope = this.understoodScope;
    this.budget = options.budget
      ?? 10 * configuration.T0 / configuration.kB;
    // A separate stream keeps implementation acquisition independent of question discovery.
    this.implementationDiscovery = new Random(seedOf(seed, 1000037, 712));
    this.carriedRate = snapshot?.carriedBuildRate ?? null;
    this.startElapsed = this.elapsed;
    this.peakPending = this.codeReview.pendingWork;
    this.initialIdentified = this.alignmentNeeds.questions.length
      + (snapshot?.implementation
        ? 0
        : this.codeReview.pendingCount);
    this.deferUntilBuiltUnits = options.timingFirstAction?.deferBuild ?? 0;
    this.forcedDetectionAction = options.timingFirstAction?.review;
    this.forcedResolutionIndex = options.timingFirstAction?.resolve;
    this.checkpointTargets = options.checkpoints ?? [];
  }

  private validateEconomicConfiguration(): void {
    check(
      Number.isFinite(this.configuration.scope_change_magnitude) &&
      this.configuration.scope_change_magnitude >= 0 &&
      Number.isFinite(this.configuration.confidence_decay) &&
      this.configuration.confidence_decay >= 0 &&
      this.configuration.R > 0 &&
      this.configuration.kB > 0 &&
      this.channels.valid &&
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

  private reconcileInitialScope(): void {
    if (this.fixedScope && !this.options.snapshot) {
      // The initial understood estimate uses the existing scope-change prior,
      // not a second random world or pre-generated list of uncertainties.
      const expectedCorrection = questionStatistics(this.configuration, Channel.FutureWhat)
        .expectedScopeCorrection;
      this.understoodScope = this.configuration.initial_understood_scope ?? Math.max(
        this.acceptedWork,
        this.configuration.T0
        - this.channels.futureWhatHiddenNeeds * expectedCorrection
      );
      check(
        Number.isFinite(this.understoodScope)
        && this.understoodScope >= this.acceptedWork,
        'invalid initial understood scope'
      );
      if (this.channels.scopeKnown(1e-12)) {
        check(
          Math.abs(this.understoodScope - this.configuration.T0) < 1e-8,
          'perfect understanding requires the true scope estimate'
        );
      }
    }

  }

  private validateReviewConfiguration(): void {
    check(
      !this.codeReview.required || this.codeReview.valid,
      'invalid review configuration'
    );
  }

  private exposedWork() {
    return this.acceptedWork + this.codeReview.pendingWork;
  }

  private resolutionContext(exposedWork = this.exposedWork()): ResolutionContext {
    return {
      exposedWork,
      understoodScope: this.understoodScope,
      remainingImplementation: this.remainingWork,
    };
  }

  private knownScopeCorrection(): number {
    const context = this.resolutionContext();
    return sum(this.alignmentNeeds.questions.map(need => need.resolve(context).scopeCorrection));
  }

  private validImplementation(): number {
    let validWork = this.exposedWork();
    for (const need of this.alignmentNeeds.questions) {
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

  private unidentifiedWork(): number {
    return Math.max(0, this.remainingWork - this.alignmentNeeds.identifiedWork);
  }

  private discoverImplementation(probability: number) {
    if (this.unidentifiedWork() <= 1e-9) {
      return;
    }
    const needs = this.needFactory.discoverImplementation(
      this.unidentifiedWork(), probability, this.implementationDiscovery);
    for (const need of needs) {
      const identified = this.alignmentNeeds.addImplementation(need, this.unidentifiedWork());
      if (!identified) {
        break;
      }
      this.implementationAdded++;
      this.log('implementation_need_identified', {
        ...identified,
        channel: need.channel,
      });
    }
  }

  private resizeImplementation(target: number, newNeeds?: ImplementationNeed[]) {
    const increase = Math.max(0, target - this.remainingWork);
    this.remainingWork = target;
    const {cancelled, cancelledActive} = this.alignmentNeeds.resizeImplementation(target);
    this.implementationCancelled += cancelled;
    if (cancelledActive) {
      this.codeReview.submit(this.elapsed, this.investmentContext, cancelledActive);
    }
    const needs = newNeeds ?? this.needFactory.implementationNeeds(increase);
    for (const need of needs) {
      if (this.alignmentNeeds.addImplementation(need, this.unidentifiedWork())) {
        this.implementationAdded++;
      }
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
        ...(this.codeReview.required
          ? { pendingWork: this.codeReview.pendingWork, day: this.elapsed }
          : {}),
        ...this.channels.confidenceSummary,
        ...(this.trackActualScope ? this.actualState() : {}),
        open_alignment_needs: this.alignmentNeeds.questions.length + this.alignmentNeeds.implementations.length
          + this.codeReview.pendingCount,
        open_implementation_needs: this.alignmentNeeds.implementations.length + this.codeReview.pendingCount,
        open_question_needs: this.alignmentNeeds.questions.length,
        identified_alignment_needs: this.initialIdentified + this.implementationAdded
          + sum(this.channels.discoveryCounts),
        ...details
      };
      if (this.options.trace) {
        this.events.push(event);
      }
      this.options.onEvent?.(event);
    }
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

  private spend<T>(effort: number, work: () => T): T {
    if (this.expenditure + effort > this.budget + 1e-8) {
      throw Error('resource limit');
    }
    const days = effort / this.configuration.R;
    this.pendingArea += this.codeReview.pendingWork * effort / this.configuration.R;
    const result = this.channels.observe(days, work);
    this.peakPending = Math.max(this.peakPending, this.codeReview.pendingWork);
    this.expenditure += effort;
    this.elapsed += days;
    return result;
  }

  private idleUntil(day: number): void {
    const idleDuration = Math.max(0, day - this.elapsed);
    check(idleDuration > 0, 'nonpositive idle');
    this.pendingArea += this.codeReview.pendingWork * idleDuration;
    this.channels.observe(idleDuration, () => this.channels.idle(idleDuration));
    this.elapsed += idleDuration;
    this.idleDays += idleDuration;
    this.log('wait_review', {duration: idleDuration});
  }

  private recordFirstBuild(): void {
    if (this.firstBuild === undefined) {
      this.firstBuild = this.expenditure;
      this.confidenceAtFirstBuild = this.channels.futureConfidence;
    }
  }

  private discoveryContext(): DiscoveryContext {
    return {
      exposedWork: this.exposedWork(),
      understoodScope: this.understoodScope,
      actual: this.trackActualScope
        ? {scope: this.actualScope, validWork: this.validImplementation()}
        : undefined,
      scopeGap: this.fixedScope
        ? this.configuration.T0 - this.understoodScope - this.knownScopeCorrection()
        : undefined,
    };
  }

  private recordQuestion(need: AlignmentNeed): void {
    if (this.trackActualScope && !this.fixedScope) {
      this.actualScope += need.resolve(this.resolutionContext()).scopeCorrection;
    }
    this.queue.add(need);
  }

  private createInvestmentContext(): InvestmentContext {
    return {
      spend: (effort, work) => this.spend(effort, work),
      channels: this.channels,
      tracksActualScope: this.trackActualScope,
      detection: {
        recordEffort: (channel, effort) => this.recordDetectionEffort(channel, effort),
        createQuestion: (channel, random) =>
          this.needFactory.discoverQuestion(channel, random, this.discoveryContext()),
        recordQuestion: need => this.recordQuestion(need),
        reconcileScope: () => this.reconcileDiscoveredScope(),
        discoverImplementation: probability => this.discoverImplementation(probability),
      },
      resolution: {
        recordEffort: effort => { this.resolutionEffort += effort; },
        remove: need => this.queue.remove(need),
        apply: resolution => this.applyResolution(resolution),
      },
      implementation: {
        amount: need => this.alignmentNeeds.prepareImplementation(
          need, Math.min(this.remainingWork, this.nextBuildUnit - this.totalBuiltUnits)),
        multiplier: () => this.currentMultiplier(),
        start: () => this.recordFirstBuild(),
        recordProgress: amount => { this.acceptedWork += this.codeReview.recordWork(amount); },
        accept: amount => { this.acceptedWork += amount; },
        restoreComplexity: amount => this.needFactory.restoreImplementation(amount).complexity,
        complete: (need, progress) => this.recordImplementation(need, progress),
      },
      log: (action, details) => this.log(action, details),
    };
  }

  private recordDetectionEffort(channel: Channel, effort: number): void {
    this.detectionEffortByChannel[channel] += effort;
    if (isExisting(channel)) {
      this.existingDetectionEffort += effort;
    } else {
      this.futureDetectionEffort += effort;
    }
  }

  private reconcileDiscoveredScope(): void {
    if (this.fixedScope && this.channels.scopeKnown(1e-10)) {
      const correction = this.configuration.T0 - this.understoodScope
        - this.knownScopeCorrection();
      if (Math.abs(correction) > 1e-9) {
        this.understoodScope += correction;
        this.scopeCorrectionUnits += correction;
        this.resizeImplementation(Math.max(0, this.understoodScope - this.exposedWork()));
      }
    }
  }

  private applyResolution(resolution: Resolution): number {
    const {scopeCorrection} = resolution;
    const loss = resolution.implementationInvalidated;
    const fraction = this.exposedWork() > 0 ? loss / this.exposedWork() : 0;
    this.acceptedWork -= fraction * this.acceptedWork;
    this.codeReview.invalidate(fraction);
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
      this.channels.addScope(appliedScopeCorrection);
    }
    return appliedScopeCorrection;
  }


  private snapshot(): Snapshot {
    return ({
      acceptedWork: this.acceptedWork,
      understoodScope: this.understoodScope,
      hiddenNeeds: this.channels.hiddenNeeds,
      expenditure: this.expenditure,
      knownNeeds: this.alignmentNeeds.questions.map(snapshotQuestion),
      totalBuiltUnits: this.totalBuiltUnits,
      nextBuildUnit: this.nextBuildUnit,
      remainingImplementation: this.remainingWork,
      implementation: {
        implementations: this.alignmentNeeds.implementations.map(need => need.copy()),
        added: this.implementationAdded,
        completed: this.implementationCompleted,
        cancelled: this.implementationCancelled,
        resolved: this.resolvedImplementations.map(story => ({...story})),
      },
      ...this.codeReview.snapshot(),
      elapsedDays: this.elapsed,
      carriedBuildRate: this.totalBuiltUnits > this.nextBuildUnit - 1 + 1e-9
        ? this.currentMultiplier()
        : null,
      ...(this.detectionPolicy.scheduled ? {
        examinationPolicyState: this.detectionPolicy.snapshot()
      } : {})
    });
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
        discoveryCounts: this.channels.discoveryCounts,
        expenditure: this.expenditure,
        elapsed: this.elapsed,
        startElapsed: this.startElapsed,
        startingExpenditure: this.startingExpenditure,
        reviewRequired: this.codeReview.required,
        reviewEffort: this.codeReview.effort,
        idleDays: this.idleDays,
        reviewedBatches: this.codeReview.batches,
        peakPending: this.peakPending,
        pendingArea: this.pendingArea,
        pendingWork: () => this.codeReview.pendingWork,
        invalidatedWorkUnits: this.invalidatedWorkUnits,
        scopeCorrectionUnits: this.scopeCorrectionUnits,
        buildingEffort: this.buildingEffort,
        existingDetectionEffort: this.existingDetectionEffort,
        futureDetectionEffort: this.futureDetectionEffort,
        resolutionEffort: this.resolutionEffort,
        firstBuild: this.firstBuild,
        confidenceAtFirstBuild: this.confidenceAtFirstBuild,
        hiddenNeeds: this.channels.hiddenNeeds,
        confidenceIntegral: this.channels.confidenceIntegral,
        confidenceGapIntegral: this.channels.confidenceGapIntegral,
        implementation: {
          count: this.alignmentNeeds.implementations.length,
          added: this.implementationAdded,
          completed: this.implementationCompleted,
          cancelled: this.implementationCancelled,
          resolved: this.resolvedImplementations,
        },
        builtUnits: this.builtUnits,
        firstImplementationEffort: this.firstImplementationEffort,
        firstImplementationDay: this.firstImplementationDay,
        existingConfidenceAtFirstImplementation: this.existingConfidenceAtFirstImplementation,
        futureConfidenceAtFirstImplementation: this.futureConfidenceAtFirstImplementation,
        initialIdentified: this.initialIdentified,
        pendingReviewCount: this.codeReview.pendingCount,
        knownNeeds: this.alignmentNeeds.questions,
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

  run(): SimulationResult {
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

  private step(): SimulationResult | undefined {
    const remainingWork = this.remainingWork;
    this.recordProgress(remainingWork);
    this.recordCheckpoints();
    if (this.codeReview.processReady(this.elapsed, remainingWork, this.investmentContext)) {
      return undefined;
    }

    const atRelease = remainingWork <= 1e-9 && this.codeReview.pendingWork <= 1e-9;
    this.updateSchedule(atRelease);
    if (atRelease) {
      if (this.releasePolicy.prepareRelease(
          () => this.alignmentNeeds.questions, this.resolutionContext(), this.investmentContext)) {
        this.checkAccounting();
        return this.result(true);
      }
      return undefined;
    }

    const action = this.builtUnits + 1e-9 >= this.deferUntilBuiltUnits
      ? this.selectInvestment()
      : undefined;
    if (this.applyForcedAction()) {
      return undefined;
    }
    this.recordTimingDecision(action, remainingWork);
    if (action) {
      action.execute(this.investmentContext);
    } else {
      this.performRequiredWork(remainingWork);
    }
    return undefined;
  }

  private selectInvestment(): Investment | undefined {
    const eligible = new Set<Investment>(this.alignmentNeeds.questions);
    if (!this.detectionPolicy.inPeriod) {
      for (const need of this.alignmentNeeds.availableImplementation()) {
        eligible.add(need);
      }
    }
    if (this.detectionPolicy.allowsDetection(false)) {
      for (const detection of this.detectionInvestments.opportunities) {
        eligible.add(detection);
      }
    }
    return this.queue.best(investment => eligible.has(investment), 0);
  }

  private recordTimingDecision(action: Investment | undefined, remainingWork: number): void {
    if (!this.options.timingLookahead || remainingWork <= 1e-9 ||
        this.alignmentNeeds.questions.some(need => need === action)) {
      return;
    }
    this.timingDecisions++;
    if ((!action || action === this.alignmentNeeds.nextImplementation()) && this.alignmentNeeds.identifiedWork > 1e-9) {
      this.timingDeferrals++;
    }
  }

  private recordProgress(remainingWork: number): void {
    if (remainingWork <= 1e-9 && this.firstImplementationEffort === undefined) {
      this.firstImplementationEffort = this.expenditure;
      this.firstImplementationDay = this.elapsed;
      this.existingConfidenceAtFirstImplementation = this.channels.existingConfidence;
      this.futureConfidenceAtFirstImplementation = this.channels.futureConfidence;
    }
    check(
      Math.abs(remainingWork
        - Math.max(0, this.understoodScope - this.exposedWork())) < 1e-6
      && this.alignmentNeeds.identifiedWork <= remainingWork + 1e-6,
      'queue balance'
    );

  }
  private recordCheckpoints(): void {
    while (this.nextCheckpointIndex < this.checkpointTargets.length
      && this.expenditure >= this.checkpointTargets[this.nextCheckpointIndex] - 1e-9) {
      const checkpoint: ResearchCheckpoint = {
        checkpoint: this.checkpointTargets[this.nextCheckpointIndex],
        expenditure: this.expenditure,
        buildingEffort: this.buildingEffort,
        existingDetectionEffort: this.existingDetectionEffort,
        futureDetectionEffort: this.futureDetectionEffort,
        resolutionEffort: this.resolutionEffort,
        reviewEffort: this.codeReview.effort,
        acceptedWork: this.acceptedWork,
        understoodScope: this.understoodScope,
        pendingWork: this.codeReview.pendingWork,
        ...(this.trackActualScope ? this.actualState() : {})
      };
      this.checkpoints.push(checkpoint);
      this.options.onCheckpoint?.({...checkpoint}, this.snapshot());
      this.nextCheckpointIndex++;
    }

  }
  private updateSchedule(atRelease: boolean): void {
    const event = this.detectionPolicy.update(this.schedulePosition(), atRelease);
    if (event) {
      this.log(event.action, event.details);
    }
  }

  private applyForcedAction(): boolean {
    if (this.forcedResolutionIndex !== undefined) {
      const item = this.alignmentNeeds.questions[this.forcedResolutionIndex];
      check(!!item, 'resolution requires a known need');
      this.forcedResolutionIndex = undefined;
      item.execute(this.investmentContext);
      return true;
    }
    if (this.forcedDetectionAction) {
      const forcedDetection = this.forcedDetectionAction;
      this.forcedDetectionAction = undefined;
      this.channels.investmentForEffort(
        forcedDetection.channel, forcedDetection.activeEffort).execute(this.investmentContext);
      this.detectionPolicy.recordDetection();
      return true;
    }
    return false;
  }
  private checkAccounting(): void {
    check(
      Math.abs(
        this.expenditure - this.startingExpenditure - this.buildingEffort -
        this.existingDetectionEffort - this.futureDetectionEffort - this.resolutionEffort - this.codeReview.effort
      ) < 1e-6 &&
      Math.abs(this.acceptedWork - this.startingExposedWork - this.builtUnits
        + this.invalidatedWorkUnits) < 1e-6 &&
      Math.abs(this.understoodScope - this.startingScope
        - this.scopeCorrectionUnits) < 1e-6,
      'accounting'
    );

  }
  private performRequiredWork(remainingWork: number): void {
    const acquisition = remainingWork > 1e-9 && this.alignmentNeeds.identifiedWork <= 1e-9
      ? this.detectionInvestments.acquisition : undefined;
    const scheduled = this.detectionPolicy.scheduled &&
        this.detectionPolicy.allowsDetection(true);
    const required = acquisition ?? (scheduled ? this.queue.best(
      investment => this.detectionInvestments.opportunities.includes(investment))
      : undefined);
    if (required) {
      required.execute(this.investmentContext);
      if (this.detectionPolicy.inPeriod) {
        this.detectionPolicy.recordDetection();
      }
      return;
    }
    this.closeDetectionPeriod();
    if (this.codeReview.required && remainingWork <= 1e-9) {
      const until = Math.min(this.codeReview.nextReadyDay, this.detectionPolicy.nextTime);
      this.idleUntil(until);
      return;
    }

    const investment = this.alignmentNeeds.nextImplementation();
    if (!investment) {
      throw new Error('building requires detected implementation work');
    }
    investment.execute(this.investmentContext);
  }
  private recordImplementation(need: ImplementationNeed, progress: ImplementationProgress): void {
    const {amount, effort, resolution} = progress;
    this.buildingEffort += effort;
    this.builtUnits += amount;
    this.remainingWork -= amount;
    this.totalBuiltUnits += amount;
    if (resolution) {
      this.queue.remove(need);
      this.implementationCompleted++;
      this.resolvedImplementations.push(resolution);
      this.codeReview.submit(this.elapsed, this.investmentContext, resolution);
    }
    this.log('build');
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      this.codeReview.feedback(this.investmentContext, !!resolution, this.feedbackRandom);
    }
  }
}
