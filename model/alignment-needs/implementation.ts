import {Channel, WORK_INTERVAL} from '../common/types.js';
import type {ImplementationConfig} from './types.js';
import {check} from '../common/utils.js';
import {Random, seedOf} from '../common/random.js';
import type {AssignmentActivity, ImplementationExecutedEvent, ImplementationIdentifiedEvent, ImplementationResizedEvent, ImplementationExecution, ImplementationNeed, ImplementationNeedSnapshot, InvestmentAvailability, InvestmentContext, InvestmentListener, NeedComplexity, NeedFactory, Resolution, ResolutionContext, Snapshot, StoryResolution} from '../common/types.js';

/**
 * Capture the implementation sizing index now; create the needs only when
 * the resolution is applied.
 */
export type ImplementationPlanner = (work: number) => () => ImplementationNeed[];

interface ImplementationFactory extends Pick<
  NeedFactory, 'discoverImplementation' | 'implementationNeeds' | 'restoreImplementation'
> {
  planImplementation: ImplementationPlanner;
  restoreNeeds(snapshot: Snapshot): ImplementationNeed[];
}

interface ImplementationRuntime extends ImplementationExecution {
  feedbackOpportunity(): boolean;
}

/** Creation and sizing of identified implementation work. */
export function createImplementationFactory(
  {
    configuration: {buildingRate, requirementsComplexity, codeComplexity},
    seed,
    context: {nextImplementationIndex, readContext, execution},
  }: {
    configuration: ImplementationConfig;
    seed: number;
    context: {
      nextImplementationIndex: () => number;
      readContext: () => ResolutionContext;
      execution?: ImplementationExecution;
    };
  },
): ImplementationFactory {
  // Illustrative implementation-need size, independent of examination streams.
  const meanImplementationSize = 3;
  const remainingWorkTolerance = 1e-9;
  // Feedback opportunities are sampled on gross whole-unit boundaries, shared
  // by all implementation needs in this simulation.
  const feedbackRandom = new Random(seedOf(seed, 16, 1));
  const runtime: ImplementationRuntime | undefined = execution && {
    ...execution,
    feedbackOpportunity: () => feedbackRandom.random() < execution.review.feedbackProbability,
  };

  // Preserve the existing implementation sizing stream and its seeded results.
  const sizingSeedMultiplier = 1000033;
  const sizingSeedOffset = 311;

  function implementationExtent({index, remaining}: {index: number; remaining: number}): number {
    const sizingSeed = seedOf(
        seed, sizingSeedMultiplier, index + sizingSeedOffset);
    const fraction = new Random(sizingSeed).random();
    return Math.min(
        Math.max(0, remaining),
        meanImplementationSize * (0.5 + fraction),
    );
  }

  function implementation(amount: number): ImplementationNeed {
    return new Implementation({
      amount,
      project: {
        scope: readContext().understoodScope,
        buildingRate,
        requirementsComplexity,
        codeComplexity,
      },
      execution: runtime,
    });
  }

  function split({work, index}: {work: number; index: number}): ImplementationNeed[] {
    const needs: ImplementationNeed[] = [];
    let remaining = work;
    while (remaining > remainingWorkTolerance) {
      const extent = implementationExtent({index: index + needs.length, remaining});
      needs.push(implementation(extent));
      remaining -= extent;
    }
    return needs;
  }

  return {
    discoverImplementation(
      {availableWork, probability, rng}: {availableWork: number; probability: number; rng: Random},
    ): ImplementationNeed[] {
      const needs: ImplementationNeed[] = [];
      const opportunities = Math.ceil(availableWork / meanImplementationSize);
      const index = nextImplementationIndex();
      let remaining = availableWork;
      for (let i = 0; i < opportunities; i++) {
        if (rng.random() >= probability) {
          continue;
        }
        if (remaining <= remainingWorkTolerance) {
          break;
        }
        const extent = implementationExtent({index: index + needs.length, remaining});
        needs.push(implementation(extent));
        remaining -= extent;
      }
      return needs;
    },
    planImplementation(work: number): () => ImplementationNeed[] {
      const index = nextImplementationIndex();
      return () => split({work, index});
    },
    restoreImplementation: implementation,
    restoreNeeds({implementation, unsubmittedWork, unsubmittedReviewOpportunities}: Snapshot): ImplementationNeed[] {
      const needs = (implementation?.implementations ?? []).map(progress => new Implementation({
        amount: progress.amount,
        project: {...progress.project},
        execution: runtime,
        progress,
      }));
      // Legacy snapshots attributed all unsubmitted work to the first active need.
      const active = needs.find(({started}) => started);
      if (active && unsubmittedWork &&
          !needs.some(({unsubmittedReview}) => unsubmittedReview.workUnits > 0)) {
        active.unsubmittedReview.workUnits = unsubmittedWork;
        active.unsubmittedReview.feedbackOpportunities = unsubmittedReviewOpportunities ?? 0;
      }
      return needs;
    },
    implementationNeeds(work: number): ImplementationNeed[] {
      return split({work, index: nextImplementationIndex()});
    },
  };
}

/** Identified implementation work owns its execution progress. */
class Implementation implements ImplementationNeed {
  readonly channel = Channel.FutureWhat;
  private readonly amount: number;
  private readonly buildingCost: number;
  private remainingAmount: number;
  private built = 0;
  private effort = 0;
  readonly unsubmittedReview = {workUnits: 0, feedbackOpportunities: 0};
  private unsubscribe?: () => void;
  private assignee?: number;
  private authorId?: number;

  get author(): number | undefined { return this.authorId; }
  get assignedPeople(): readonly number[] {
    return this.assignee === undefined ? [] : [this.assignee];
  }
  canAssign(person: number): boolean {
    return this.assignee === undefined && (this.authorId === undefined || this.authorId === person);
  }
  assign({person, restored = false}: {person: number; restored?: boolean}): AssignmentActivity {
    if (restored) {
      check(this.assignee === person, 'invalid restored implementation assignment');
    } else {
      check(this.canAssign(person), 'implementation already assigned');
      this.assignee = this.authorId = person;
    }
    return {kind: 'implementation', channel: this.channel};
  }

  private clearReview(): void {
    this.unsubmittedReview.workUnits = 0;
    this.unsubmittedReview.feedbackOpportunities = 0;
  }

  private detach(): void {
    this.unsubscribe?.();
    this.assignee = undefined;
  }
  readonly complexity: NeedComplexity;
  readonly #execution?: ImplementationRuntime;
  readonly #listeners: readonly InvestmentListener<ImplementationExecutedEvent, ImplementationIdentifiedEvent>[];
  readonly #identity = Symbol();

  private readonly project: {
    scope: number;
    buildingRate: number;
    requirementsComplexity: number;
    codeComplexity: number;
  };

  constructor(
    {
      amount,
      project,
      execution,
      progress,
    }: {
      amount: number;
      project: {
        scope: number;
        buildingRate: number;
        requirementsComplexity: number;
        codeComplexity: number;
      };
      execution?: ImplementationRuntime;
      progress?: ImplementationNeedSnapshot;
    },
  ) {
    this.project = project;
    this.#execution = execution;
    this.#listeners = execution?.listeners.slice() ?? [];
    this.amount = amount;
    this.remainingAmount = progress?.remainingAmount ?? amount;
    if (progress) {
      const {built, effort, assignee, authorId, unsubmittedReview} = progress;
      this.built = built;
      this.effort = effort;
      this.assignee = assignee;
      this.authorId = authorId;
      Object.assign(this.unsubmittedReview, unsubmittedReview);
    }
    this.buildingCost = amount / project.buildingRate;
    const share = project.scope > 0
        ? Math.min(1, Math.max(0, amount / project.scope)) : 0;
    this.complexity = Object.freeze({
      requirements_complexity: project.requirementsComplexity * share,
      code_complexity: project.codeComplexity * share,
    });
  }

  get remaining(): number {
    return this.remainingAmount;
  }

  get started(): boolean {
    return this.built > 0;
  }

  identified(restored = false): void {
    if (this.#execution?.review.required) {
      this.unsubscribe = this.#execution.state.onInvalidation(fraction => {
        this.unsubmittedReview.workUnits *= 1 - fraction;
      });
    }
    const event: ImplementationIdentifiedEvent = {
      investment: this, kind: 'implementation', identity: this.#identity,
      remaining: this.remaining, started: this.started, restored,
    };
    for (const listener of this.#listeners) {
      listener.onIdentified?.(event);
    }
  }

  reduceRemaining({amount, project}: {amount: number; project: InvestmentContext}): void {
    this.remainingAmount -= amount;
    const event: ImplementationResizedEvent = {
      identity: this.#identity, remaining: this.remaining,
      cancelled: this.remaining <= 1e-9,
    };
    for (const listener of this.#listeners) {
      listener.onResized?.(event);
    }
    if (event.cancelled && this.#execution) {
      this.finish(project);
    }
  }

  snapshot(): ImplementationNeedSnapshot {
    return {
      amount: this.amount,
      remainingAmount: this.remainingAmount,
      built: this.built,
      effort: this.effort,
      assignee: this.assignee,
      authorId: this.authorId,
      unsubmittedReview: {...this.unsubmittedReview},
      project: {...this.project},
    };
  }

  limitTo(amount: number): ImplementationNeed {
    return amount < this.amount
        ? new Implementation({amount, project: this.project, execution: this.#execution}) : this;
  }

  cost(): number {
    return this.buildingCost;
  }

  availability(): InvestmentAvailability {
    return !this.#execution || this.remaining > 1e-9
        ? 'fallback' : 'unavailable';
  }

  economicValue(): number {
    // Required implementation is the baseline against which savings are measured.
    return 0;
  }

  updateEconomicValue(_day: number): void {}

  assignmentEffort(): number {
    return this.remaining * this.buildingCost / this.amount *
        (this.#execution?.state.buildingMultiplier ?? 1);
  }

  intervalCapacity(): number {
    return Math.min(WORK_INTERVAL, this.assignmentEffort());
  }

  execute({context, effort: allocation = this.intervalCapacity()}: {context: InvestmentContext; effort?: number}): void {
    const execution = this.#execution;
    if (!execution) {
      throw new Error('implementation has no execution dependencies');
    }
    const {state, review} = execution;
    let remainingEffort = allocation;
    for (const listener of this.#listeners) {
      listener.onExecutionStarted?.({investment: this, kind: 'implementation'});
    }
    // The variability and feedback streams are still drawn at whole work-unit boundaries.
    while (remainingEffort > 1e-9 && this.remaining > 1e-9) {
      const unitCost = this.buildingCost / this.amount * state.buildingMultiplier;
      const amount = Math.min(state.remainingWork, state.nextBuildUnit - state.totalBuiltUnits,
          this.remaining, remainingEffort / unitCost);
      if (amount <= 1e-9) {
        break;
      }
      const cost = amount * unitCost;
      context.spend(cost);
      for (const listener of this.#listeners) {
        listener.onWorking?.({investment: this, kind: 'implementation', effort: cost, amount});
      }
      const completedUnit = state.completeWork(amount);
      if (review.required) {
        this.unsubmittedReview.workUnits += amount;
      }
      for (const listener of this.#listeners) {
        listener.onSpent?.({investment: this, kind: 'implementation', effort: cost});
      }
      const resolution = this.recordProgress({amount, effort: cost});
      const event: ImplementationExecutedEvent = {
        investment: this, kind: 'implementation', effort: cost, amount,
        identity: this.#identity, remaining: this.remaining, started: this.started,
        completed: !!resolution, resolution,
      };
      for (const listener of this.#listeners) {
        listener.onExecuted?.({event, context});
      }
      if (resolution || completedUnit) {
        context.log({action: 'build', details: {person: this.author ?? -1}});
      }
      if (completedUnit && execution.feedbackOpportunity()) {
        if (review.required) {
          this.unsubmittedReview.feedbackOpportunities++;
        } else {
          context.defer(() => review.incidentalFeedback({context, opportunities: 1}));
        }
      }
      if (resolution) this.finish(context);
      remainingEffort -= cost;
    }
  }

  /** A completed or cancelled need submits only its own surviving work. */
  private finish(project: InvestmentContext): void {
    const execution = this.#execution!;
    project.remove(this);
    const {state, review} = execution;
    if (review.required && this.unsubmittedReview.workUnits > 1e-9) {
      const workUnits = state.submitWork(this.unsubmittedReview.workUnits);
      const investment = review.create({
        workUnits,
        author: this.author,
        feedbackOpportunities: this.unsubmittedReview.feedbackOpportunities,
        requirementsComplexity: this.complexity.requirements_complexity,
        codeComplexity: this.complexity.code_complexity,
      });
      this.clearReview();
      project.add(investment);
    }
    this.detach();
  }

  private recordProgress({amount, effort}: {amount: number; effort: number}): StoryResolution | undefined {
    check(amount <= this.remainingAmount + 1e-8, 'implementation need balance');
    this.remainingAmount -= amount;
    this.built += amount;
    this.effort += effort;
    if (this.remainingAmount > 1e-9) {
      return undefined;
    }
    return {
      initial: this.amount,
      built: this.built,
      effort: this.effort,
      ...this.complexity,
    };
  }

  resolve(): Resolution {
    return {
      implementationAdded: this.amount,
      implementationInvalidated: 0,
      scopeCorrection: 0,
      createNeeds: () => [],
    };
  }
}

/** Seeded variability of the building rate for an individual work unit. */
export function buildMultiplier({seed, index, variability}: {seed: number; index: number; variability: number}): number {
  return variability
      ? 1 + variability * (
          2 * new Random(seedOf(seed, 1000003, index * 104729 + 901)).random() - 1)
      : 1;
}
