import {Channel, WORK_INTERVAL} from '../common/types.js';
import {channelOf} from '../common/channels.js';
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
  duringResolution(effort: number): void;
  readonly listeners: readonly InvestmentListener<QuestionResolvedEvent, QuestionIdentifiedEvent>[];
  readonly state: Project;
  addScope(amount: number): void;
}

type QuestionFactory = Pick<
  NeedFactory, 'discoverQuestion' | 'estimateQuestion' | 'restoreQuestions' | 'questionStatistics'
>;

/**
 * Resolution addresses the affected area; invalidation affects only
 * the consequential fraction of that area.
 */
function affectedWork(size: number, complexity: number, severity = 1): number {
  const available = Math.max(0, size);
  const affected = Math.min(available, complexityAdjustedSize(available, complexity));
  return Math.min(available, affected * severity);
}

/** Discover, estimate and restore questions using the same resolution rules. */
export function createQuestionFactory(
  configuration: ResolutionConfig,
  planImplementation: ImplementationPlanner,
  project: {
    readContext: () => ResolutionContext;
    fixedScope: boolean;
    releasePolicy: ReleaseRule;
    channels: Readonly<ChannelValues<DetectionChannel>>;
    execution?: QuestionExecution;
  },
): QuestionFactory {
  const distribution = new QuestionDistribution(
      configuration.scopeChangeMagnitude);

  /** Fixed scope can be revealed, never created or destroyed. */
  function boundedScopeCorrection(
    channel: Channel,
    magnitude: number,
    gap: number,
  ): number {
    return channel === Channel.ExistingWhat || channel === Channel.FutureWhat
        ? Math.sign(gap) * Math.min(Math.abs(gap), Math.abs(magnitude))
        : 0;
  }

  function question(snapshot: QuestionSnapshot): EstimatedQuestion {
    return Object.freeze(
        new Question(configuration, snapshot, {
          planImplementation,
          readContext: project.readContext,
          releasePolicy: project.releasePolicy,
          complexity: project.channels[channelOf(snapshot.channel)].questionComplexity,
          execution: project.execution,
        }));
  }

  return {
    questionStatistics: source => distribution.statistics(source),

    /** Determine resolution difficulty once, at discovery. */
    discoverQuestion(
      source: DiscoverySource,
      rng: Random,
      context: DiscoveryContext,
    ): AlignmentNeed {
      const channel = channelOf(source);
      const consequences = distribution.draw(source, rng);
      const {severity} = consequences;
      const {exposedWork, understoodScope, actual, scopeGap} = context;
      const scopeCorrection = scopeGap === undefined
          ? consequences.scopeCorrection
          : boundedScopeCorrection(
              channel, consequences.scopeCorrection, scopeGap);
      const complexity = project.channels[channel].questionComplexity;
      let size = exposedWork;

      if (channel === Channel.FutureWhat || channel === Channel.FutureHow) {
        size = understoodScope - exposedWork;
        if (actual) {
          const correction = project.fixedScope
              ? 0 : scopeCorrection;
          const scope = Math.max(0, actual.scope + correction);
          const validWork = actual.validWork - affectedWork(
              actual.validWork, complexity, severity);
          size = Math.max(0, scope - validWork);
        }
      }

      return question({
        channel: source,
        severity,
        scopeCorrection,
        resolutionWork: affectedWork(size, complexity),
      });
    },

    estimateQuestion(source: DiscoverySource, size: number): EstimatedQuestion {
      return question({
        channel: source,
        severity: distribution.meanSeverity(source),
        scopeCorrection: 0,
        resolutionWork: affectedWork(
            size, project.channels[channelOf(source)].questionComplexity),
      });
    },

    restoreQuestions(
      snapshots: readonly QuestionSnapshot[],
      scopeGap?: number,
    ): AlignmentNeed[] {
      let remainingScopeGap = scopeGap;
      return snapshots.map(snapshot => {
        if (remainingScopeGap !== undefined) {
          const bounded = boundedScopeCorrection(
              channelOf(snapshot.channel), snapshot.scopeCorrection, remainingScopeGap);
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
  private readonly planImplementation: ImplementationPlanner;
  private readonly readContext: () => ResolutionContext;
  private readonly releasePolicy: ReleaseRule;
  private readonly buildingRate: number;
  private readonly resolutionPriority: number;
  private readonly execution?: QuestionExecution;
  private readonly listeners: readonly InvestmentListener<QuestionResolvedEvent, QuestionIdentifiedEvent>[];

  constructor(
    configuration: ResolutionConfig,
    data: QuestionSnapshot,
    project: {
      planImplementation: ImplementationPlanner;
      readContext: () => ResolutionContext;
      releasePolicy: ReleaseRule;
      complexity: number;
      execution?: QuestionExecution;
    },
  ) {
    this.data = {...data};
    this.source = data.channel;
    this.channel = channelOf(this.source);
    this.resolutionCost =
        configuration.setupCost + data.resolutionWork / configuration.resolutionRate;
    this.complexity = project.complexity;
    this.planImplementation = project.planImplementation;
    this.readContext = project.readContext;
    this.releasePolicy = project.releasePolicy;
    this.buildingRate = configuration.buildingRate;
    this.resolutionPriority = configuration.priority;
    this.execution = project.execution;
    this.listeners = project.execution?.listeners.slice() ?? [];
  }

  identified(): void {
    const complexity = this.complexity;
    const {severity} = this.data;
    const event: QuestionIdentifiedEvent = {
      investment: this, kind: 'question', question: this.data,
      invalidationAt: work => affectedWork(work, complexity, severity),
    };
    for (const listener of this.listeners) {
      listener.onIdentified?.(event);
    }
  }

  releaseValue(): number | undefined {
    return this.releasePolicy.releaseValue?.(this, this.readContext());
  }

  cost(): number {
    return Math.max(0, this.resolutionCost - (this.data.spent ?? 0));
  }

  availability(): InvestmentAvailability {
    return 'optional';
  }

  economicValue(): number {
    const {now, later} = this.remainingExpenditure(this.readContext());
    return later - now + this.cost() - this.resolutionPriority * this.cost();
  }

  get assignedPeople(): readonly number[] {
    return this.data.assignee === undefined ? [] : [this.data.assignee];
  }
  canAssign(_person: number): boolean {
    return this.data.assignee === undefined;
  }
  assign(person: number, restored = false): AssignmentActivity {
    if (restored) {
      check(this.data.assignee === person, 'invalid restored question assignment');
    } else {
      check(this.canAssign(person), 'question already assigned');
      this.data.assignee = person;
    }
    return {kind: 'question', channel: this.channel};
  }

  updateEconomicValue(_day: number): void {}

  assignmentEffort(): number {
    return this.cost();
  }

  intervalCapacity(): number {
    return Math.min(WORK_INTERVAL, this.cost());
  }

  execute(project: InvestmentContext, effort = this.intervalCapacity()): void {
    const execution = this.execution;
    if (!execution) {
      throw new Error('question has no execution dependencies');
    }
    const cost = Math.min(effort, this.cost());
    project.spend(cost, () => execution.duringResolution(cost));
    this.data.spent = (this.data.spent ?? 0) + cost;
    for (const listener of this.listeners) {
      listener.onSpent?.({investment: this, kind: 'question', channel: this.channel, effort: cost});
    }
    if (this.cost() > 1e-9) {
      return;
    }
    project.complete(() => {
      delete this.data.assignee;
      project.remove(this);
      const resolution = this.resolve(this.readContext());
      const appliedCorrection = this.applyResolution(resolution, execution, project);
      const event: QuestionResolvedEvent = {
        investment: this,
        kind: 'question',
        completed: true,
        effort: cost,
        channel: this.channel,
        question: this.data,
        invalidatedWork: resolution.implementationInvalidated,
        scopeCorrection: appliedCorrection,
      };
      for (const listener of this.listeners) {
        listener.onExecuted?.(event, project);
      }
      project.log('resolve', {
        channel: this.source,
        n: appliedCorrection,
        invalidatedWork: resolution.implementationInvalidated,
        ...(execution.tracksActualScope ? {cost: this.resolutionCost} : {}),
      });
    });
  }

  private applyResolution(resolution: Resolution, execution: QuestionExecution,
      project: InvestmentContext): number {
    const {state} = execution;
    const loss = resolution.implementationInvalidated;
    state.invalidateWork(loss);
    const correction = state.correctUnderstoodScope(resolution.scopeCorrection);
    const needs = resolution.createNeeds();
    for (let excess = state.excessImplementation(); excess; excess = state.excessImplementation()) {
      excess.need.reduceRemaining(excess.amount, project);
    }
    for (const need of needs) {
      const identified = state.limitImplementation(need);
      if (identified) project.add(identified);
    }
    if (correction > 0 && !execution.tracksActualScope) {
      execution.addScope(correction);
    }
    return correction;
  }

  /** Compare resolving now with carrying this question to release. */
  remainingExpenditure(context: ResolutionContext): {now: number; later: number} {
    const {exposedWork, understoodScope} = context;
    const finalExposure = Math.max(exposedWork, understoodScope);
    const releaseContext = {exposedWork: finalExposure, understoodScope};
    const costAtRelease = this.releasePolicy.requiresResolution(this, releaseContext)
        ? this.cost() : 0;
    return {
      now: this.cost() + this.remainingBuildCost(context),
      later: costAtRelease + (finalExposure - exposedWork) / this.buildingRate
          + this.remainingBuildCost(releaseContext),
    };
  }

  private remainingBuildCost(context: ResolutionContext): number {
    const {implementationInvalidated, scopeCorrection} = this.resolve(context);
    const scope = Math.max(0, context.understoodScope + scopeCorrection);
    return Math.max(0, scope - context.exposedWork + implementationInvalidated)
        / this.buildingRate;
  }

  resolve(context: ResolutionContext): Resolution {
    const {exposedWork, understoodScope} = context;
    const {scopeCorrection, severity} = this.data;
    const loss = affectedWork(exposedWork, this.complexity, severity);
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
