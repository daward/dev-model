import {check, sum} from '../common/utils.js';
import {Random, seedOf} from '../common/random.js';
import type {ImplementationConfig} from './types.js';
import type {
  ImplementationExecution,
  ImplementationNeed,
  ImplementationExecutedEvent,
  ImplementationIdentifiedEvent,
  Investment,
  InvestmentListener,
  InvestmentContext,
  Project,
  Snapshot,
  ReviewInvestment,
  NeedComplexity,
  PendingReview,
} from '../common/types.js';
import {buildMultiplier, createImplementationFactory} from './implementation.js';

interface WorkContext {
  readonly queue: {
    add(investment: Investment): void;
    remove(investment: Investment): void;
    values(): readonly Investment[];
  };
  readonly state: Project;
  readonly review: {
    readonly required: boolean;
    readonly feedbackProbability: number;
    create(batch: Omit<PendingReview, 'readyDay'>): ReviewInvestment;
    incidentalFeedback(context: InvestmentContext, opportunities: number): void;
  };
  readonly listeners: readonly InvestmentListener<ImplementationExecutedEvent, ImplementationIdentifiedEvent>[];
  canBuild(): boolean;
  start(): void;
  duringImplementation(effort: number, amount: number): void;
  log(action: string, details?: Record<string, number>): void;
}

/** Coordinates identified implementation and progress shared across needs. */
export class ImplementationWork implements InvestmentListener<ImplementationExecutedEvent> {
  readonly factory;
  private readonly implementationExecution: ImplementationExecution;
  private totalBuiltUnits = 0;
  private nextBuildUnit = 1;
  private carriedRate: number | null = null;
  private activeImplementation?: ImplementationNeed;
  private readonly feedbackRandom: Random;
  private unsubmittedReviewOpportunities = 0;

  constructor(
    private readonly configuration: ImplementationConfig,
    private readonly seed: number,
    private readonly project: WorkContext,
  ) {
    this.feedbackRandom = new Random(seedOf(seed, 16, 1));
    this.implementationExecution = {
      start: () => project.start(),
      duringImplementation: (effort, amount) => project.duringImplementation(effort, amount),
      available: need => project.canBuild() && this.canImplement(need),
      amount: need => this.prepareImplementation(need),
      multiplier: () => this.multiplier(),
      recordProgress: amount => project.state.completeWork(amount),
      listeners: [...project.listeners, this],
    };
    this.factory = createImplementationFactory(configuration, seed, {
      nextImplementationIndex: () => project.state.implementationIdentified,
      readContext: () => project.state.resolutionContext(),
      execution: this.implementationExecution,
    });
  }

  restore(snapshot: Snapshot): void {
    for (const need of snapshot.implementation?.implementations ?? []) {
      const restored = need.copy(this.implementationExecution);
      this.project.queue.add(restored);
      restored.identified?.(true);
      if (restored.started) {
        this.activeImplementation = restored;
      }
    }
    this.unsubmittedReviewOpportunities = snapshot.unsubmittedReviewOpportunities ?? 0;
    this.totalBuiltUnits = snapshot.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot.nextBuildUnit ?? 1;
    this.carriedRate = snapshot.carriedBuildRate ?? null;
  }

  snapshot() {
    return {
      totalBuiltUnits: this.totalBuiltUnits,
      nextBuildUnit: this.nextBuildUnit,
      unsubmittedReviewOpportunities: this.unsubmittedReviewOpportunities,
      implementations: this.implementations.map(need => need.copy()),
      carriedBuildRate: this.totalBuiltUnits > this.nextBuildUnit - 1 + 1e-9
        ? this.multiplier() : null,
    };
  }

  private get implementations(): ImplementationNeed[] {
    const needs = this.project.queue.values().filter(
        (investment): investment is ImplementationNeed =>
          'kind' in investment && investment.kind === 'implementation');
    // Partially built implementation must retain its pending review.
    const active = needs.findIndex(need => need.started);
    if (active > 0) {
      const need = needs[active];
      needs.splice(active, 1);
      needs.unshift(need);
    }
    return needs;
  }

  resize(previousRemaining: number, newNeeds?: ImplementationNeed[]): void {
    const target = this.project.state.remainingWork;
    const increase = Math.max(0, target - previousRemaining);
    const cancelledActive = this.trimImplementation(target);
    if (cancelledActive) {
      this.submitReview(cancelledActive);
    }
    const needs = newNeeds ?? this.factory.implementationNeeds(increase);
    for (const need of needs) {
      const identified = this.project.state.limitImplementation(need);
      if (identified) {
        this.project.queue.add(identified);
        identified.identified?.();
      }
    }
  }

  private trimImplementation(target: number) {
    const needs = this.implementations;
    const active = needs[0];
    while (sum(needs.map(need => need.remaining)) > target + 1e-9) {
      const need = needs[needs.length - 1];
      need.reduceRemaining(Math.min(
          need.remaining, sum(needs.map(item => item.remaining)) - target));
      if (need.remaining <= 1e-9) {
        needs.pop();
        this.project.queue.remove(need);
        if (need === this.activeImplementation) {
          this.activeImplementation = undefined;
        }
      }
    }
    return active && !needs.includes(active) ? active.complexity : undefined;
  }

  private canImplement(need: ImplementationNeed): boolean {
    return need.remaining > 1e-9 &&
        (!this.activeImplementation || this.activeImplementation === need);
  }

  private prepareImplementation(need: ImplementationNeed): number {
    check(this.canImplement(need), 'implementation need is not available');
    return Math.min(this.project.state.remainingWork, this.nextBuildUnit - this.totalBuiltUnits, need.remaining);
  }

  private multiplier(): number {
    return this.carriedRate ?? buildMultiplier(
        this.seed, Math.trunc(this.nextBuildUnit), this.configuration.buildVariability);
  }

  /** Submit completed work even when a final implementation need is partial. */
  submitRemainingReview(): void {
    if (this.project.state.remainingWork <= 1e-9) {
      this.submitReview();
    }
  }

  private submitReview(complexity?: NeedComplexity): ReviewInvestment | undefined {
    const {state, review, queue} = this.project;
    if (!review.required || state.unsubmittedWork <= 1e-9) {
      return undefined;
    }
    const workUnits = state.submitWork();
    const needComplexity = complexity ?? this.factory.restoreImplementation(workUnits).complexity;
    const investment = review.create({
      workUnits,
      feedbackOpportunities: this.unsubmittedReviewOpportunities,
      requirementsComplexity: needComplexity.requirements_complexity,
      codeComplexity: needComplexity.code_complexity,
    });
    this.unsubmittedReviewOpportunities = 0;
    queue.add(investment);
    investment.identified?.();
    return investment;
  }

  onExecuted(event: ImplementationExecutedEvent, context: InvestmentContext): void {
    const {investment: need, amount, resolution} = event;
    this.totalBuiltUnits += amount;
    this.activeImplementation = resolution ? undefined : need;
    const review = resolution ? this.submitReview(resolution) : undefined;
    if (resolution) {
      this.project.queue.remove(need);
    }
    this.project.log('build');
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      const opportunities = Number(this.feedbackRandom.random() < this.project.review.feedbackProbability);
      if (opportunities) {
        if (!this.project.review.required) {
          this.project.review.incidentalFeedback(context, opportunities);
        } else if (review) {
          review.addFeedback(opportunities);
        } else {
          this.unsubmittedReviewOpportunities += opportunities;
        }
      }
    }
  }
}
