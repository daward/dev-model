import {Channel, DiscoverySource, WORK_INTERVAL} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import {check, complexityAdjustedSize} from '../common/utils.js';
import {PoissonProcess, Random, seedOf} from '../common/random.js';
import type {DetectionChannelConfig, DetectionConfig, DetectionScheduleConfig} from './types.js';
import {DEFAULT_SCHEDULE, DETECTION_REFERENCE_SIZE} from './configuration.js';
import {reviewDiscoveryProbability} from './code-review.js';
import type {CodeReviewConfig} from './types.js';
import type {DetectionReleaseRule, InvestmentWorkEvent, QuestionResolvedEvent, ImplementationExecutedEvent, Snapshot} from '../common/types.js';
import type {AssignmentActivity, ChannelValues, DetectionChannel as ChannelContract, Investment, NeedFactory, DetectionProgress, LegacyDetectionProgress, DetectionPolicyState, ResolutionContext, Project, InvestmentAvailability, InvestmentContext, InvestmentExecutionEvent, InvestmentListener} from '../common/types.js';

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

interface QuestionDiscovery {
  readonly process: PoissonProcess;
  readonly random: Random;
  discovered: number;
}

interface InitialExposure {
  readonly scope: number;
  readonly confidenceDeficit?: number;
}

/** Maintains confidence in an area of the project and detects alignment needs. */
export class DetectionChannel implements ChannelContract, Investment {
  private execution?: DetectionExecution;
  // Undefined: not evaluated this interval.
  private selectedValue?: number;
  private lastUpdate?: number;
  private intervalScope?: number;
  private progress?: DetectionProgress;
  readonly id: Channel;
  private readonly configuration: DetectionChannelConfig;
  private nextMilestone: number;
  private scheduledSessions = 0;
  private readonly rate: number;
  private readonly dailyDecay: number;
  private readonly incidentalRate: number;
  private companion?: DetectionChannel;
  // What and how share the initial confidence deficit and subsequent decay.
  private readonly share = 0.5;
  /** Negative log confidence; also used as the discovery-process mean. */
  private deficit: number;
  private readonly questionDiscovery: QuestionDiscovery;
  private readonly feedbackDiscovery?: QuestionDiscovery;
  private readonly implementationRandom?: Random;

  constructor(
    {
      configuration,
      id,
      initial: {confidenceDeficit, scope},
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
    // Progress-based reviews of existing work start at the first nonzero milestone.
    this.nextMilestone = this.schedule.trigger === 'progress' && isExisting(id) ? 1 : 0;
    this.rate = -Math.log1p(-Math.min(1 - Number.EPSILON, effectiveness))
        * DETECTION_REFERENCE_SIZE;
    this.dailyDecay = this.share * dailyDecay;
    this.incidentalRate = incidentalRate
        ?? (this.rate * incidentalScale);
    this.deficit = confidenceDeficit
        ?? this.initialDeficit({confidence: initialConfidence, scope});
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
    const expected = this.deficit * probability;
    this.deficit -= expected;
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

  private initialDeficit({confidence, scope}: {confidence: number | null; scope: number}): number {
    return confidence === null
        ? this.share * (this.configuration.density * scope)
        : this.share * -Math.log(confidence);
  }

  get questionComplexity(): number {
    return this.configuration.questionComplexity;
  }

  get confidenceDeficit(): number {
    return this.deficit;
  }

  get confidence(): number {
    return Math.exp(-this.deficit);
  }

  confidenceWith({deficit}: DetectionChannel): number {
    return Math.exp(-(
        this.deficit + deficit));
  }

  private detectionSize(scope: number): number {
    return complexityAdjustedSize(scope, this.configuration.questionComplexity);
  }

  /** A session takes at least one simulation interval. */
  private get duration(): number {
    return Math.max(WORK_INTERVAL, this.configuration.duration);
  }

  /** A full session with one person realizes the configured effectiveness
   * at reference size. Quadratic coordination overhead makes four participants
   * the peak of the team's detection rate, not a hard staffing limit. */
  private detectionRate({scope, people = 1}: {scope: number; people?: number}): number {
    const peak = 4;
    const effectivePeople = people / (1 + (people - 1) ** 2 / (peak ** 2 - 1));
    return this.rate * effectivePeople / (this.detectionSize(Math.max(0, scope)) * this.duration);
  }

  get ratePerEffort(): number {
    return this.detectionRate({scope: this.scope});
  }

  /** Forecast confidence restoration over a fixed elapsed duration. */
  forecastDetection({
    confidenceDeficit, duration, people, includeDecay = true, scope = this.scope,
  }: {
    confidenceDeficit: number;
    duration: number;
    people: number;
    includeDecay?: boolean;
    scope?: number;
  }): {remainingConfidenceDeficit: number; expectedDiscoveries: number} {
    const rate = this.detectionRate({scope, people});
    const decay = includeDecay ? this.dailyDecay : 0;
    if (rate === 0) {
      return {remainingConfidenceDeficit: confidenceDeficit + decay * duration, expectedDiscoveries: 0};
    }
    const probability = -Math.expm1(-rate * duration);
    const remainingConfidenceDeficit = confidenceDeficit * (1 - probability) + decay / rate * probability;
    return {
      remainingConfidenceDeficit,
      expectedDiscoveries: Math.max(0, confidenceDeficit + decay * duration - remainingConfidenceDeficit),
    };
  }

  confidenceDeficitAfterDays({confidenceDeficit, days}: {confidenceDeficit: number; days: number}): number {
    return confidenceDeficit + this.dailyDecay * days;
  }

  /** Continuous lower bound on person-days needed to meet the release target. */
  effortWithoutDecay({confidenceDeficit, target}: {confidenceDeficit: number; target: number}): number {
    if (confidenceDeficit <= target + 1e-12) return 0;
    const rate = this.ratePerEffort;
    return target <= 0 || !(rate > 0) ? Infinity : Math.log(confidenceDeficit / target) / rate;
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

  /** Existing and future confidence of the same kind share the work boundary. */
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
    this.transferTo({target: this.companion!, fractionOfDeficit: fraction});
  }

  onExecuted({event}: {event: QuestionResolvedEvent | ImplementationExecutedEvent}): void {
    if (event.kind !== 'question') return;
    // A provisional decision leaves part of its affected area without research.
    // This adds to the confidence gap independently of environmental decay.
    this.deficit += this.share * this.configuration.density * (event.unresearchedWork?.[this.id] ?? 0);
    if (event.scopeCorrection > 0 && !this.execution!.state.fixedScope) {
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
    this.nextMilestone = Math.max(this.nextMilestone, restored ?? 0);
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
      this.decayConfidence(day - this.lastUpdate);
    }
    this.lastUpdate = day;
    this.selectedValue = undefined;
    this.intervalScope = undefined;
  }

  restoreProgress(progress?: DetectionProgress | LegacyDetectionProgress): void {
    if (!progress) return;
    const {assignees = [], spent, found} = progress;
    const remainingDuration = 'remainingDuration' in progress ? progress.remainingDuration :
        progress.setupRemaining + progress.effortRemaining / Math.max(1, assignees.length);
    this.progress = {remainingDuration, assignees: [...assignees], spent, found};
  }

  snapshotProgress(): DetectionProgress | undefined {
    return this.progress && {...this.progress, assignees: [...(this.progress.assignees ?? [])]};
  }

  get assignedPeople(): readonly number[] {
    return this.progress?.assignees ?? [];
  }

  canAssign(person: number): boolean {
    return !this.progress ||
        (this.progress.remainingDuration > 1e-9 && !this.assignedPeople.includes(person));
  }

  assign({person, restored = false}: {person: number; restored?: boolean}): AssignmentActivity {
    if (restored) {
      check(this.assignedPeople.includes(person), 'invalid restored detection assignment');
      return {kind: 'detection', channel: this.id};
    }
    check(this.canAssign(person), 'detection cannot use another person');
    this.progress ??= {remainingDuration: this.duration, assignees: []};
    (this.progress.assignees ??= []).push(person);
    return {kind: 'detection', channel: this.id};
  }

  intervalCapacity(): number {
    const progress = this.progress;
    if (!progress) return 0;
    this.intervalScope = this.actualScope;
    return this.assignedPeople.length * Math.min(WORK_INTERVAL, progress.remainingDuration);
  }

  /** Each additional participant commits to the remaining session duration. */
  assignmentEffort(): number {
    return this.progress?.remainingDuration ?? this.duration;
  }

  marginalEconomicValue(): number {
    if (!this.execution || !this.progress) return this.economicValue();
    const people = this.assignedPeople.length;
    if (!people) return this.economicValue();
    return this.valueOfAdditionalPerson({duration: this.progress.remainingDuration, people});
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
    if (this.selectedValue === undefined) {
      this.selectedValue = this.currentValue();
    }
    return this.selectedValue;
  }

  private currentValue(): number {
    const execution = this.execution;
    if (!execution || !(this.ratePerEffort > 0)) return -Infinity;
    const requiredForRelease = execution.readyForRelease();
    if (!requiredForRelease && this.scope <= 1e-9) return -Infinity;
    let value = this.valueOfAdditionalPerson({duration: this.assignmentEffort(), people: 0});
    if (!requiredForRelease && !this.progress && this.schedule.trigger !== 'economic') {
      const project = execution.state.resolutionContext();
      if (this.duePeriod(project)) value += project.understoodScope / this.configuration.buildingRate;
    }
    if (!requiredForRelease && this.needsImplementationDiscovery &&
        this.configuration.implementationDiscoveryWeight > 0 && value <= 0) return 0;
    return value;
  }

  execute({context, effort = this.intervalCapacity()}: {context: InvestmentContext; effort?: number}): void {
    const progress = this.progress;
    if (!this.execution || !progress) throw Error('detection is unavailable');
    const scope = this.intervalScope ?? this.actualScope;
    const people = this.assignedPeople.length;
    check(people > 0, 'detection requires participants');
    const duration = Math.min(progress.remainingDuration, effort / people);
    const cost = duration * people;

    context.spend(cost);
    this.notifySpent(cost);
    progress.remainingDuration = Math.max(0, progress.remainingDuration - duration);
    progress.spent = (progress.spent ?? 0) + cost;
    const finished = progress.remainingDuration <= 1e-9;
    this.progress = finished ? undefined : progress;
    this.selectedValue = undefined;
    if (duration <= 0 && !finished) return;

    context.defer(() => this.realizeDiscoveries({context, scope, duration, people, progress, finished}));
  }

  private realizeDiscoveries({
    context, scope, duration, people, progress, finished,
  }: {
    context: InvestmentContext;
    scope: number;
    duration: number;
    people: number;
    progress: DetectionProgress;
    finished: boolean;
  }): void {
    const {state, listeners} = this.execution!;
    const {remainingConfidenceDeficit, expectedDiscoveries} = this.forecastDetection({
      confidenceDeficit: this.deficit, scope, duration, people, includeDecay: false,
    });
    this.deficit = remainingConfidenceDeficit;
    const found = this.discoverQuestions({expected: expectedDiscoveries, source: this.id, project: context});
    progress.found = (progress.found ?? 0) + found;
    if (finished) {
      const due = !this.execution!.readyForRelease() ? this.duePeriod(state.resolutionContext()) : undefined;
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
      probability: -Math.expm1(-this.detectionRate({scope, people}) * duration),
      context,
    });
    const event: DetectionExecutedEvent = {
      investment: this, kind: 'detection', completed: false,
      channel: this.id, effort: duration * people, found,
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

  /** Compare the incremental benefit of one more participant over the
   * same remaining elapsed duration, including that person's full cost. */
  private valueOfAdditionalPerson({duration, people}: {duration: number; people: number}): number {
    const {releasePolicy, state} = this.execution!;
    const requiredForRelease = this.execution!.readyForRelease();
    const expected = (count: number) => this.forecastDetection({
      confidenceDeficit: this.deficit, duration, people: count, includeDecay: false,
    }).expectedDiscoveries;
    // Earliest possible implementation completion, holding current exposure
    // fixed for this estimate. Compare optional detection at the same time.
    const {capacity, buildingRate} = this.configuration;
    const horizon = requiredForRelease ? 0
        : Math.max(0, state.remainingWork / (capacity * buildingRate) - duration);
    const savings = (count: number) => releasePolicy.releaseSavings({
      channel: this.id, duration, people: count, horizon,
    });
    return this.investmentValue({
      expectedDiscoveries: expected(people + 1) - expected(people),
      releaseSavings: savings(people + 1) - (people > 0 || !requiredForRelease ? savings(people) : 0),
      cost: duration,
      valuePerDiscovery: requiredForRelease ? 0 : this.valuePerDiscovery(state.resolutionContext()),
      requiredForRelease,
    });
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

  /** Expected savings from discovery now rather than later. */
  private valuePerDiscovery(project: ResolutionContext): number {
    const {questionFactory} = this.execution!;
    const {understoodScope} = project;
    const scopeLater = isExisting(this.id) || this.configuration.riskTransfersOnBuild
        ? understoodScope : 0;
    const early = questionFactory.estimateQuestion({source: this.id, size: this.scope}).remainingExpenditure(project);
    const late = questionFactory.estimateQuestion({source: this.id, size: scopeLater}).remainingExpenditure(project);
    const detectingNow = Math.min(early.now, early.later);
    return Math.max(0, this.costOfWaiting({project, waiting: late.later}) - detectingNow);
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
    // Future confidence deficit transfers during building and sees half the feedback opportunities.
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
    this.deficit += this.share * this.configuration.density * scope;
  }

  /** Low future confidence contributes to existing-work confidence decay. */
  private addDependentDecay({effort, futureConfidence}: {effort: number; futureConfidence: number}): void {
    const additionalDeficit = this.dailyDecay * effort / this.configuration.capacity;
    this.deficit += Math.max(
        0, additionalDeficit
        + futureConfidence * Math.expm1(-additionalDeficit));
  }

  private transferTo(
    {target, fractionOfDeficit}: {target: DetectionChannel; fractionOfDeficit: number},
  ): void {
    const transferred = this.deficit * fractionOfDeficit;
    this.deficit -= transferred;
    target.deficit += transferred;
  }

  private decayConfidence(days: number): void {
    this.deficit += this.dailyDecay * days;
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
      initial: {scope, confidenceDeficit: initial ? initial.snapshot?.hiddenNeeds[id] : 0},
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
