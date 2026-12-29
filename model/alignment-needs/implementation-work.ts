import {check, sum} from '../common/utils.js';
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
  WorkAcceptance,
} from '../common/types.js';
import {buildMultiplier, createImplementationFactory} from './implementation.js';

interface WorkContext {
  readonly queue: {
    add(investment: Investment): void;
    remove(investment: Investment): void;
    values(): readonly Investment[];
  };
  readonly state: Project;
  readonly acceptance: WorkAcceptance;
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

  constructor(
    private readonly configuration: ImplementationConfig,
    private readonly seed: number,
    private readonly project: WorkContext,
  ) {
    this.implementationExecution = {
      start: () => project.start(),
      duringImplementation: (effort, amount) => project.duringImplementation(effort, amount),
      available: need => project.canBuild() && this.canImplement(need),
      amount: need => this.prepareImplementation(need),
      multiplier: () => this.multiplier(),
      recordProgress: amount => {
        project.state.completeWork(amount);
        project.acceptance.recordWork(amount);
      },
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
    this.totalBuiltUnits = snapshot.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot.nextBuildUnit ?? 1;
    this.carriedRate = snapshot.carriedBuildRate ?? null;
  }

  snapshot() {
    return {
      totalBuiltUnits: this.totalBuiltUnits,
      nextBuildUnit: this.nextBuildUnit,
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
      this.project.acceptance.submit(cancelledActive);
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

  onExecuted(event: ImplementationExecutedEvent, context: InvestmentContext): void {
    const {investment: need, amount, resolution} = event;
    this.totalBuiltUnits += amount;
    this.activeImplementation = resolution ? undefined : need;
    if (resolution) {
      this.project.queue.remove(need);
    }
    this.project.log('build');
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      this.project.acceptance.feedback(context, !!resolution);
    }
  }
}
