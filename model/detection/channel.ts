import {Channel, DiscoverySource, WORK_INTERVAL} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import {check, complexityAdjustedSize, bestBy} from '../common/utils.js';
import {PoissonProcess, Random, seedOf} from '../common/random.js';
import type {DetectionChannelConfig, DetectionConfig, DetectionScheduleConfig} from './types.js';
import {DETECTION_REFERENCE_SIZE} from './configuration.js';
import {DetectionProjection} from './projection.js';
import {reviewDiscoveryProbability} from './code-review.js';
import type {CodeReviewConfig} from './types.js';
import type {DetectionReleaseRule, InvestmentWorkEvent, QuestionResolvedEvent, ImplementationExecutedEvent, Snapshot} from '../common/types.js';
import type {AssignmentActivity, ChannelValues, Detection, DetectionChannel as ChannelContract, NeedFactory, DetectionProgress, DetectionPolicyState, ImplementationNeed, ResolutionContext, Project, InvestmentAvailability, InvestmentContext, InvestmentExecutionEvent, InvestmentListener} from '../common/types.js';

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
  readonly implementationDiscovery?: boolean;
}

interface DetectionContext {
  readonly project: ResolutionContext;
  readonly needs: Pick<NeedFactory, 'estimateQuestion'>;
  readonly codeReview: CodeReviewConfig;
  readonly releasePolicy: DetectionReleaseRule;
  readonly requiredForRelease: boolean;
}

interface InitialExposure {
  readonly scope: number;
  readonly expectedHiddenNeeds?: number;
}

/** A source of hidden alignment needs and the capability to discover them. */
export class DetectionChannel implements ChannelContract, Detection {
  private execution?: DetectionExecution;
  private selectedQuote?: DetectionQuote;
  private quoteDetermined = false;
  private lastUpdate?: number;
  private allocatedScope?: number;
  private allocatedScale?: number;
  private progress?: DetectionProgress;
  private readonly listeners: InvestmentListener<DetectionExecutedEvent>[] = [];
  readonly id: Channel;
  readonly setupCost: number;
  readonly questionComplexity: number;
  private readonly priority: number;
  private readonly schedule: DetectionScheduleConfig;
  private nextMilestone = 0;
  private scheduledSessions = 0;
  private readonly rate: number;
  private readonly dailyDecay: number;
  private readonly capacity: number;
  private readonly density: number;
  private readonly incidentalRate: number;
  private readonly riskTransfersOnBuild: boolean;
  private readonly actionDependentDecay: boolean;
  private readonly initialConfidence: number | null;
  private companion?: DetectionChannel;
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

  constructor(
    {
      configuration: {
        implementationDiscoveryWeight,
        riskTransfersOnBuild,
        actionDependentDecay,
        reviewRequired,
        reviewOpportunitiesPerWork,
        buildingRate,
        priority,
        schedule,
        setupCost,
        effectiveness,
        dailyDecay,
        capacity,
        questionComplexity,
        density,
        incidentalRate,
        incidentalScale,
        initialConfidence,
      },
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
    this.implementationDiscoveryWeight = implementationDiscoveryWeight;
    check(Number.isFinite(this.implementationDiscoveryWeight) &&
        this.implementationDiscoveryWeight >= 0 && this.implementationDiscoveryWeight <= 1,
        'invalid implementation discovery weight');
    if (this.implementationDiscoveryWeight > 0) {
      this.implementationRandom = new Random(seedOf(seed, 1000037, implementation));
    }
    this.id = id;
    this.riskTransfersOnBuild = riskTransfersOnBuild;
    this.actionDependentDecay = actionDependentDecay;
    this.initialConfidence = initialConfidence;
    this.reviewRequired = reviewRequired;
    this.reviewOpportunitiesPerWork = reviewOpportunitiesPerWork;
    this.buildingRate = buildingRate;
    this.priority = priority;
    this.schedule = schedule ?? {trigger: 'economic'};
    const {trigger, interval} = this.schedule;
    check(['economic', 'progress', 'time'].includes(trigger) &&
        (trigger === 'economic' ? interval === undefined :
          interval !== undefined && Number.isFinite(interval) &&
          interval >= 0.01 && (trigger !== 'progress' || interval <= 100)),
        'invalid examination policy');
    this.setupCost = setupCost;
    const name = Object.entries(Channel).find(([, channel]) => channel === id)?.[0];
    check(Number.isFinite(effectiveness) && effectiveness >= 0 && effectiveness <= 1,
        `invalid configuration: ${name} detection effectiveness must be between 0 and 1`);
    check(Number.isFinite(this.setupCost) && this.setupCost >= 0,
        `invalid configuration: ${name} detection setup cost must be finite and nonnegative`);
    check(Number.isFinite(this.priority) && this.priority > 0,
        `invalid configuration: ${name} detection priority must be finite and positive`);
    this.rate = -Math.log1p(-Math.min(1 - Number.EPSILON, effectiveness))
        * DETECTION_REFERENCE_SIZE;
    this.dailyDecay = this.share * dailyDecay;
    this.capacity = capacity;
    this.questionComplexity = questionComplexity;
    this.density = density;
    this.incidentalRate = incidentalRate
        ?? (this.rate * incidentalScale);
    this.hiddenNeedExpectation = expectedHiddenNeeds
        ?? this.initialNeeds({confidence: initialConfidence, scope});
  }

  /** Realize discoveries in order, preserving the process across investments. */
  discoverQuestions({expected, addQuestion}: {expected: number; addQuestion: (random: Random) => void}): number {
    const count = this.discoveryProcess.count(Math.max(0, expected));
    for (let i = 0; i < count; i++) {
      addQuestion(this.consequenceRandom);
      this.discoveries++;
    }
    return count;
  }

  private discoverImplementation(
    {
      availableWork,
      probability,
      factory,
    }: {
      availableWork: number;
      probability: number;
      factory: Pick<NeedFactory, 'discoverImplementation'>;
    },
  ): ImplementationNeed[] {
    if (!this.implementationRandom || availableWork <= 1e-9) {
      return [];
    }
    return factory.discoverImplementation({
      availableWork,
      probability: probability * this.implementationDiscoveryWeight,
      rng: this.implementationRandom,
    });
  }

  discoverFeedbackQuestions({expected, addQuestion}: {expected: number; addQuestion: (random: Random) => void}): number {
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
  incidentalFeedback({context: project, opportunities}: {context: InvestmentContext; opportunities: number}): void {
    const execution = this.execution;
    if (!execution || !execution.state.understoodScope) {
      return;
    }
    const expected = this.learnByDoing({
      effort: opportunities / this.buildingRate,
      scope: this.scope,
    });
    project.log({action: 'incidental', details: {
      channel: this.id,
      found: this.discoverFeedbackQuestions({
        expected,
        addQuestion: random => {
          project.add(execution.questionFactory.discoverQuestion(
              {source: DiscoverySource.Feedback, rng: random, context: execution.state.discoveryContext()}));
        },
      }),
    }});
  }

  get discoveredFeedbackQuestions(): number {
    return this.feedbackDiscoveries;
  }

  get discoveredQuestions(): number {
    return this.discoveries;
  }

  private initialNeeds({confidence, scope}: {confidence: number | null; scope: number}): number {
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

  confidenceWith({hiddenNeedExpectation}: DetectionChannel): number {
    return Math.exp(-(
        this.hiddenNeedExpectation + hiddenNeedExpectation));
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
  effortScale({estimatedScope, actualScope}: {estimatedScope: number; actualScope: number}): number {
    return this.projection(estimatedScope).effortScaleTo(
        this.projection(actualScope));
  }

  discoveryProbability({scope, effort}: {scope: number; effort: number}): number {
    return this.projection(scope).discoveryProbability(effort);
  }

  efficientEffort(scope: number): number {
    return this.projection(scope).efficientEffort();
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
        this.initialConfidence !== null ||
        state.resolutionContext().exposedWork > 1e-9 || workBuilt > 0;
  }

  /** Existing and future uncertainty of the same kind share the work boundary. */
  connectCompanion(channel: DetectionChannel): void {
    check(!this.companion, 'detection companion already connected');
    this.companion = channel;
  }

  onWorking(event: InvestmentWorkEvent): void {
    const amount = event.kind === 'implementation' ? event.amount : 0;
    if (this.actionDependentDecay && this.decayEnabled(amount)) {
      this.addDependentDecay({effort: event.effort, futureConfidence: this.companion!.confidence});
    }
    if (isExisting(this.id) || !this.riskTransfersOnBuild || amount <= 0) return;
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
    this.listeners.push(...execution.listeners);
  }

  get channel(): Channel {
    return this.id;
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

  private schedulePosition({project: {understoodScope, exposedWork}, day}: {project: ResolutionContext; day: number}): number {
    return this.schedule.trigger === 'time' ? day :
        understoodScope > 1e-9 ? 100 * exposedWork / understoodScope : 100;
  }

  private dueMilestone({project, day}: {project: ResolutionContext; day: number}): number | undefined {
    const {trigger, interval} = this.schedule;
    if (trigger === 'economic' || interval === undefined) return undefined;
    const milestone = this.nextMilestone * interval;
    if (trigger === 'progress' && milestone >= 100 - 1e-9) return undefined;
    return this.schedulePosition({project, day}) + 1e-9 >= milestone ? milestone : undefined;
  }

  /** A due checkpoint values discovery at the estimated cost of building the
   * project, in addition to its ordinary expected savings. This is deliberate
   * process preference, not an estimate of additional realized savings.
   */
  private scheduledDiscoveryValue(project: ResolutionContext): number {
    return this.dueMilestone({project, day: this.lastUpdate ?? 0}) === undefined ? 0 :
        project.understoodScope / this.buildingRate;
  }

  private serviceMilestone({project, day}: {project: ResolutionContext; day: number}): number | undefined {
    const milestone = this.dueMilestone({project, day});
    if (milestone !== undefined) {
      this.nextMilestone = Math.floor((this.schedulePosition({project, day}) + 1e-9) /
          this.schedule.interval!) + 1;
      this.scheduledSessions++;
    }
    return milestone;
  }

  /** Refresh the persistent investment after each decision. */
  updateEconomicValue(day: number): void {
    if (this.lastUpdate !== undefined && this.execution && this.decayEnabled()) {
      this.idle(day - this.lastUpdate);
    }
    this.lastUpdate = day;
    this.selectedQuote = undefined;
    this.quoteDetermined = false;
    this.allocatedScope = undefined;
    this.allocatedScale = undefined;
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
        ? this.effortScale({estimatedScope: this.scope, actualScope: actual}) : 1;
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
        setupRemaining: this.setupCost,
        effortRemaining: quote.effort,
        implementationDiscovery: quote.implementationDiscovery,
        assignees: [],
      };
    }
    (this.progress.assignees ??= []).push(person);
    return {kind: 'detection', channel: this.id};
  }

  intervalCapacity(): number {
    const progress = this.progress;
    if (!progress) return 0;
    this.allocatedScope = this.actualScope;
    this.allocatedScale = this.effortScaleForInterval();
    const capacity = this.assignedPeople.length * WORK_INTERVAL;
    // Setup is serial; an active session can use all its participants.
    return Math.min(capacity, progress.setupRemaining + progress.effortRemaining * this.allocatedScale);
  }

  assignmentEffort(): number {
    const progress = this.progress;
    if (progress) {
      return this.assignedPeople.length
          ? Math.max(0, Math.min(WORK_INTERVAL,
              progress.effortRemaining - this.assignedPeople.length * WORK_INTERVAL))
          : progress.setupRemaining + progress.effortRemaining;
    }
    return this.selectedQuote ? this.setupCost + this.selectedQuote.effort : 0;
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
    const projection = this.projection(Math.max(0, this.scope));
    const estimates = [effort, next].map(effort => ({
      effort, cost: effort,
      expectedDiscoveries: projection.project({expectedHiddenNeeds: this.expectedHiddenNeeds, effort, includeDecay: false}).expectedDiscoveries,
    }));
    const [before, after] = releasePolicy.releaseSavings({channel: this.id, estimates, interval: WORK_INTERVAL});
    const saved = after.releaseSavings - before.releaseSavings;
    if (execution.readyForRelease()) return saved / (next - effort);
    const value = this.valuePerDiscovery({
      project: state.resolutionContext(), needs: execution.questionFactory,
      codeReview: execution.codeReview, releasePolicy,
      requiredForRelease: false,
    });
    return (value + this.scheduledDiscoveryValue(state.resolutionContext())) *
        (after.expectedDiscoveries - before.expectedDiscoveries) +
        saved - this.priority * (next - effort);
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
    if (this.needsImplementationDiscovery && this.implementationDiscoveryWeight > 0 &&
        this.economicValue() <= 0) {
      return 'required';
    }
    return 'optional';
  }

  economicValue(): number {
    if (!this.quoteDetermined) {
      this.quoteDetermined = true;
      this.selectedQuote = this.currentQuote();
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
        this.implementationDiscoveryWeight > 0;
    const ordinary = this.ordinaryQuote(execution);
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
      releasePolicy: execution.releasePolicy,
      requiredForRelease: execution.readyForRelease(),
    });
  }

  execute({project, effort: allocation = this.intervalCapacity()}: {project: InvestmentContext; effort?: number}): void {
    const execution = this.execution;
    if (!execution || !this.progress) {
      throw Error('detection is unavailable');
    }
    const {state} = execution;
    const progress = this.progress;
    const overhead = Math.min(allocation, progress.setupRemaining, WORK_INTERVAL);
    progress.setupRemaining -= overhead;
    project.spend({effort: overhead, work: () => {}});
    this.notifySpent(overhead);
    const scale = this.allocatedScale ?? this.effortScaleForInterval();
    const effort = Math.min(allocation - overhead, progress.effortRemaining * scale);
    progress.effortRemaining = scale > 0 ? Math.max(0, progress.effortRemaining - effort / scale) : 0;
    const finished = progress.setupRemaining + progress.effortRemaining <= 1e-9;
    this.progress = finished ? undefined : progress;
    const actualScope = this.allocatedScope ?? this.actualScope;
    project.spend({effort, work: () => {}});
    this.notifySpent(effort);
    progress.spent = (progress.spent ?? 0) + effort + overhead;
    this.selectedQuote = undefined;
    if (effort <= 0 && !finished) return;
    project.complete(() => {
      const expected = effort > 0 ? this.applyDetectionDuringEffort({scope: actualScope, effort, decayEnabled: false}) : 0;
      const found = this.discoverQuestions({
        expected,
        addQuestion: random => {
          project.add(execution.questionFactory.discoverQuestion(
              {source: this.id, rng: random, context: state.discoveryContext()}));
        },
      });
      progress.found = (progress.found ?? 0) + found;
      if (finished) {
        const milestone = !execution.readyForRelease()
            ? this.serviceMilestone({project: state.resolutionContext(), day: (this.lastUpdate ?? 0) + WORK_INTERVAL})
            : undefined;
        project.log({action: 'review', details: {channel: this.id, found: progress.found, cost: progress.spent ?? 0,
          ...(milestone !== undefined ? {milestone} : {})}});
      } else if (found) {
        project.log({action: 'detection_discovery', details: {channel: this.id, newQuestions: found}});
      }
      const needs = this.discoverImplementation({
        availableWork: state.unidentifiedWork,
        probability: effort > 0 ? this.discoveryProbability({scope: actualScope, effort}) : 0,
        factory: execution.implementationFactory,
      });
      for (const need of needs) {
        const identified = state.limitImplementation(need);
        if (!identified) {
          break;
        }
        project.add(identified);
        project.log({action: 'implementation_need_identified', details: {
          size: identified.remaining, ...identified.complexity, channel: need.channel,
        }});
      }
      const event: DetectionExecutedEvent = {
        investment: this, kind: 'detection', completed: false,
        channel: this.id, effort: effort + overhead, found,
      };
      for (const listener of this.listeners) {
        listener.onExecuted?.({event, context: project});
      }
    });
  }

  private notifySpent(effort: number): void {
    for (const listener of this.listeners) {
      listener.onSpent?.({investment: this, kind: 'detection', channel: this.id, effort});
    }
  }

  private quote(context: DetectionContext): DetectionQuote | undefined {
    const {releasePolicy, requiredForRelease} = context;
    const scope = Math.max(0, this.scope);
    const projection = this.projection(scope);
    if ((!requiredForRelease && scope <= 1e-9) || !projection.possible) {
      return undefined;
    }
    const value = this.valuePerDiscovery(context) + (requiredForRelease ? 0 :
        this.scheduledDiscoveryValue(context.project));
    const progress = this.progress;
    const estimates = progress ? [{
      effort: progress.effortRemaining,
      cost: progress.effortRemaining + progress.setupRemaining,
      expectedDiscoveries: projection.project({
        expectedHiddenNeeds: this.expectedHiddenNeeds,
        effort: progress.effortRemaining,
        includeDecay: false,
      }).expectedDiscoveries,
    }] : projection.opportunities(this.expectedHiddenNeeds);
    // The exact local confidence target is also a candidate, when attainable.
    const total = projection.effortToReach({
      expectedHiddenNeeds: this.expectedHiddenNeeds,
      target: releasePolicy.detectionTarget(this.id),
    });
    if (!progress && Number.isFinite(total) && total > projection.setupCost) {
      const effort = total - projection.setupCost;
      estimates.push({effort, cost: total, expectedDiscoveries:
          projection.project({expectedHiddenNeeds: this.expectedHiddenNeeds, effort, includeDecay: false}).expectedDiscoveries});
    }
    const investments = releasePolicy.releaseSavings({channel: this.id, estimates}).map(({effort, releaseSavings, cost, expectedDiscoveries}) => ({
      effort,
      // Before release, value avoided rework and detection expenditure in
      // person-days. Once detection is mandatory, favor savings per effort,
      // even if none of the options has a positive net return.
      value: requiredForRelease ? releaseSavings / cost
        : expectedDiscoveries * value + releaseSavings - this.priority * cost,
    }));
    return bestBy(investments, ({value}) => value);
  }

  /** Expected savings from discovery now instead of later feedback. */
  private valuePerDiscovery(context: DetectionContext): number {
    const {project, needs} = context;
    const {exposedWork, understoodScope} = project;
    const scopeNow = isExisting(this.id) ? exposedWork : understoodScope - exposedWork;
    const scopeLater = isExisting(this.id) || this.riskTransfersOnBuild
        ? understoodScope : 0;
    const early = needs.estimateQuestion({source: this.id, size: scopeNow}).remainingExpenditure(project);
    const late = needs.estimateQuestion({source: this.id, size: scopeLater}).remainingExpenditure(project);
    const detectingNow = Math.min(early.now, early.later);
    return Math.max(0, this.costOfWaiting({context, waiting: late.later}) - detectingNow);
  }

  private costOfWaiting(
    {
      context: {project: {exposedWork, understoodScope}, needs, codeReview},
      waiting,
    }: {
      context: DetectionContext;
      waiting: number;
    },
  ): number {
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
    const probability = reviewDiscoveryProbability({
      configuration: codeReview,
      exposedWork: reviewExposure,
      opportunities: this.reviewOpportunitiesPerWork * availableWork,
    });
    const review = needs.estimateQuestion({source: DiscoverySource.Feedback, size: reviewExposure})
        .remainingExpenditure({exposedWork: reviewExposure, understoodScope});
    const feedbackCost = (reviewExposure - exposedWork) / this.buildingRate
        + Math.min(review.now, review.later);
    // Code review is paid in either alternative.
    return waiting + probability * (feedbackCost - waiting);
  }

  private addScope(scope: number): void {
    this.hiddenNeedExpectation += this.share * this.density * scope;
  }

  /** Future hidden needs can contribute to existing hidden needs. */
  private addDependentDecay({effort, futureConfidence}: {effort: number; futureConfidence: number}): void {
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

  learnByDoing({effort, scope}: {effort: number; scope: number}): number {
    const size = complexityAdjustedSize(scope, this.questionComplexity);
    return this.applyDetection(
        -Math.expm1(-this.incidentalRate * effort / size));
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
  applyDetectionDuringEffort(
    {scope, effort, decayEnabled}: {scope: number; effort: number; decayEnabled: boolean},
  ): number {
    const {remainingHiddenNeeds, expectedDiscoveries} = this.projection(scope).project(
        {expectedHiddenNeeds: this.hiddenNeedExpectation, effort, includeDecay: decayEnabled});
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
