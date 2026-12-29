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
  private readonly feedbackRandom: Random;

  constructor(
    private readonly configuration: ImplementationConfig,
    private readonly seed: number,
    private readonly project: WorkContext,
  ) {
    this.feedbackRandom = new Random(seedOf(seed, 16, 1));
    this.implementationExecution = {
      start: () => project.start(),
      reviewsRequired: project.review.required,
      onInvalidation: listener => project.state.onInvalidation(listener),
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

    }
    // Old snapshots attributed all unsubmitted work to the sole partially built need.
    const active = this.implementations.find(need => need.started);
    if (active && snapshot.unsubmittedWork && !this.implementations.some(need => need.unsubmittedReview.workUnits > 0)) {
      active.unsubmittedReview.workUnits = snapshot.unsubmittedWork;
      active.unsubmittedReview.feedbackOpportunities = snapshot.unsubmittedReviewOpportunities ?? 0;
    }
    this.totalBuiltUnits = snapshot.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot.nextBuildUnit ?? 1;
    this.carriedRate = snapshot.carriedBuildRate ?? null;
  }

  snapshot() {
    return {
      totalBuiltUnits: this.totalBuiltUnits,
      nextBuildUnit: this.nextBuildUnit,
      unsubmittedReviewOpportunities: sum(this.implementations.map(need => need.unsubmittedReview.feedbackOpportunities)),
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
    return needs.sort((a, b) => Number(b.started) - Number(a.started));
  }

  resize(previousRemaining: number, newNeeds?: ImplementationNeed[]): void {
    const target = this.project.state.remainingWork;
    const increase = Math.max(0, target - previousRemaining);
    this.trimImplementation(target);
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
    while (sum(needs.map(need => need.remaining)) > target + 1e-9) {
      const need = needs[needs.length - 1];
      need.reduceRemaining(Math.min(
          need.remaining, sum(needs.map(item => item.remaining)) - target));
      if (need.remaining <= 1e-9) {
        needs.pop();
        this.project.queue.remove(need);
        this.submitReview(need);
        need.detach();
      }
    }
  }

  private canImplement(need: ImplementationNeed): boolean {
    return need.remaining > 1e-9;
  }

  private prepareImplementation(need: ImplementationNeed): number {
    check(this.canImplement(need), 'implementation need is not available');
    return Math.min(this.project.state.remainingWork, this.nextBuildUnit - this.totalBuiltUnits, need.remaining);
  }

  private multiplier(): number {
    return this.carriedRate ?? buildMultiplier(
        this.seed, Math.trunc(this.nextBuildUnit), this.configuration.buildVariability);
  }

  /** Submit the review of this particular implementation, never another's partial work. */
  private submitReview(need: ImplementationNeed): ReviewInvestment | undefined {
    const {state, review, queue} = this.project;
    if (!review.required || need.unsubmittedReview.workUnits <= 1e-9) {
      return undefined;
    }
    const workUnits = state.submitWork(need.unsubmittedReview.workUnits);
    const investment = review.create({
      workUnits,
      author: need.author,
      feedbackOpportunities: need.unsubmittedReview.feedbackOpportunities,
      requirementsComplexity: need.complexity.requirements_complexity,
      codeComplexity: need.complexity.code_complexity,
    });
    need.clearReview();
    queue.add(investment);
    investment.identified?.();
    return investment;
  }

  onExecuted(event: ImplementationExecutedEvent, context: InvestmentContext): void {
    const {investment: need, amount, resolution} = event;
    this.totalBuiltUnits += amount;
    if (resolution || this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.project.log('build', {person: need.author ?? -1});
    }
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      const opportunities = Number(this.feedbackRandom.random() < this.project.review.feedbackProbability);
      if (opportunities) {
        if (!this.project.review.required) {
          context.complete(() => this.project.review.incidentalFeedback(context, opportunities));
        } else {
          need.unsubmittedReview.feedbackOpportunities += opportunities;
        }
      }
    }
    if (resolution) {
      this.project.queue.remove(need);
      this.submitReview(need);
      need.detach();
    }
  }

}
