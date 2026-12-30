import {Channel, WORK_INTERVAL} from '../common/types.js';
import type {ImplementationConfig} from './types.js';
import {check} from '../common/utils.js';
import {Random, seedOf} from '../common/random.js';
import type {ImplementationExecutedEvent, ImplementationIdentifiedEvent, ImplementationResizedEvent, ImplementationExecution, ImplementationNeed, InvestmentAvailability, InvestmentContext, InvestmentListener, NeedComplexity, NeedFactory, Resolution, ResolutionContext, StoryResolution} from '../common/types.js';

/**
 * Capture the implementation sizing index now; create the needs only when
 * the resolution is applied.
 */
export type ImplementationPlanner = (work: number) => () => ImplementationNeed[];

interface ImplementationFactory extends Pick<
  NeedFactory, 'discoverImplementation' | 'implementationNeeds' | 'restoreImplementation'
> {
  planImplementation: ImplementationPlanner;
}

/** Creation and sizing of identified implementation work. */
export function createImplementationFactory(
  configuration: ImplementationConfig,
  seed: number,
  project: {
    nextImplementationIndex: () => number;
    readContext: () => ResolutionContext;
    execution?: ImplementationExecution;
  },
): ImplementationFactory {
  // Illustrative implementation-need size, independent of examination streams.
  const meanImplementationSize = 3;
  const remainingWorkTolerance = 1e-9;

  // Preserve the existing implementation sizing stream and its seeded results.
  const sizingSeedMultiplier = 1000033;
  const sizingSeedOffset = 311;

  function implementationExtent(index: number, remaining: number): number {
    const sizingSeed = seedOf(
        seed, sizingSeedMultiplier, index + sizingSeedOffset);
    const fraction = new Random(sizingSeed).random();
    return Math.min(
        Math.max(0, remaining),
        meanImplementationSize * (0.5 + fraction),
    );
  }

  function implementation(amount: number): ImplementationNeed {
    return new Implementation(amount, {
      scope: project.readContext().understoodScope,
      buildingRate: configuration.buildingRate,
      requirementsComplexity: configuration.requirementsComplexity,
      codeComplexity: configuration.codeComplexity,
    }, project.execution);
  }

  function split(work: number, index: number): ImplementationNeed[] {
    const needs: ImplementationNeed[] = [];
    let remaining = work;
    while (remaining > remainingWorkTolerance) {
      const extent = implementationExtent(index + needs.length, remaining);
      needs.push(implementation(extent));
      remaining -= extent;
    }
    return needs;
  }

  return {
    discoverImplementation(
      availableWork: number,
      probability: number,
      rng: Random,
    ): ImplementationNeed[] {
      const needs: ImplementationNeed[] = [];
      const opportunities = Math.ceil(availableWork / meanImplementationSize);
      const index = project.nextImplementationIndex();
      let remaining = availableWork;
      for (let i = 0; i < opportunities; i++) {
        if (rng.random() >= probability) {
          continue;
        }
        if (remaining <= remainingWorkTolerance) {
          break;
        }
        const extent = implementationExtent(index + needs.length, remaining);
        needs.push(implementation(extent));
        remaining -= extent;
      }
      return needs;
    },
    planImplementation(work: number): () => ImplementationNeed[] {
      const index = project.nextImplementationIndex();
      return () => split(work, index);
    },
    restoreImplementation: implementation,
    implementationNeeds(work: number): ImplementationNeed[] {
      return split(work, project.nextImplementationIndex());
    },
  };
}

/** Identified implementation work owns its execution progress. */
class Implementation implements ImplementationNeed {
  readonly kind = 'implementation';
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
  assign(person: number): void {
    check(this.canAssign(person), 'implementation already assigned');
    this.assignee = this.authorId = person;
  }

  clearReview(): void {
    this.unsubmittedReview.workUnits = 0;
    this.unsubmittedReview.feedbackOpportunities = 0;
  }

  detach(): void {
    this.unsubscribe?.();
    this.assignee = undefined;
  }
  readonly complexity: NeedComplexity;
  readonly #execution?: ImplementationExecution;
  readonly #listeners: readonly InvestmentListener<ImplementationExecutedEvent, ImplementationIdentifiedEvent>[];
  readonly #identity = Symbol();

  constructor(
    amount: number,
    private readonly project: {
      scope: number;
      buildingRate: number;
      requirementsComplexity: number;
      codeComplexity: number;
    },
    execution?: ImplementationExecution,
  ) {
    this.#execution = execution;
    this.#listeners = execution?.listeners.slice() ?? [];
    this.amount = amount;
    this.remainingAmount = amount;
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
    if (this.#execution?.reviewsRequired) {
      this.unsubscribe = this.#execution.onInvalidation(fraction => {
        this.unsubmittedReview.workUnits *= 1 - fraction;
      });
    }
    const event: ImplementationIdentifiedEvent = {
      investment: this, kind: this.kind, identity: this.#identity,
      remaining: this.remaining, started: this.started, restored,
    };
    for (const listener of this.#listeners) {
      listener.onIdentified?.(event);
    }
  }

  reduceRemaining(amount: number): void {
    this.remainingAmount -= amount;
    const event: ImplementationResizedEvent = {
      identity: this.#identity, remaining: this.remaining,
      cancelled: this.remaining <= 1e-9,
    };
    for (const listener of this.#listeners) {
      listener.onResized?.(event);
    }
  }

  copy(execution?: ImplementationExecution): ImplementationNeed {
    const need = new Implementation(this.amount, this.project, execution);
    need.remainingAmount = this.remainingAmount;
    need.built = this.built;
    need.effort = this.effort;
    need.assignee = this.assignee;
    need.authorId = this.authorId;
    Object.assign(need.unsubmittedReview, this.unsubmittedReview);
    return need;
  }

  limitTo(amount: number): ImplementationNeed {
    return amount < this.amount
        ? new Implementation(amount, this.project, this.#execution) : this;
  }

  cost(): number {
    return this.buildingCost;
  }

  availability(): InvestmentAvailability {
    return !this.#execution || this.#execution.available(this)
        ? 'fallback' : 'unavailable';
  }

  economicValue(): number {
    // Required implementation is the baseline against which savings are measured.
    return 0;
  }

  updateEconomicValue(_day: number): void {}

  assignmentEffort(): number {
    return this.remaining * this.buildingCost / this.amount *
        (this.#execution?.multiplier() ?? 1);
  }

  intervalCapacity(): number {
    return Math.min(WORK_INTERVAL, this.assignmentEffort());
  }

  execute(project: InvestmentContext, allocation = this.intervalCapacity()): void {
    const execution = this.#execution;
    if (!execution) {
      throw new Error('implementation has no execution dependencies');
    }
    let remainingEffort = allocation;
    execution.start();
    // The variability and feedback streams are still drawn at whole work-unit boundaries.
    while (remainingEffort > 1e-9 && this.remaining > 1e-9) {
      const unitCost = this.buildingCost / this.amount * execution.multiplier();
      const amount = Math.min(execution.amount(this), remainingEffort / unitCost);
      if (amount <= 1e-9) {
        break;
      }
      const cost = amount * unitCost;
      project.spend(cost, () => {
        execution.duringImplementation(cost, amount);
        execution.recordProgress(amount);
      });
      if (execution.reviewsRequired) {
        this.unsubmittedReview.workUnits += amount;
      }
      for (const listener of this.#listeners) {
        listener.onSpent?.({investment: this, kind: this.kind, effort: cost});
      }
      const resolution = this.recordProgress(amount, cost);
      const event: ImplementationExecutedEvent = {
        investment: this, kind: this.kind, effort: cost, amount,
        identity: this.#identity, remaining: this.remaining, started: this.started,
        completed: !!resolution, resolution,
      };
      for (const listener of this.#listeners) {
        listener.onExecuted?.(event, project);
      }
      remainingEffort -= cost;
    }
  }

  private recordProgress(amount: number, effort: number): StoryResolution | undefined {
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
export function buildMultiplier(seed: number, index: number, variability: number): number {
  return variability
      ? 1 + variability * (
          2 * new Random(seedOf(seed, 1000003, index * 104729 + 901)).random() - 1)
      : 1;
}
