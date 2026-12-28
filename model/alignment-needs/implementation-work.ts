import {check, sum} from '../common.js';
import type {Config} from '../config.js';
import {buildMultiplier, Random, seedOf} from '../random.js';
import type {InvestmentQueue} from '../investment-queue.js';
import type {
  ImplementationExecution,
  ImplementationNeed,
  ImplementationProgress,
  InvestmentContext,
  Project,
  ResolutionContext,
  Snapshot,
  StoryResolution,
  WorkAcceptance,
} from '../types.js';
import {createImplementationFactory} from './implementation.js';

interface WorkContext {
  readonly queue: InvestmentQueue;
  readonly state: Project;
  readonly acceptance: WorkAcceptance;
  canBuild(): boolean;
  start(): void;
  duringImplementation(effort: number, amount: number): void;
  log(action: string, details?: Record<string, number>): void;
}

/** Coordinates identified implementation and progress shared across needs. */
export class ImplementationWork {
  private readonly factory;
  private readonly implementationExecution: ImplementationExecution;
  private readonly discovery: Random;
  private addedCount = 0;
  private completedCount = 0;
  private cancelledCount = 0;
  private resolved: StoryResolution[] = [];
  private totalBuiltUnits = 0;
  private nextBuildUnit = 1;
  private carriedRate: number | null = null;
  private activeImplementation?: ImplementationNeed;
  private built = 0;
  private effort = 0;

  constructor(
    private readonly configuration: Config,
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
      complete: (need, progress, context) => this.complete(need, progress, context),
    };
    this.factory = createImplementationFactory(configuration, seed, {
      nextImplementationIndex: () => this.addedCount,
      readContext: () => this.context(),
      execution: this.implementationExecution,
    });
    // Independent of question discovery.
    this.discovery = new Random(seedOf(seed, 1000037, 712));
  }

  restore(snapshot: Snapshot): void {
    for (const need of snapshot.implementation?.implementations ?? []) {
      const restored = need.copy(this.implementationExecution);
      this.project.queue.add(restored);
      if (restored.started) {
        this.activeImplementation = restored;
      }
    }
    this.addedCount = snapshot.implementation?.added ?? 0;
    this.completedCount = snapshot.implementation?.completed ?? 0;
    this.cancelledCount = snapshot.implementation?.cancelled ?? 0;
    this.resolved = snapshot.implementation?.resolved.map(story => ({...story})) ?? [];
    this.totalBuiltUnits = snapshot.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot.nextBuildUnit ?? 1;
    this.carriedRate = snapshot.carriedBuildRate ?? null;
  }

  context(): ResolutionContext {
    const {completedWork, understoodScope} = this.project.state;
    return {
      exposedWork: completedWork,
      understoodScope,
      remainingImplementation: this.remainingWork,
    };
  }

  restoreComplexity(amount: number) {
    return this.factory.restoreImplementation(amount).complexity;
  }

  planImplementation(work: number): () => ImplementationNeed[] {
    return this.factory.planImplementation(work);
  }

  get openCount(): number {
    return this.implementations.length + this.project.acceptance.pendingCount;
  }

  get pendingCount(): number {
    return this.project.acceptance.pendingCount;
  }

  get storiesAdded(): number {
    return this.addedCount;
  }

  get storySummary() {
    return {
      storiesCompleted: this.completedCount,
      storiesCancelled: this.cancelledCount,
      storiesAdded: this.addedCount,
    };
  }

  get resolvedStories(): StoryResolution[] {
    return this.resolved.map(story => ({...story}));
  }

  get builtUnits(): number {
    return this.built;
  }

  get buildingEffort(): number {
    return this.effort;
  }

  snapshot() {
    return {
      totalBuiltUnits: this.totalBuiltUnits,
      nextBuildUnit: this.nextBuildUnit,
      implementation: {
        implementations: this.implementations.map(need => need.copy()),
        added: this.addedCount,
        completed: this.completedCount,
        cancelled: this.cancelledCount,
        resolved: this.resolved.map(story => ({...story})),
      },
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

  get identifiedWork(): number {
    return sum(this.implementations.map(need => need.remaining));
  }

  get acceptedWork(): number {
    return this.project.state.completedWork - this.project.acceptance.pendingWork;
  }

  get pendingWork(): number {
    return this.project.acceptance.pendingWork;
  }

  get readyForRelease(): boolean {
    return this.remainingWork <= 1e-9 && this.pendingWork <= 1e-9;
  }

  get remainingWork(): number {
    const {understoodScope, completedWork} = this.project.state;
    return Math.max(0, understoodScope - completedWork);
  }

  get requiresImplementationDiscovery(): boolean {
    return this.remainingWork > 1e-9 && this.identifiedWork <= 1e-9;
  }

  private get unidentifiedWork(): number {
    return Math.max(0, this.remainingWork - this.identifiedWork);
  }

  discoverImplementation(probability: number): void {
    if (this.unidentifiedWork <= 1e-9) {
      return;
    }
    const needs = this.factory.discoverImplementation(
        this.unidentifiedWork, probability, this.discovery);
    for (const need of needs) {
      const identified = this.addImplementation(need);
      if (!identified) {
        break;
      }
      this.project.log('implementation_need_identified', {
        ...identified,
        channel: need.channel,
      });
    }
  }

  resize(previousRemaining: number, newNeeds?: ImplementationNeed[]): void {
    const target = this.remainingWork;
    const increase = Math.max(0, target - previousRemaining);
    const cancelledActive = this.trimImplementation(target);
    if (cancelledActive) {
      this.project.acceptance.submit(cancelledActive);
    }
    const needs = newNeeds ?? this.factory.implementationNeeds(increase);
    for (const need of needs) {
      this.addImplementation(need);
    }
  }

  private addImplementation(need: ImplementationNeed) {
    const amount = Math.min(need.remaining, this.unidentifiedWork);
    if (amount <= 1e-9) {
      return undefined;
    }
    const identified = need.limitTo(amount);
    this.project.queue.add(identified);
    this.addedCount++;
    return {size: amount, ...identified.complexity};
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
        this.cancelledCount++;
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
    return Math.min(this.remainingWork, this.nextBuildUnit - this.totalBuiltUnits, need.remaining);
  }

  private multiplier(): number {
    return this.carriedRate ?? buildMultiplier(
        this.seed, Math.trunc(this.nextBuildUnit), this.configuration.build_variability);
  }

  private complete(
    need: ImplementationNeed,
    progress: ImplementationProgress,
    context: InvestmentContext,
  ): void {
    const {amount, effort, resolution} = progress;
    this.effort += effort;
    this.built += amount;
    this.totalBuiltUnits += amount;
    this.activeImplementation = resolution ? undefined : need;
    if (resolution) {
      this.project.queue.remove(need);
      this.completedCount++;
      this.resolved.push(resolution);
      this.project.acceptance.submit(resolution);
    }
    this.project.log('build');
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      this.project.acceptance.feedback(context, !!resolution);
    }
  }

  nextImplementation(): ImplementationNeed | undefined {
    return this.implementations[0];
  }
}
