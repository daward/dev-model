import {Channel, DiscoverySource} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import {check, complexityAdjustedSize, bestBy} from '../common/utils.js';
import {PoissonProcess, Random, seedOf} from '../common/random.js';
import type {DetectionChannelConfig, DetectionConfig} from './types.js';
import {DETECTION_REFERENCE_SIZE} from './configuration.js';
import {DetectionProjection} from './projection.js';
import {reviewDiscoveryProbability} from './code-review.js';
import type {CodeReviewConfig} from './types.js';
import type {ProjectConfidence} from './confidence.js';
import type {DetectionPolicy} from './policy.js';
import type {ChannelValues, Detection, DetectionChannel as ChannelContract, NeedFactory, DetectionProgress, ImplementationNeed, ResolutionContext, Project, InvestmentAvailability, InvestmentContext, InvestmentExecutionEvent, InvestmentListener} from '../common/types.js';

interface DetectionExecutedEvent extends InvestmentExecutionEvent {
  readonly kind: 'detection';
  readonly channel: Channel;
  readonly found: number;
}

export interface DetectionExecution {
  readonly confidence: ProjectConfidence;
  readonly questionFactory: Pick<NeedFactory, 'discoverQuestion' | 'estimateQuestion'>;
  readonly state: Project;
  readonly implementationFactory: Pick<NeedFactory, 'discoverImplementation'>;
  readonly codeReview: CodeReviewConfig;
  readonly policy: DetectionPolicy;
  readonly confidenceTarget: number;
  readyForRelease(): boolean;
  readonly listeners: readonly InvestmentListener<DetectionExecutedEvent>[];
  reconcileScope(): void;
}

interface DetectionQuote {
  readonly effort: number;
  readonly value: number;
  readonly implementationDiscovery?: boolean;
}

interface DetectionContext {
  readonly project: ResolutionContext;
  readonly needs: Pick<NeedFactory, 'estimateQuestion'>;
  readonly codeReview: CodeReviewConfig;
  readonly confidence: ProjectConfidence;
  readonly confidenceTarget: number;
  readonly requiredForRelease: boolean;
}

interface InitialExposure {
  readonly scope: number;
  readonly expectedHiddenNeeds?: number;
}

/** A source of hidden alignment needs and the capability to discover them. */
export class DetectionChannel implements ChannelContract, Detection {
  readonly kind = 'detection';
  private execution?: DetectionExecution;
  private selectedQuote?: DetectionQuote;
  private lastUpdate?: number;
  private allocatedScope?: number;
  private allocatedScale?: number;
  private progress?: DetectionProgress;
  private readonly listeners: InvestmentListener<DetectionExecutedEvent>[] = [];
  readonly id: Channel;
  readonly setupCost: number;
  readonly questionComplexity: number;
  private readonly priority: number;
  private readonly rate: number;
  private readonly dailyDecay: number;
  private readonly capacity: number;
  private readonly density: number;
  private readonly incidentalRate: number;
  private readonly riskTransfersOnBuild: boolean;
  private readonly reviewRequired: boolean;
  private readonly reviewOpportunitiesPerWork: number;
  private readonly buildingRate: number;
  // What and how share the initial and newly accumulated hidden needs.
  private readonly share = 0.5;
  private hiddenNeedExpectation: number;
  private discoveries = 0;
  private readonly discoveryProcess: PoissonProcess;
  private readonly consequenceRandom: Random;
  private readonly feedbackProcess?: PoissonProcess;
  private readonly feedbackRandom?: Random;
  private feedbackDiscoveries = 0;
  private readonly implementationRandom?: Random;
  private readonly implementationDiscoveryWeight: number;

  constructor(configuration: DetectionChannelConfig, id: Channel, initial: InitialExposure, seed = 0) {
    // Preserve the historical, independent discovery and consequence sequences.
    const offsets: Record<Channel, {discovery: number; consequence: number; implementation: number; feedback?: number}> = {
      [Channel.ExistingWhat]: {discovery: 2, consequence: 4, implementation: 711},
      [Channel.FutureWhat]: {discovery: 3, consequence: 5, implementation: 712},
      [Channel.ExistingHow]: {discovery: 8, consequence: 10, implementation: 714, feedback: 6},
      [Channel.FutureHow]: {discovery: 9, consequence: 11, implementation: 715},
    };
    const {discovery, consequence, implementation, feedback} = offsets[id];
    this.discoveryProcess = new PoissonProcess(new Random(seedOf(seed, 16, discovery)));
    this.consequenceRandom = new Random(seedOf(seed, 16, consequence));
    // Keep the old feedback clock/marks independent from ordinary detection.
    if (feedback !== undefined) {
      this.feedbackProcess = new PoissonProcess(new Random(seedOf(seed, 16, feedback)));
      this.feedbackRandom = new Random(seedOf(seed, 16, feedback + 1));
    }
    this.implementationDiscoveryWeight = configuration.implementationDiscoveryWeight;
    check(Number.isFinite(this.implementationDiscoveryWeight) &&
        this.implementationDiscoveryWeight >= 0 && this.implementationDiscoveryWeight <= 1,
        'invalid implementation discovery weight');
    if (this.implementationDiscoveryWeight > 0) {
      this.implementationRandom = new Random(seedOf(seed, 1000037, implementation));
    }
    this.id = id;
    this.riskTransfersOnBuild = configuration.riskTransfersOnBuild;
    this.reviewRequired = configuration.reviewRequired;
    this.reviewOpportunitiesPerWork = configuration.reviewOpportunitiesPerWork;
    this.buildingRate = configuration.buildingRate;
    this.priority = configuration.priority;
    this.setupCost = configuration.setupCost;
    const effectiveness = configuration.effectiveness;
    const name = Object.entries(Channel).find(([, channel]) => channel === id)?.[0];
    check(Number.isFinite(effectiveness) && effectiveness >= 0 && effectiveness <= 1,
        `invalid configuration: ${name} detection effectiveness must be between 0 and 1`);
    check(Number.isFinite(this.setupCost) && this.setupCost >= 0,
        `invalid configuration: ${name} detection setup cost must be finite and nonnegative`);
    check(Number.isFinite(this.priority) && this.priority > 0,
        `invalid configuration: ${name} detection priority must be finite and positive`);
    this.rate = -Math.log1p(-Math.min(1 - Number.EPSILON, effectiveness))
        * DETECTION_REFERENCE_SIZE;
    this.dailyDecay = this.share * configuration.dailyDecay;
    this.capacity = configuration.capacity;
    this.questionComplexity = configuration.questionComplexity;
    this.density = configuration.density;
    this.incidentalRate = configuration.incidentalRate
        ?? (this.rate * configuration.incidentalScale);
    this.hiddenNeedExpectation = initial.expectedHiddenNeeds
        ?? this.initialNeeds(configuration.initialConfidence, initial.scope);
  }

  /** Realize discoveries in order, preserving the process across investments. */
  discoverQuestions(expected: number, addQuestion: (random: Random) => void): number {
    const count = this.discoveryProcess.count(Math.max(0, expected));
    for (let i = 0; i < count; i++) {
      addQuestion(this.consequenceRandom);
      this.discoveries++;
    }
    return count;
  }

  private discoverImplementation(
    availableWork: number,
    probability: number,
    factory: Pick<NeedFactory, 'discoverImplementation'>,
  ): ImplementationNeed[] {
    if (!this.implementationRandom || availableWork <= 1e-9) {
      return [];
    }
    return factory.discoverImplementation(availableWork,
        probability * this.implementationDiscoveryWeight, this.implementationRandom);
  }

  discoverFeedbackQuestions(expected: number, addQuestion: (random: Random) => void): number {
    if (!this.feedbackProcess || !this.feedbackRandom) {
      throw new Error('No feedback discovery process configured for this channel');
    }
    const count = this.feedbackProcess.count(Math.max(0, expected));
    for (let i = 0; i < count; i++) {
      addQuestion(this.feedbackRandom);
      this.feedbackDiscoveries++;
    }
    return count;
  }

  /** Feedback while building, without a paid review investment. */
  incidentalFeedback(project: InvestmentContext, opportunities: number): void {
    const execution = this.execution;
    if (!execution || !execution.confidence.understoodScope) {
      return;
    }
    const expected = this.learnByDoing(opportunities / this.buildingRate,
        execution.confidence.scope(this.id));
    project.log('incidental', {
      channel: this.id,
      found: this.discoverFeedbackQuestions(expected, random => {
        project.add(execution.questionFactory.discoverQuestion(
            DiscoverySource.Feedback, random, execution.state.discoveryContext()));
      }),
    });
  }

  get discoveredFeedbackQuestions(): number {
    return this.feedbackDiscoveries;
  }

  get discoveredQuestions(): number {
    return this.discoveries;
  }

  private initialNeeds(confidence: number | null, scope: number): number {
    return confidence === null
        ? this.share * (this.density * scope)
        : this.share * -Math.log(confidence);
  }

  get expectedHiddenNeeds(): number {
    return this.hiddenNeedExpectation;
  }

  get confidence(): number {
    return Math.exp(-this.hiddenNeedExpectation);
  }

  confidenceWith(other: DetectionChannel): number {
    return Math.exp(-(
        this.hiddenNeedExpectation + other.hiddenNeedExpectation));
  }

  projection(scope: number): DetectionProjection {
    return new DetectionProjection({
      size: complexityAdjustedSize(scope, this.questionComplexity),
      rate: this.rate,
      dailyDecay: this.dailyDecay,
      capacity: this.capacity,
      setupCost: this.setupCost,
    });
  }

  /** Effort changes with the actual extent of work being detected against. */
  effortScale(estimatedScope: number, actualScope: number): number {
    return this.projection(estimatedScope).effortScaleTo(
        this.projection(actualScope));
  }

  discoveryProbability(scope: number, effort: number): number {
    return this.projection(scope).discoveryProbability(effort);
  }

  efficientEffort(scope: number): number {
    return this.projection(scope).efficientEffort();
  }

  /** Channels are assembled before project execution dependencies are available. */
  attachExecution(execution: DetectionExecution): void {
    check(!this.execution, 'detection execution already attached');
    this.execution = execution;
    this.listeners.push(...execution.listeners);
  }

  get channel(): Channel {
    return this.id;
  }

  /** Refresh the persistent investment after each decision. */
  updateEconomicValue(day: number): void {
    if (this.lastUpdate !== undefined && this.execution?.confidence.decayEnabled(this.id)) {
      this.idle(day - this.lastUpdate);
    }
    this.lastUpdate = day;
    this.selectedQuote = undefined;
    this.allocatedScope = undefined;
    this.allocatedScale = undefined;
  }

  restoreProgress(progress?: DetectionProgress): void {
    this.progress = progress && {...progress};
  }

  snapshotProgress(): DetectionProgress | undefined {
    return this.progress && {...this.progress};
  }

  private effortScaleForDay(): number {
    const confidence = this.execution!.confidence;
    const actual = confidence.actualScope(this.id);
    const scale = confidence.tracksActualScope && !isExisting(this.id)
        ? this.effortScale(confidence.scope(this.id), actual) : 1;
    return scale;
  }

  dailyCapacity(): number {
    const quote = this.selectedQuote ?? this.currentQuote();
    // Selection uses observed effort, not the hidden actual scope. Freeze the
    // actual exposure for settlement after all of today's decisions are made.
    this.allocatedScope = this.execution?.confidence.actualScope(this.id);
    this.allocatedScale = this.execution ? this.effortScaleForDay() : undefined;
    if (this.progress) {
      return Math.min(this.capacity, this.progress.setupRemaining + this.progress.effortRemaining);
    }
    return quote ? Math.min(this.capacity, this.setupCost + quote.effort) : 0;
  }

  private get needsImplementationDiscovery(): boolean {
    const state = this.execution?.state;
    return !!state && state.remainingWork > 1e-9 && state.identifiedWork <= 1e-9;
  }

  availability(): InvestmentAvailability {
    const execution = this.execution;
    if (!execution) {
      return 'unavailable';
    }
    if (execution.readyForRelease()) {
      return 'required';
    }
    if (execution.policy.scheduled) {
      if (this.needsImplementationDiscovery) {
        return this.implementationDiscoveryWeight > 0 ? 'required' : 'unavailable';
      }
      return execution.policy.allowsDetection() ? 'required' : 'unavailable';
    }
    if (this.needsImplementationDiscovery && this.implementationDiscoveryWeight > 0 &&
        (this.ordinaryQuote(execution)?.value ?? -Infinity) <= 0) {
      return 'required';
    }
    return 'optional';
  }

  economicValue(): number {
    this.selectedQuote = this.currentQuote();
    return this.selectedQuote?.value ?? -Infinity;
  }

  private currentQuote(): DetectionQuote | undefined {
    const execution = this.execution;
    if (!execution) {
      return undefined;
    }
    const requiredForRelease = execution.readyForRelease();
    const needsImplementation = !requiredForRelease && this.needsImplementationDiscovery &&
        this.implementationDiscoveryWeight > 0;
    const ordinary = execution.policy.scheduled && needsImplementation
        ? undefined : this.ordinaryQuote(execution);
    // Preserve the former optional detection versus required implementation
    // discovery choices without placing two investments for the same channel.
    if (needsImplementation && (!ordinary || ordinary.value <= 0)) {
      const {understoodScope, exposedWork} = execution.state.resolutionContext();
      return {
        effort: this.efficientEffort(understoodScope - exposedWork),
        value: 0,
        implementationDiscovery: true,
      };
    }
    return ordinary;
  }

  private ordinaryQuote(execution: DetectionExecution): DetectionQuote | undefined {
    return this.quote({
      project: execution.state.resolutionContext(),
      needs: execution.questionFactory,
      codeReview: execution.codeReview,
      confidence: execution.confidence,
      confidenceTarget: execution.confidenceTarget,
      requiredForRelease: execution.readyForRelease(),
    }, execution.policy.scheduled);
  }

  execute(project: InvestmentContext, allocation = this.dailyCapacity()): void {
    const execution = this.execution;
    const quote = this.selectedQuote ?? this.currentQuote();
    if (!execution || (!quote && !this.progress)) {
      throw Error('detection is unavailable');
    }
    const {confidence, state} = execution;
    const progress = this.progress ?? {
      setupRemaining: this.setupCost,
      effortRemaining: quote!.effort,
      implementationDiscovery: quote!.implementationDiscovery,
    };
    const overhead = Math.min(allocation, progress.setupRemaining);
    progress.setupRemaining -= overhead;
    project.spend(overhead, () => {});
    this.notifySpent(overhead);
    const scale = this.allocatedScale ?? this.effortScaleForDay();
    const effort = Math.min(allocation - overhead, progress.effortRemaining * scale);
    progress.effortRemaining = scale > 0 ? Math.max(0, progress.effortRemaining - effort / scale) : 0;
    const finished = progress.setupRemaining + progress.effortRemaining <= 1e-9;
    this.progress = finished ? undefined : progress;
    const actualScope = this.allocatedScope ?? confidence.actualScope(this.id);
    project.spend(effort, () => {});
    this.notifySpent(effort);
    this.selectedQuote = undefined;
    if (finished && (!progress.implementationDiscovery || execution.policy.inPeriod)) {
      execution.policy.recordDetection();
    }
    if (effort <= 0) {
      if (overhead > 0) {
        project.log('review', {channel: this.id, found: 0, cost: overhead});
      }
      return;
    }
    project.complete(() => {
      const expected = this.applyDetectionDuringEffort(actualScope, effort, false);
      const found = this.discoverQuestions(expected, random => {
        project.add(execution.questionFactory.discoverQuestion(
            this.id, random, state.discoveryContext()));
      });
      if ((this.id === Channel.ExistingWhat || this.id === Channel.FutureWhat) &&
          confidence.tracksActualScope && confidence.scopeKnown(1e-10)) {
        execution.reconcileScope();
      }
      project.log('review', {channel: this.id, found, cost: effort + overhead});
      const needs = this.discoverImplementation(state.unidentifiedWork,
          this.discoveryProbability(actualScope, effort), execution.implementationFactory);
      for (const need of needs) {
        const identified = state.limitImplementation(need);
        if (!identified) {
          break;
        }
        project.add(identified);
        project.log('implementation_need_identified', {
          size: identified.remaining, ...identified.complexity, channel: need.channel,
        });
      }
      const event: DetectionExecutedEvent = {
        investment: this, kind: this.kind, completed: false,
        channel: this.id, effort: effort + overhead, found,
      };
      for (const listener of this.listeners) {
        listener.onExecuted?.(event, project);
      }
    });
  }

  private notifySpent(effort: number): void {
    for (const listener of this.listeners) {
      listener.onSpent?.({investment: this, kind: this.kind, channel: this.id, effort});
    }
  }

  private quote(context: DetectionContext, checkpoint: boolean): DetectionQuote | undefined {
    const {confidence, confidenceTarget, requiredForRelease} = context;
    const scope = Math.max(0, confidence.scope(this.id));
    const projection = this.projection(scope);
    if ((!requiredForRelease && scope <= 1e-9) || !projection.possible) {
      return undefined;
    }
    const value = this.valuePerDiscovery(context);
    const priority = checkpoint ? 1 : this.priority;
    const progress = this.progress;
    const estimates = progress ? [{
      effort: progress.effortRemaining,
      cost: progress.effortRemaining + progress.setupRemaining,
      expectedDiscoveries: projection.project(this.expectedHiddenNeeds, progress.effortRemaining, false).expectedDiscoveries,
    }] : projection.opportunities(this.expectedHiddenNeeds);
    // The exact local confidence target is also a candidate, when attainable.
    const total = projection.effortToReach(
        this.expectedHiddenNeeds, confidence.detectionTarget(this.id, confidenceTarget));
    if (!progress && Number.isFinite(total) && total > projection.setupCost) {
      const effort = total - projection.setupCost;
      estimates.push({effort, cost: total, expectedDiscoveries:
          projection.project(this.expectedHiddenNeeds, effort, false).expectedDiscoveries});
    }
    const investments = confidence.releaseSavings(this.id, confidenceTarget, estimates).map(option => ({
      effort: option.effort,
      // Before release, value avoided rework and detection expenditure in
      // person-days. Once detection is mandatory, favor savings per effort,
      // even if none of the options has a positive net return.
      value: requiredForRelease ? option.releaseSavings / option.cost
        : option.expectedDiscoveries * value + option.releaseSavings - priority * option.cost,
    }));
    return bestBy(investments, investment => investment.value);
  }

  /** Expected savings from discovery now instead of later feedback. */
  private valuePerDiscovery(context: DetectionContext): number {
    const {project, needs} = context;
    const {exposedWork, understoodScope} = project;
    const scopeNow = isExisting(this.id) ? exposedWork : understoodScope - exposedWork;
    const scopeLater = isExisting(this.id) || this.riskTransfersOnBuild
        ? understoodScope : 0;
    const early = needs.estimateQuestion(this.id, scopeNow).remainingExpenditure(project);
    const late = needs.estimateQuestion(this.id, scopeLater).remainingExpenditure(project);
    const detectingNow = Math.min(early.now, early.later);
    return Math.max(0, this.costOfWaiting(context, late.later) - detectingNow);
  }

  private costOfWaiting(context: DetectionContext, waiting: number): number {
    const {project, needs, codeReview} = context;
    const {exposedWork, understoodScope} = project;
    const reviewCanDiscover = this.id === Channel.ExistingHow ||
        (this.id === Channel.FutureHow && this.riskTransfersOnBuild);
    if (!this.reviewRequired || !reviewCanDiscover ||
        understoodScope <= exposedWork) {
      return waiting;
    }

    // Approximate feedback at the midpoint of available review exposure.
    // Future hidden needs transfer during building and see half the opportunities.
    const availableWork = (understoodScope - exposedWork)
        * (this.id === Channel.FutureHow ? 0.5 : 1);
    const reviewExposure = understoodScope - availableWork / 2;
    const probability = reviewDiscoveryProbability(codeReview,
        reviewExposure, this.reviewOpportunitiesPerWork * availableWork);
    const review = needs.estimateQuestion(DiscoverySource.Feedback, reviewExposure)
        .remainingExpenditure({exposedWork: reviewExposure, understoodScope});
    const feedbackCost = (reviewExposure - exposedWork) / this.buildingRate
        + Math.min(review.now, review.later);
    // Code review is paid in either alternative.
    return waiting + probability * (feedbackCost - waiting);
  }

  addScope(scope: number): void {
    this.hiddenNeedExpectation += this.share * this.density * scope;
  }

  /** Future hidden needs can contribute to existing hidden needs. */
  addDependentDecay(effort: number, futureConfidence: number): void {
    const additionalHiddenNeeds = this.dailyDecay * effort / this.capacity;
    this.hiddenNeedExpectation += Math.max(
        0, additionalHiddenNeeds
        + futureConfidence * Math.expm1(-additionalHiddenNeeds));
  }

  /** Apply detection to the expected hidden needs, not realized discoveries. */
  applyDetection(probabilityOfDiscovery: number): number {
    const expectedDiscoveries = this.hiddenNeedExpectation
        * probabilityOfDiscovery;
    this.hiddenNeedExpectation -= expectedDiscoveries;
    return expectedDiscoveries;
  }

  learnByDoing(effort: number, scope: number): number {
    const size = complexityAdjustedSize(scope, this.questionComplexity);
    return this.applyDetection(
        -Math.expm1(-this.incidentalRate * effort / size));
  }

  transferTo(
    target: DetectionChannel,
    fractionOfHiddenNeeds: number,
  ): void {
    const transferred = this.hiddenNeedExpectation * fractionOfHiddenNeeds;
    this.hiddenNeedExpectation -= transferred;
    target.hiddenNeedExpectation += transferred;
  }

  idle(days: number): void {
    this.hiddenNeedExpectation += this.dailyDecay * days;
  }

  /** Apply detection while hidden needs accumulate during the effort. */
  applyDetectionDuringEffort(
    scope: number,
    effort: number,
    decayEnabled: boolean,
  ): number {
    const {remainingHiddenNeeds, expectedDiscoveries} = this.projection(scope).project(
        this.hiddenNeedExpectation, effort, decayEnabled);
    this.hiddenNeedExpectation = remainingHiddenNeeds;
    return expectedDiscoveries;
  }
}

/** Construct the channels for a project, or unpopulated channels for need creation. */
export function createDetectionChannels(
  configuration: DetectionConfig,
  initial: (channel: Channel) => InitialExposure =
      () => ({scope: 0, expectedHiddenNeeds: 0}),
  seed = 0,
): ChannelValues<DetectionChannel> {
  return channelRecord(channel =>
    new DetectionChannel(configuration.channels[channel], channel, initial(channel), seed));
}
