import {Channel, DiscoverySource, WORK_INTERVAL} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import {check, complexityAdjustedSize, bestBy} from '../common/utils.js';
import {PoissonProcess, Random, seedOf} from '../common/random.js';
import type {DetectionChannelConfig, DetectionConfig, DetectionScheduleConfig} from './types.js';
import {DEFAULT_SCHEDULE, DETECTION_REFERENCE_SIZE} from './configuration.js';
import {reviewDiscoveryProbability} from './code-review.js';
import type {CodeReviewConfig} from './types.js';
import type {DetectionEstimate, DetectionReleaseRule, InvestmentWorkEvent, QuestionResolvedEvent, ImplementationExecutedEvent, Snapshot} from '../common/types.js';
import type {AssignmentActivity, ChannelValues, DetectionChannel as ChannelContract, Investment, NeedFactory, DetectionProgress, DetectionPolicyState, ResolutionContext, Project, InvestmentAvailability, InvestmentContext, InvestmentExecutionEvent, InvestmentListener} from '../common/types.js';

interface DetectionExecutedEvent extends InvestmentExecutionEvent {
  readonly kind: 'detection';
  readonly channel: Channel;
  readonly found: number;
}

export interface DetectionExecution {
  readonly releasePolicy: DetectionReleaseRule;
  readonly questionFactory: Pick<NeedFactory, 'discoverQuestion' | 'estimateQuestion'>;
  readonly state: Project;
  readonly implementationFactory: Pick<NeedFactory, 'discoverImplementation'>;
  readonly codeReview: CodeReviewConfig;
  readyForRelease(): boolean;
  readonly listeners: readonly InvestmentListener<DetectionExecutedEvent>[];
}

interface DetectionQuote {
  readonly effort: number;
  readonly value: number;
}

interface QuestionDiscovery {
  readonly process: PoissonProcess;
  readonly random: Random;
  discovered: number;
}

interface InitialExposure {
  readonly scope: number;
  readonly expectedHiddenNeeds?: number;
}

/** A source of hidden alignment needs and the capability to discover them. */
export class DetectionChannel implements ChannelContract, Investment {
  private execution?: DetectionExecution;
  // Undefined: not evaluated this interval; null: no available quote.
  private selectedQuote?: DetectionQuote | null;
  private lastUpdate?: number;
  private intervalAllocation?: {scope: number; scale: number};
  private progress?: DetectionProgress;
  readonly id: Channel;
  private readonly configuration: DetectionChannelConfig;
  private nextMilestone = 0;
  private scheduledSessions = 0;
  private readonly rate: number;
  private readonly dailyDecay: number;
  private readonly incidentalRate: number;
  private companion?: DetectionChannel;
  // What and how share the initial and newly accumulated hidden needs.
  private readonly share = 0.5;
  private hiddenNeedExpectation: number;
  private readonly questionDiscovery: QuestionDiscovery;
  private readonly feedbackDiscovery?: QuestionDiscovery;
  private readonly implementationRandom?: Random;

  constructor(
    {
      configuration,
      id,
      initial: {expectedHiddenNeeds, scope},
      seed = 0,
    }: {
      configuration: DetectionChannelConfig;
      id: Channel;
      initial: InitialExposure;
      seed?: number;
    },
  ) {
    this.configuration = configuration;
    const {
      implementationDiscoveryWeight, effectiveness,
      dailyDecay, incidentalRate, incidentalScale, initialConfidence,
    } = configuration;
    // Preserve the historical, independent discovery and consequence sequences.
    const offsets: Record<Channel, {discovery: number; consequence: number; implementation: number; feedback?: number}> = {
      [Channel.ExistingWhat]: {discovery: 2, consequence: 4, implementation: 711},
      [Channel.FutureWhat]: {discovery: 3, consequence: 5, implementation: 712},
      [Channel.ExistingHow]: {discovery: 8, consequence: 10, implementation: 714, feedback: 6},
      [Channel.FutureHow]: {discovery: 9, consequence: 11, implementation: 715},
    };
    const {discovery, consequence, implementation, feedback} = offsets[id];
    this.questionDiscovery = {
      process: new PoissonProcess(new Random(seedOf(seed, 16, discovery))),
      random: new Random(seedOf(seed, 16, consequence)),
      discovered: 0,
    };
    // Keep the old feedback clock/marks independent from ordinary detection.
    if (feedback !== undefined) {
      this.feedbackDiscovery = {
        process: new PoissonProcess(new Random(seedOf(seed, 16, feedback))),
        random: new Random(seedOf(seed, 16, feedback + 1)),
        discovered: 0,
      };
    }
    if (implementationDiscoveryWeight > 0) {
      this.implementationRandom = new Random(seedOf(seed, 1000037, implementation));
    }
    this.id = id;
    this.rate = -Math.log1p(-Math.min(1 - Number.EPSILON, effectiveness))
        * DETECTION_REFERENCE_SIZE;
    this.dailyDecay = this.share * dailyDecay;
    this.incidentalRate = incidentalRate
        ?? (this.rate * incidentalScale);
    this.hiddenNeedExpectation = expectedHiddenNeeds
        ?? this.initialNeeds({confidence: initialConfidence, scope});
  }

  /** Realize discoveries in order, preserving the process for each source. */
  private discoverQuestions({
    expected,
    source,
    project,
  }: {
    expected: number;
    source: DiscoverySource;
    project: InvestmentContext;
  }): number {
    const discovery = source === DiscoverySource.Feedback ? this.feedbackDiscovery : this.questionDiscovery;
    if (!discovery) {
      throw new Error('No feedback discovery process configured for this channel');
    }
    const {questionFactory, state} = this.execution!;
    const {process, random} = discovery;
    const count = process.count(Math.max(0, expected));
    for (let i = 0; i < count; i++) {
      project.add(questionFactory.discoverQuestion({
        source,
        rng: random,
        context: state.discoveryContext(),
      }));
      discovery.discovered++;
    }
    return count;
  }

  private discoverImplementation({probability, context}: {probability: number; context: InvestmentContext}): void {
    const {state, implementationFactory} = this.execution!;
    const availableWork = state.unidentifiedWork;
    if (!this.implementationRandom || availableWork <= 1e-9) return;
    const needs = implementationFactory.discoverImplementation({
      availableWork,
      probability: probability * this.configuration.implementationDiscoveryWeight,
      rng: this.implementationRandom,
    });
    for (const need of needs) {
      const identified = state.limitImplementation(need);
      if (!identified) break;
      context.add(identified);
      context.log({action: 'implementation_need_identified', details: {
        size: identified.remaining, ...identified.complexity, channel: need.channel,
      }});
    }
  }

  /** Discover existing uncertainty through implementation or review feedback. */
  discoverFeedback({probability, project}: {probability: number; project: InvestmentContext}): number {
    const expected = this.hiddenNeedExpectation * probability;
    this.hiddenNeedExpectation -= expected;
    return this.discoverQuestions({expected, source: DiscoverySource.Feedback, project});
  }

  /** Feedback while building, without a paid review investment. */
  incidentalFeedback({context: project, opportunities}: {context: InvestmentContext; opportunities: number}): void {
    const execution = this.execution;
    if (!execution || !execution.state.understoodScope) {
      return;
    }
    const {buildingRate, questionComplexity} = this.configuration;
    const size = complexityAdjustedSize(this.scope, questionComplexity);
    const effort = opportunities / buildingRate;
    const probability = -Math.expm1(-this.incidentalRate * effort / size);
    const found = this.discoverFeedback({probability, project});
    project.log({action: 'incidental', details: {channel: this.id, found}});
  }

  get discoveredFeedbackQuestions(): number {
    return this.feedbackDiscovery?.discovered ?? 0;
  }

  get discoveredQuestions(): number {
    return this.questionDiscovery.discovered;
  }

  private initialNeeds({confidence, scope}: {confidence: number | null; scope: number}): number {
    return confidence === null
        ? this.share * (this.configuration.density * scope)
        : this.share * -Math.log(confidence);
  }

  get questionComplexity(): number {
    return this.configuration.questionComplexity;
  }

  get expectedHiddenNeeds(): number {
    return this.hiddenNeedExpectation;
  }

  get confidence(): number {
    return Math.exp(-this.hiddenNeedExpectation);
  }

  confidenceWith({hiddenNeedExpectation}: DetectionChannel): number {
    return Math.exp(-(
        this.hiddenNeedExpectation + hiddenNeedExpectation));
  }

  private detectionSize(scope: number): number {
    return complexityAdjustedSize(scope, this.configuration.questionComplexity);
  }

  /** Detection rate per person-day against the currently understood extent. */
  get ratePerEffort(): number {
    return this.rate / this.detectionSize(Math.max(0, this.scope));
  }

  /** Hypothetical uncertainty after detection, without changing this channel. */
  forecastDetection({
    expectedHiddenNeeds, effort, includeDecay = true, scope = Math.max(0, this.scope),
  }: {
    expectedHiddenNeeds: number;
    effort: number;
    includeDecay?: boolean;
    scope?: number;
  }): {remainingHiddenNeeds: number; expectedDiscoveries: number} {
    const rate = this.rate / this.detectionSize(scope);
    const decay = includeDecay ? this.dailyDecay / this.configuration.capacity : 0;
    if (rate === 0) {
      return {remainingHiddenNeeds: expectedHiddenNeeds + decay * effort, expectedDiscoveries: 0};
    }
    const probability = -Math.expm1(-rate * effort);
    const remainingHiddenNeeds = expectedHiddenNeeds * (1 - probability) + decay / rate * probability;
    return {
      remainingHiddenNeeds,
      expectedDiscoveries: Math.max(0, expectedHiddenNeeds + decay * effort - remainingHiddenNeeds),
    };
  }

  hiddenNeedsAfterWaiting({expectedHiddenNeeds, effort}: {expectedHiddenNeeds: number; effort: number}): number {
    return expectedHiddenNeeds + this.dailyDecay / this.configuration.capacity * effort;
  }

  hiddenNeedsAfterDays({expectedHiddenNeeds, days}: {expectedHiddenNeeds: number; days: number}): number {
    return expectedHiddenNeeds + this.dailyDecay * days;
  }

  /** Effort to reach a local target, including setup and decay during setup. */
  private effortToReach({expectedHiddenNeeds, target}: {expectedHiddenNeeds: number; target: number}): number {
    if (expectedHiddenNeeds <= target + 1e-12) return 0;
    const rate = this.ratePerEffort;
    if (!(rate > 0)) return Infinity;
    const floor = (this.dailyDecay / this.configuration.capacity) / rate;
    if (floor >= target) return Infinity;
    const {setupCost} = this.configuration;
    return setupCost + Math.log((expectedHiddenNeeds + this.dailyDecay * setupCost - floor)
        / (target - floor)) / rate + 1e-8;
  }

  /** Outstanding effort without further decay, for the release obligation. */
  effortWithoutDecay({hiddenNeeds, target}: {hiddenNeeds: number; target: number}): number {
    if (hiddenNeeds <= target + 1e-12) return 0;
    const rate = this.ratePerEffort;
    return target <= 0 || !(rate > 0) ? Infinity
        : this.configuration.setupCost + Math.log(hiddenNeeds / target) / rate;
  }

  private durations(rate: number): number[] {
    return [0.125, 0.25, 0.5, 1, 2, 4].map(factor => factor / rate);
  }

  private estimate({expectedHiddenNeeds, effort, cost}: {
    expectedHiddenNeeds: number; effort: number; cost: number;
  }): DetectionEstimate {
    return {
      effort, cost,
      expectedDiscoveries: this.forecastDetection({expectedHiddenNeeds, effort, includeDecay: false}).expectedDiscoveries,
    };
  }

  /** Candidate investments, including the effort to reach the local confidence target. */
  private opportunities({expectedHiddenNeeds, target}: {expectedHiddenNeeds: number; target: number}): DetectionEstimate[] {
    const {setupCost} = this.configuration;
    const estimates = this.durations(this.ratePerEffort).map(effort => this.estimate({
      expectedHiddenNeeds, effort, cost: setupCost + effort,
    }));
    const total = this.effortToReach({expectedHiddenNeeds, target});
    if (Number.isFinite(total) && total > setupCost) {
      estimates.push(this.estimate({expectedHiddenNeeds, effort: total - setupCost, cost: total}));
    }
    return estimates;
  }

  /** Lowest total cost per unit of discovery probability. */
  private efficientEffort(scope: number): number {
    const rate = this.rate / this.detectionSize(scope);
    if (!(rate > 0)) throw Error('resource limit');
    let best = Infinity;
    let effort = Infinity;
    for (const active of this.durations(rate)) {
      const cost = (this.configuration.setupCost + active) / (-Math.expm1(-rate * active));
      if (cost < best) {
        best = cost;
        effort = active;
      }
    }
    return effort;
  }

  private get scope(): number {
    const {exposedWork, understoodScope} = this.execution!.state.resolutionContext();
    return isExisting(this.id) ? exposedWork : understoodScope - exposedWork;
  }

  private get actualScope(): number {
    const {state} = this.execution!;
    return state.fixedScope && !isExisting(this.id) ? state.actualRemaining : this.scope;
  }

  decayEnabled(workBuilt = 0): boolean {
    const {state} = this.execution!;
    return !state.fixedScope || !isExisting(this.id) ||
        this.configuration.initialConfidence !== null ||
        state.resolutionContext().exposedWork > 1e-9 || workBuilt > 0;
  }

  /** Existing and future uncertainty of the same kind share the work boundary. */
  connectCompanion(channel: DetectionChannel): void {
    check(!this.companion, 'detection companion already connected');
    this.companion = channel;
  }

  onWorking(event: InvestmentWorkEvent): void {
    const {actionDependentDecay, riskTransfersOnBuild} = this.configuration;
    const amount = event.kind === 'implementation' ? event.amount : 0;
    if (actionDependentDecay && this.decayEnabled(amount)) {
      this.addDependentDecay({effort: event.effort, futureConfidence: this.companion!.confidence});
    }
    if (isExisting(this.id) || !riskTransfersOnBuild || amount <= 0) return;
    const {state} = this.execution!;
    const remaining = state.fixedScope ? state.actualRemaining : Math.max(0, this.scope);
    const fraction = remaining > 0 ? Math.min(1, amount / remaining) : 1;
    this.transferTo({target: this.companion!, fractionOfHiddenNeeds: fraction});
  }

  onExecuted({event}: {event: QuestionResolvedEvent | ImplementationExecutedEvent}): void {
    if (event.kind === 'question' && event.scopeCorrection > 0 && !this.execution!.state.fixedScope) {
      this.addScope(event.scopeCorrection);
    }
  }

  /** Channels are assembled before project execution dependencies are available. */
  attachExecution(execution: DetectionExecution): void {
    check(!this.execution, 'detection execution already attached');
    this.execution = execution;
  }

  private get schedule(): DetectionScheduleConfig {
    return this.configuration.schedule ?? DEFAULT_SCHEDULE;
  }

  restoreSchedule({
      next,
      legacy,
      hasSnapshot,
    }: {
      next: number | undefined;
      legacy: DetectionPolicyState | undefined;
      hasSnapshot: boolean;
    }): void {
    if (this.schedule.trigger === 'economic') return;
    // Old snapshots stored one shared milestone. An unfinished period is
    // still due independently for every channel.
    check(!legacy || (Number.isSafeInteger(legacy.next) && legacy.next >= 0 &&
        typeof legacy.active === 'boolean' && (!legacy.active || legacy.next > 0)),
        'invalid examination policy state');
    const restored = next ?? (legacy && (legacy.active && !legacy.reviewed ?
        Math.max(0, legacy.next - 1) : legacy.next));
    check(!hasSnapshot || (restored !== undefined &&
        Number.isSafeInteger(restored) && restored >= 0),
        'scheduled examination snapshot requires policy state');
    this.nextMilestone = restored ?? 0;
  }

  snapshotSchedule(): number | undefined {
    return this.schedule.trigger === 'economic' ? undefined : this.nextMilestone;
  }

  get scheduledDetections(): number {
    return this.scheduledSessions;
  }

  private duePeriod({understoodScope, exposedWork}: ResolutionContext): {period: number; milestone: number} | undefined {
    const {trigger, interval} = this.schedule;
    if (trigger === 'economic' || interval === undefined) return undefined;
    const milestone = this.nextMilestone * interval;
    if (trigger === 'progress' && milestone >= 100 - 1e-9) return undefined;
    const position = trigger === 'time' ? this.execution!.state.elapsedDays :
        understoodScope > 1e-9 ? 100 * exposedWork / understoodScope : 100;
    return position + 1e-9 >= milestone
        ? {period: Math.floor((position + 1e-9) / interval), milestone} : undefined;
  }

  /** Refresh the persistent investment after each decision. */
  updateEconomicValue(day: number): void {
    if (this.lastUpdate !== undefined && this.execution && this.decayEnabled()) {
      this.idle(day - this.lastUpdate);
    }
    this.lastUpdate = day;
    this.selectedQuote = undefined;
    this.intervalAllocation = undefined;
  }

  restoreProgress(progress?: DetectionProgress): void {
    this.progress = progress && {...progress, assignees: [...(progress.assignees ?? [])]};
  }

  snapshotProgress(): DetectionProgress | undefined {
    return this.progress && {...this.progress, assignees: [...(this.progress.assignees ?? [])]};
  }

  private effortScaleForInterval(): number {
    const actual = this.actualScope;
    const scale = this.execution!.state.fixedScope && !isExisting(this.id)
        ? this.detectionSize(actual) / this.detectionSize(this.scope) : 1;
    return scale;
  }

  get assignedPeople(): readonly number[] {
    return this.progress?.assignees ?? [];
  }

  canAssign(person: number): boolean {
    const progress = this.progress;
    if (!progress) return true;
    if (!this.assignedPeople.length) return true;
    return !this.assignedPeople.includes(person) && progress.setupRemaining <= 1e-9 &&
        progress.effortRemaining > this.assignedPeople.length * WORK_INTERVAL + 1e-9;
  }

  assign({person, restored = false}: {person: number; restored?: boolean}): AssignmentActivity {
    if (restored) {
      check(this.assignedPeople.includes(person), 'invalid restored detection assignment');
      return {kind: 'detection', channel: this.id};
    }
    check(this.canAssign(person), 'detection cannot use another person');
    if (!this.progress) {
      const quote = this.selectedQuote ?? this.currentQuote();
      if (!quote) throw Error('detection is unavailable');
      this.progress = {
        setupRemaining: this.configuration.setupCost,
        effortRemaining: quote.effort,
        assignees: [],
      };
    }
    (this.progress.assignees ??= []).push(person);
    return {kind: 'detection', channel: this.id};
  }

  intervalCapacity(): number {
    const progress = this.progress;
    if (!progress) return 0;
    const scope = this.actualScope;
    const scale = this.effortScaleForInterval();
    this.intervalAllocation = {scope, scale};
    const capacity = this.assignedPeople.length * WORK_INTERVAL;
    // Setup is serial; an active session can use all its participants.
    return Math.min(capacity, progress.setupRemaining + progress.effortRemaining * scale);
  }

  assignmentEffort(): number {
    const progress = this.progress;
    if (progress) {
      return this.assignedPeople.length
          ? Math.max(0, Math.min(WORK_INTERVAL,
              progress.effortRemaining - this.assignedPeople.length * WORK_INTERVAL))
          : progress.setupRemaining + progress.effortRemaining;
    }
    return this.selectedQuote ? this.configuration.setupCost + this.selectedQuote.effort : 0;
  }

  marginalEconomicValue(): number {
    const execution = this.execution;
    const progress = this.progress;
    if (!execution || !progress || !this.assignedPeople.length) {
      return this.economicValue();
    }
    const effort = Math.min(progress.effortRemaining, this.assignedPeople.length * WORK_INTERVAL);
    const next = Math.min(progress.effortRemaining, effort + WORK_INTERVAL);
    if (next <= effort + 1e-9 || progress.setupRemaining > 1e-9) return -Infinity;
    const {releasePolicy, state} = execution;
    const estimates = [effort, next].map(effort => this.estimate({
      expectedHiddenNeeds: this.expectedHiddenNeeds, effort, cost: effort,
    }));
    const [before, after] = releasePolicy.releaseSavings({channel: this.id, estimates, interval: WORK_INTERVAL});
    const requiredForRelease = execution.readyForRelease();
    return this.investmentValue({
      expectedDiscoveries: after.expectedDiscoveries - before.expectedDiscoveries,
      releaseSavings: after.releaseSavings - before.releaseSavings,
      cost: next - effort,
      valuePerDiscovery: requiredForRelease ? 0 : this.valuePerDiscovery(state.resolutionContext()),
      requiredForRelease,
    });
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
    if (this.assignedPeople.length) return 'optional';
    if (this.needsImplementationDiscovery && this.configuration.implementationDiscoveryWeight > 0 &&
        this.economicValue() <= 0) {
      return 'required';
    }
    return 'optional';
  }

  economicValue(): number {
    if (this.selectedQuote === undefined) {
      this.selectedQuote = this.currentQuote() ?? null;
    }
    return this.selectedQuote?.value ?? -Infinity;
  }

  private currentQuote(): DetectionQuote | undefined {
    const execution = this.execution;
    if (!execution) {
      return undefined;
    }
    const requiredForRelease = execution.readyForRelease();
    const needsImplementation = !requiredForRelease && this.needsImplementationDiscovery &&
        this.configuration.implementationDiscoveryWeight > 0;
    const project = execution.state.resolutionContext();
    const ordinary = this.quote({project, requiredForRelease});
    // Preserve the former optional detection versus required implementation
    // discovery choices without placing two investments for the same channel.
    if (needsImplementation && (!ordinary || ordinary.value <= 0)) {
      const {understoodScope, exposedWork} = project;
      return {
        effort: this.efficientEffort(understoodScope - exposedWork),
        value: 0,
      };
    }
    return ordinary;
  }

  execute({context, effort: allocation = this.intervalCapacity()}: {context: InvestmentContext; effort?: number}): void {
    const progress = this.progress;
    if (!this.execution || !progress) throw Error('detection is unavailable');
    const scale = this.intervalAllocation?.scale ?? this.effortScaleForInterval();
    const scope = this.intervalAllocation?.scope ?? this.actualScope;
    const setup = Math.min(allocation, progress.setupRemaining, WORK_INTERVAL);
    const effort = Math.min(allocation - setup, progress.effortRemaining * scale);
    const cost = setup + effort;

    context.spend(cost);
    this.notifySpent(cost);
    progress.setupRemaining -= setup;
    progress.effortRemaining = scale > 0 ? Math.max(0, progress.effortRemaining - effort / scale) : 0;
    progress.spent = (progress.spent ?? 0) + effort + setup;
    const finished = progress.setupRemaining + progress.effortRemaining <= 1e-9;
    this.progress = finished ? undefined : progress;
    if (this.selectedQuote !== undefined) this.selectedQuote = null;
    if (effort <= 0 && !finished) return;

    context.defer(() => this.realizeDiscoveries({context, scope, effort, cost, progress, finished}));
  }

  private realizeDiscoveries({
    context, scope, effort, cost, progress, finished,
  }: {
    context: InvestmentContext;
    scope: number;
    effort: number;
    cost: number;
    progress: DetectionProgress;
    finished: boolean;
  }): void {
    const execution = this.execution!;
    const {state, listeners} = execution;
    const expected = effort > 0 ? this.applyDetectionDuringEffort({scope, effort, decayEnabled: false}) : 0;
    const found = this.discoverQuestions({expected, source: this.id, project: context});
    progress.found = (progress.found ?? 0) + found;
    if (finished) {
      const due = !execution.readyForRelease() ? this.duePeriod(state.resolutionContext()) : undefined;
      if (due) {
        this.nextMilestone = due.period + 1;
        this.scheduledSessions++;
      }
      context.log({action: 'review', details: {channel: this.id, found: progress.found, cost: progress.spent ?? 0,
        ...(due ? {milestone: due.milestone} : {})}});
    } else if (found) {
      context.log({action: 'detection_discovery', details: {channel: this.id, newQuestions: found}});
    }
    this.discoverImplementation({
      probability: effort > 0 ? -Math.expm1(-this.rate * effort / this.detectionSize(scope)) : 0,
      context,
    });
    const event: DetectionExecutedEvent = {
      investment: this, kind: 'detection', completed: false,
      channel: this.id, effort: cost, found,
    };
    for (const listener of listeners) {
      listener.onExecuted?.({event, context});
    }
  }

  private notifySpent(effort: number): void {
    for (const listener of this.execution!.listeners) {
      listener.onSpent?.({investment: this, kind: 'detection', channel: this.id, effort});
    }
  }

  private quote({project, requiredForRelease}: {project: ResolutionContext; requiredForRelease: boolean}): DetectionQuote | undefined {
    const {releasePolicy} = this.execution!;
    if ((!requiredForRelease && this.scope <= 1e-9) || !(this.ratePerEffort > 0)) return undefined;

    const expectedHiddenNeeds = this.expectedHiddenNeeds;
    const valuePerDiscovery = requiredForRelease ? 0 : this.valuePerDiscovery(project);
    const progress = this.progress;
    const estimates = progress ? [this.estimate({
      expectedHiddenNeeds,
      effort: progress.effortRemaining,
      cost: progress.effortRemaining + progress.setupRemaining,
    })] : this.opportunities({expectedHiddenNeeds, target: releasePolicy.detectionTarget(this.id)});
    const offers = releasePolicy.releaseSavings({channel: this.id, estimates});
    return bestBy(offers.map(offer => ({
      effort: offer.effort,
      value: this.investmentValue({...offer, valuePerDiscovery, requiredForRelease}),
    })), ({value}) => value);
  }

  /** Before release, compare net savings; mandatory detection ranks by savings per effort. */
  private investmentValue({
    expectedDiscoveries, releaseSavings, cost, valuePerDiscovery, requiredForRelease,
  }: {
    expectedDiscoveries: number;
    releaseSavings: number;
    cost: number;
    valuePerDiscovery: number;
    requiredForRelease: boolean;
  }): number {
    return requiredForRelease ? releaseSavings / cost
        : expectedDiscoveries * valuePerDiscovery + releaseSavings - this.configuration.priority * cost;
  }

  /** Expected savings from discovery now rather than later, plus any scheduled preference. */
  private valuePerDiscovery(project: ResolutionContext): number {
    const {questionFactory} = this.execution!;
    const {understoodScope} = project;
    const scopeLater = isExisting(this.id) || this.configuration.riskTransfersOnBuild
        ? understoodScope : 0;
    const early = questionFactory.estimateQuestion({source: this.id, size: this.scope}).remainingExpenditure(project);
    const late = questionFactory.estimateQuestion({source: this.id, size: scopeLater}).remainingExpenditure(project);
    const detectingNow = Math.min(early.now, early.later);
    const saved = Math.max(0, this.costOfWaiting({project, waiting: late.later}) - detectingNow);
    const scheduled = this.duePeriod(project) ? understoodScope / this.configuration.buildingRate : 0;
    return saved + scheduled;
  }

  private costOfWaiting(
    {
      project: {exposedWork, understoodScope},
      waiting,
    }: {
      project: ResolutionContext;
      waiting: number;
    },
  ): number {
    const {questionFactory, codeReview} = this.execution!;
    const {riskTransfersOnBuild, reviewRequired, reviewOpportunitiesPerWork, buildingRate} =
        this.configuration;
    const reviewCanDiscover = this.id === Channel.ExistingHow ||
        (this.id === Channel.FutureHow && riskTransfersOnBuild);
    if (!reviewRequired || !reviewCanDiscover ||
        understoodScope <= exposedWork) {
      return waiting;
    }

    // Approximate feedback at the midpoint of available review exposure.
    // Future hidden needs transfer during building and see half the opportunities.
    const availableWork = (understoodScope - exposedWork)
        * (this.id === Channel.FutureHow ? 0.5 : 1);
    const reviewExposure = understoodScope - availableWork / 2;
    const probability = reviewDiscoveryProbability({
      configuration: codeReview,
      exposedWork: reviewExposure,
      opportunities: reviewOpportunitiesPerWork * availableWork,
    });
    const review = questionFactory.estimateQuestion({source: DiscoverySource.Feedback, size: reviewExposure})
        .remainingExpenditure({exposedWork: reviewExposure, understoodScope});
    const feedbackCost = (reviewExposure - exposedWork) / buildingRate
        + Math.min(review.now, review.later);
    // Code review is paid in either alternative.
    return waiting + probability * (feedbackCost - waiting);
  }

  private addScope(scope: number): void {
    this.hiddenNeedExpectation += this.share * this.configuration.density * scope;
  }

  /** Future hidden needs can contribute to existing hidden needs. */
  private addDependentDecay({effort, futureConfidence}: {effort: number; futureConfidence: number}): void {
    const additionalHiddenNeeds = this.dailyDecay * effort / this.configuration.capacity;
    this.hiddenNeedExpectation += Math.max(
        0, additionalHiddenNeeds
        + futureConfidence * Math.expm1(-additionalHiddenNeeds));
  }

  private transferTo(
    {target, fractionOfHiddenNeeds}: {target: DetectionChannel; fractionOfHiddenNeeds: number},
  ): void {
    const transferred = this.hiddenNeedExpectation * fractionOfHiddenNeeds;
    this.hiddenNeedExpectation -= transferred;
    target.hiddenNeedExpectation += transferred;
  }

  private idle(days: number): void {
    this.hiddenNeedExpectation += this.dailyDecay * days;
  }

  /** Apply detection while hidden needs accumulate during the effort. */
  private applyDetectionDuringEffort(
    {scope, effort, decayEnabled}: {scope: number; effort: number; decayEnabled: boolean},
  ): number {
    const {remainingHiddenNeeds, expectedDiscoveries} = this.forecastDetection(
        {expectedHiddenNeeds: this.hiddenNeedExpectation, scope, effort, includeDecay: decayEnabled});
    this.hiddenNeedExpectation = remainingHiddenNeeds;
    return expectedDiscoveries;
  }
}

/** Construct the channels for a project, or unpopulated channels for need creation. */
export function createDetectionChannels({
  configuration: {channels},
  initial,
  seed = 0,
}: {
  configuration: DetectionConfig;
  initial?: {
    scope: number;
    acceptedWork: number;
    actualScope: number;
    fixedScope: boolean;
    snapshot?: Snapshot;
  };
  seed?: number;
}): ChannelValues<DetectionChannel> {
  const result = channelRecord(id => {
    const scope = !initial ? 0 : !initial.fixedScope ? initial.scope :
        isExisting(id) ? initial.acceptedWork : Math.max(0, initial.actualScope - initial.acceptedWork);
    const channel = new DetectionChannel({
      configuration: channels[id],
      id,
      initial: {scope, expectedHiddenNeeds: initial ? initial.snapshot?.hiddenNeeds[id] : 0},
      seed,
    });
    if (initial) {
      const {snapshot} = initial;
      channel.restoreSchedule({
        next: snapshot?.detectionSchedule?.[id],
        legacy: snapshot?.examinationPolicyState,
        hasSnapshot: !!snapshot,
      });
      channel.restoreProgress(snapshot?.detectionProgress?.[id]);
    }
    return channel;
  });
  result[Channel.ExistingWhat].connectCompanion(result[Channel.FutureWhat]);
  result[Channel.FutureWhat].connectCompanion(result[Channel.ExistingWhat]);
  result[Channel.ExistingHow].connectCompanion(result[Channel.FutureHow]);
  result[Channel.FutureHow].connectCompanion(result[Channel.ExistingHow]);
  return result;
}
