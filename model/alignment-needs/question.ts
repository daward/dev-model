import {Channel, WORK_INTERVAL} from '../common/types.js';
import {channelOf, isExisting} from '../common/channels.js';
import {check, complexityAdjustedSize} from '../common/utils.js';
import type {ResolutionConfig} from './types.js';
import type {Random} from '../common/random.js';
import type {ImplementationPlanner} from './implementation.js';
import {QuestionDistribution} from './question-distribution.js';
import type {
  AlignmentNeed,
  AssignmentActivity,
  DiscoveryContext,
  DiscoverySource,
  ChannelValues,
  DetectionChannel,
  EstimatedQuestion,
  InvestmentContext,
  QuestionIdentifiedEvent,
  QuestionResolvedEvent,
  InvestmentListener,
  InvestmentAvailability,
  NeedFactory,
  Project,
  QuestionSnapshot,
  Resolution,
  ResolutionContext,
  ReleaseRule,
} from '../common/types.js';

export interface QuestionExecution {
  readonly tracksActualScope: boolean;
  readonly listeners: readonly InvestmentListener<QuestionResolvedEvent, QuestionIdentifiedEvent>[];
  readonly state: Project;
}

type QuestionFactory = Pick<
  NeedFactory, 'discoverQuestion' | 'estimateQuestion' | 'restoreQuestions' | 'questionStatistics'
>;

/** Maximum research work scales sublinearly with the area concerned. */
function maximumResearchWork({size, complexity}: {size: number; complexity: number}): number {
  const available = Math.max(0, size);
  return Math.min(available, complexityAdjustedSize(available, complexity));
}

/** The consequential fraction of exposed implementation grows with exposure. */
function invalidatedWork({size, complexity, severity}: {size: number; complexity: number; severity: number}): number {
  return Math.max(0, size) * complexity * severity;
}

/** Discover, estimate and restore questions using the same resolution rules. */
export function createQuestionFactory(
  {
    configuration,
    planImplementation,
    context: {readContext, releasePolicy, channels, execution, fixedScope},
  }: {
    configuration: ResolutionConfig;
    planImplementation: ImplementationPlanner;
    context: {
      readContext: () => ResolutionContext;
      fixedScope: boolean;
      releasePolicy: ReleaseRule;
      channels: Readonly<ChannelValues<DetectionChannel>>;
      execution?: QuestionExecution;
    };
  },
): QuestionFactory {
  const distribution = new QuestionDistribution(
      configuration.scopeChangeMagnitude);

  /** Fixed scope can be revealed, never created or destroyed. */
  function boundedScopeCorrection(
    {channel, magnitude, gap}: {channel: Channel; magnitude: number; gap: number},
  ): number {
    return channel === Channel.ExistingWhat || channel === Channel.FutureWhat
        ? Math.sign(gap) * Math.min(Math.abs(gap), Math.abs(magnitude))
        : 0;
  }

  function question(snapshot: QuestionSnapshot): EstimatedQuestion {
    return Object.freeze(
        new Question({
          configuration,
          data: snapshot,
          context: {
            planImplementation,
            readContext,
            releasePolicy,
            complexity: channels[channelOf(snapshot.channel)].questionComplexity,
            execution,
            expectedSeverity: distribution.meanSeverity(snapshot.channel),
            expectedScope: fixedScope && channelOf(snapshot.channel) !== Channel.ExistingWhat &&
                channelOf(snapshot.channel) !== Channel.FutureWhat ?
                {expectedScopeCorrection: 0, expectedAbsoluteScopeCorrection: 0} : distribution.statistics(snapshot.channel),
          },
        }));
  }

  return {
    questionStatistics: source => distribution.statistics(source),

    /** Determine resolution difficulty once, at discovery. */
    discoverQuestion(
      {
        source,
        rng,
        context: {exposedWork, understoodScope, scopeGap},
      }: {
        source: DiscoverySource;
        rng: Random;
        context: DiscoveryContext;
      },
    ): AlignmentNeed {
      const channel = channelOf(source);
      const {severity, scopeCorrection: proposedCorrection} = distribution.draw({source, rng});
      const scopeCorrection = scopeGap === undefined
          ? proposedCorrection
          : boundedScopeCorrection(
              {channel, magnitude: proposedCorrection, gap: scopeGap});
      const complexity = channels[channel].questionComplexity;
      // Research difficulty is observable and independent of hidden consequences.
      const size = isExisting(channel) ? exposedWork : Math.max(0, understoodScope - exposedWork);

      return question({
        channel: source,
        severity,
        scopeCorrection,
        resolutionWork: rng.uniform(0, maximumResearchWork({size, complexity})),
        ...(!isExisting(channel) ? {futureExposure: {
          exposedWork, remainingWork: Math.max(0, understoodScope - exposedWork),
        }} : {}),
      });
    },

    estimateQuestion({source, size}: {source: DiscoverySource; size: number}): EstimatedQuestion {
      return question({
        channel: source,
        severity: distribution.meanSeverity(source),
        scopeCorrection: 0,
        // Hypothetical questions are not yet actionable commitments.
        urgency: 0,
        resolutionWork: 0.5 * maximumResearchWork(
            {size, complexity: channels[channelOf(source)].questionComplexity}),
      });
    },

    restoreQuestions(
      {snapshots, scopeGap}: {snapshots: readonly QuestionSnapshot[]; scopeGap?: number},
    ): AlignmentNeed[] {
      let remainingScopeGap = scopeGap;
      return snapshots.map(snapshot => {
        if (remainingScopeGap !== undefined) {
          const bounded = boundedScopeCorrection({
            channel: channelOf(snapshot.channel),
            magnitude: snapshot.scopeCorrection,
            gap: remainingScopeGap,
          });
          check(Math.abs(snapshot.scopeCorrection - bounded) < 1e-8,
              'snapshot scope correction exceeds fixed target');
          remainingScopeGap -= snapshot.scopeCorrection;
        }
        return question(snapshot);
      });
    },
  };
}

/** A question owns its cost, consequences and serialized state. */
class Question implements EstimatedQuestion {
  readonly channel: Channel;
  readonly source: DiscoverySource;
  private readonly data: QuestionSnapshot;
  private readonly resolutionCost: number;
  private readonly complexity: number;
  private readonly expectedSeverity: number;
  private readonly expectedScope: {expectedScopeCorrection: number; expectedAbsoluteScopeCorrection: number};
  private readonly planImplementation: ImplementationPlanner;
  private readonly readContext: () => ResolutionContext;
  private readonly releasePolicy: ReleaseRule;
  private readonly configuration: ResolutionConfig;
  private readonly execution?: QuestionExecution;
  private readonly listeners: readonly InvestmentListener<QuestionResolvedEvent, QuestionIdentifiedEvent>[];

  constructor(
    {
      configuration,
      data,
      context: {complexity, planImplementation, readContext, releasePolicy, execution, expectedSeverity, expectedScope},
    }: {
      configuration: ResolutionConfig;
      data: QuestionSnapshot;
      context: {
        planImplementation: ImplementationPlanner;
        readContext: () => ResolutionContext;
        releasePolicy: ReleaseRule;
        complexity: number;
        expectedSeverity: number;
        expectedScope: {expectedScopeCorrection: number; expectedAbsoluteScopeCorrection: number};
        execution?: QuestionExecution;
      };
    },
  ) {
    const {channel, resolutionWork} = data;
    const {setupCost, resolutionRate} = configuration;
    this.configuration = configuration;
    this.data = {...data};
    // In-flight legacy snapshots already committed to their full research cost.
    if (this.data.assignee !== undefined || (this.data.spent ?? 0) > 0) {
      this.data.urgency ??= 0;
    }
    this.source = channel;
    this.channel = channelOf(this.source);
    this.resolutionCost =
        setupCost + resolutionWork / resolutionRate;
    this.complexity = complexity;
    this.expectedSeverity = expectedSeverity;
    this.expectedScope = expectedScope;
    this.planImplementation = planImplementation;
    this.readContext = readContext;
    this.releasePolicy = releasePolicy;
    this.execution = execution;
    this.listeners = execution?.listeners.slice() ?? [];
  }

  identified(): void {
    const complexity = this.complexity;
    const {severity} = this.data;
    const event: QuestionIdentifiedEvent = {
      investment: this, kind: 'question', question: this.data,
      invalidationAt: work => invalidatedWork({size: work, complexity, severity}),
      requiredForRelease: () => this.releasePolicy.requiresResolution({need: this, context: this.readContext()}),
    };
    for (const listener of this.listeners) {
      listener.onIdentified?.(event);
    }
  }

  releaseValue(): number | undefined {
    return this.releasePolicy.releaseValue?.({need: this, context: this.readContext()});
  }

  /** Pressure to decide grows with the shortage of independent actionable work. */
  private get urgency(): number {
    return this.data.urgency ?? this.projectUrgency;
  }

  private get projectUrgency(): number {
    if (!this.execution) return 0;
    const {openQuestionCount, openImplementationCount, pendingReviewCount} = this.execution.state;
    const needs = Math.max(1, openQuestionCount + openImplementationCount + pendingReviewCount);
    return Math.max(0, 1 - needs / this.configuration.capacity);
  }

  private plannedCost(severity: number): number {
    const {setupCost} = this.configuration;
    // The most severe questions retain their full research even under pressure.
    const skippedFraction = this.urgency * (1 - severity);
    const cost = setupCost + (this.resolutionCost - setupCost) * (1 - skippedFraction);
    return Math.min(this.resolutionCost, Math.max(WORK_INTERVAL, cost));
  }

  cost(): number {
    return Math.max(0, this.plannedCost(this.expectedSeverity) - (this.data.spent ?? 0));
  }

  private actualCost(): number {
    return Math.max(0, this.plannedCost(this.data.severity) - (this.data.spent ?? 0));
  }

  /** Attribute the skipped research to the subject of the decision at resolution.
   * For future questions, work built since discovery is now existing exposure. */
  private unresearchedWork({exposedWork, understoodScope}: ResolutionContext): Partial<ChannelValues<number>> {
    const amount = Math.max(0, this.resolutionCost - (this.data.spent ?? 0)) * this.configuration.resolutionRate;
    if (amount <= 1e-9) return {};
    if (isExisting(this.channel)) return {[this.channel]: amount};
    const {futureExposure} = this.data;
    const builtFraction = futureExposure && futureExposure.remainingWork > 1e-9
        ? Math.min(1, Math.max(0, exposedWork - futureExposure.exposedWork) / futureExposure.remainingWork)
        : understoodScope - exposedWork <= 1e-9 ? 1 : 0;
    const existing = this.channel === Channel.FutureWhat ? Channel.ExistingWhat : Channel.ExistingHow;
    return {[existing]: amount * builtFraction, [this.channel]: amount * (1 - builtFraction)};
  }

  availability(): InvestmentAvailability {
    const context = this.readContext();
    if ((context.remainingImplementation ?? context.understoodScope - context.exposedWork) <= 1e-9 &&
        !this.releasePolicy.requiresResolution({need: this, context})) {
      return 'unavailable';
    }
    return 'optional';
  }

  economicValue(): number {
    const state = this.readContext();
    const {now, later} = this.remainingExpenditure(state);
    return later - now + this.overlapValue(state) +
        this.cost() - this.configuration.priority * this.cost();
  }

  /** Estimate paid capacity saved by researching a required answer alongside
   * implementation rather than after it. Other questions and pending reviews
   * could use capacity during release; detection is not forecast here. */
  private overlapValue({exposedWork, understoodScope, remainingImplementation}: ResolutionContext): number {
    if (!this.execution || this.assignedPeople.length) return 0;
    const finalExposure = Math.max(exposedWork, understoodScope);
    if (!this.releasePolicy.requiresResolution({
      need: this, context: {exposedWork: finalExposure, understoodScope: finalExposure},
    })) return 0;
    const {openQuestionCount, openImplementationCount, pendingReviewCount} = this.execution.state;
    const otherWork = Math.max(0, openQuestionCount - 1) + pendingReviewCount;
    const potentialIdlePeople = Math.max(0, this.configuration.capacity - 1 - otherWork);
    const remainingEffort = Math.max(0, remainingImplementation ?? understoodScope - exposedWork) /
        this.configuration.buildingRate;
    // At most one person's research can overlap the build. Convert the
    // remaining build effort to elapsed time at the available build capacity.
    const buildPeople = Math.max(1, Math.min(openImplementationCount, this.configuration.capacity - 1));
    return potentialIdlePeople > 0 ? Math.min(remainingEffort / buildPeople, this.cost()) : 0;
  }

  get assignedPeople(): readonly number[] {
    return this.data.assignee === undefined ? [] : [this.data.assignee];
  }
  canAssign(_person: number): boolean {
    return this.data.assignee === undefined;
  }
  assign({person, restored = false}: {person: number; restored?: boolean}): AssignmentActivity {
    if (restored) {
      check(this.data.assignee === person, 'invalid restored question assignment');
    } else {
      check(this.canAssign(person), 'question already assigned');
      this.data.urgency = this.urgency;
      this.data.assignee = person;
    }
    return {kind: 'question', channel: this.channel};
  }

  updateEconomicValue(_day: number): void {
    if (this.data.assignee !== undefined) this.data.urgency = this.projectUrgency;
  }

  assignmentEffort(): number {
    return this.cost();
  }

  intervalCapacity(): number {
    return Math.min(WORK_INTERVAL, this.actualCost());
  }

  execute({context, effort = this.intervalCapacity()}: {context: InvestmentContext; effort?: number}): void {
    const execution = this.execution;
    if (!execution) {
      throw new Error('question has no execution dependencies');
    }
    const cost = Math.min(effort, this.actualCost());
    context.spend(cost);
    for (const listener of this.listeners) {
      listener.onWorking?.({investment: this, kind: 'question', effort: cost, channel: this.channel});
    }
    this.data.spent = (this.data.spent ?? 0) + cost;
    for (const listener of this.listeners) {
      listener.onSpent?.({investment: this, kind: 'question', channel: this.channel, effort: cost});
    }
    if (this.actualCost() > 1e-9) {
      return;
    }
    context.defer(() => {
      delete this.data.assignee;
      context.remove(this);
      const state = this.readContext();
      const unresearchedWork = this.unresearchedWork(state);
      const resolution = this.resolve(state);
      const appliedCorrection = this.applyResolution({resolution, execution, project: context});
      const event: QuestionResolvedEvent = {
        investment: this,
        kind: 'question',
        completed: true,
        effort: cost,
        channel: this.channel,
        question: this.data,
        unresearchedWork,
        invalidatedWork: resolution.implementationInvalidated,
        scopeCorrection: appliedCorrection,
      };
      for (const listener of this.listeners) {
        listener.onExecuted?.({event, context});
      }
      context.log({action: 'resolve', details: {
        channel: this.source,
        n: appliedCorrection,
        invalidatedWork: resolution.implementationInvalidated,
        ...(execution.tracksActualScope ? {cost: this.data.spent ?? 0} : {}),
        urgency: this.urgency, fullCost: this.resolutionCost,
        skippedResearch: Math.max(0, this.resolutionCost - (this.data.spent ?? 0)) * this.configuration.resolutionRate,
      }});
    });
  }

  private applyResolution({
      resolution,
      execution,
      project,
    }: {
      resolution: Resolution;
      execution: QuestionExecution;
      project: InvestmentContext;
    }): number {
    const {state} = execution;
    const loss = resolution.implementationInvalidated;
    state.invalidateWork(loss);
    const correction = state.correctUnderstoodScope(resolution.scopeCorrection);
    const needs = resolution.createNeeds();
    for (let excess = state.excessImplementation(); excess; excess = state.excessImplementation()) {
      excess.need.reduceRemaining({amount: excess.amount, project});
    }
    for (const need of needs) {
      const identified = state.limitImplementation(need);
      if (identified) project.add(identified);
    }
    return correction;
  }

  /** Compare resolving now with carrying this question to release. */
  remainingExpenditure(context: ResolutionContext): {now: number; later: number} {
    const {exposedWork, understoodScope} = context;
    const finalExposure = Math.max(exposedWork, understoodScope);
    const releaseContext = {exposedWork: finalExposure, understoodScope};
    const required = this.releasePolicy.requiresResolution({need: this, context: releaseContext});
    const remainingImplementation = (finalExposure - exposedWork) / this.configuration.buildingRate;
    return {
      now: this.cost() + this.remainingBuildCost(context),
      later: required
          ? this.cost() + remainingImplementation + this.remainingBuildCost(releaseContext)
          : remainingImplementation,
    };
  }

  private remainingBuildCost(context: ResolutionContext): number {
    const {implementationInvalidated, scopeCorrection} = this.expectedConsequences(context);
    const scope = Math.max(0, context.understoodScope + scopeCorrection);
    return Math.max(0, scope - context.exposedWork + implementationInvalidated)
        / this.configuration.buildingRate;
  }

  /** Estimate using the population prior; actual consequences are used only
   * to execute resolution and audit the simulated world. */
  expectedConsequences({exposedWork}: ResolutionContext) {
    const {expectedScopeCorrection, expectedAbsoluteScopeCorrection} = this.expectedScope;
    return {
      implementationInvalidated: invalidatedWork({size: exposedWork, complexity: this.complexity, severity: this.expectedSeverity}),
      scopeCorrection: expectedScopeCorrection,
      absoluteScopeCorrection: expectedAbsoluteScopeCorrection,
    };
  }

  resolve(context: ResolutionContext): Resolution {
    const {exposedWork, understoodScope} = context;
    const {scopeCorrection, severity} = this.data;
    const loss = invalidatedWork({size: exposedWork, complexity: this.complexity, severity});
    const scope = Math.max(0, understoodScope + scopeCorrection);
    const currentRemaining = context.remainingImplementation ??
        Math.max(0, understoodScope - exposedWork);
    const remaining = Math.max(0, scope - (exposedWork - loss));
    const createNeeds = this.planImplementation(
        Math.max(0, remaining - currentRemaining));

    return {
      implementationAdded: 0,
      implementationInvalidated: loss,
      scopeCorrection,
      createNeeds,
    };
  }

  snapshot(): QuestionSnapshot {
    return {...this.data};
  }
}

/** Serialize a question without exposing its internal state. */
export function snapshotQuestion(need: AlignmentNeed): QuestionSnapshot {
  if (!(need instanceof Question)) {
    throw new Error('expected a question');
  }
  return need.snapshot();
}
