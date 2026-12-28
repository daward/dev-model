import {hasFixedScope} from '../config.js';
import {check, sum} from '../common.js';
import type {Config} from '../config.js';
import {buildMultiplier, Random, seedOf} from '../random.js';
import type {InvestmentQueue} from '../investment-queue.js';
import type {
  AlignmentNeed,
  Channel,
  DetectionChannel,
  DiscoveryContext,
  DeliveryAudit,
  ImplementationExecution,
  ImplementationNeed,
  ImplementationProgress,
  NeedComplexity,
  NeedFactory,
  Project,
  Resolution,
  ReleaseRule,
  ResolutionContext,
  Snapshot,
  StoryResolution,
} from '../types.js';
import {createNeedFactory} from './factory.js';
import {auditDelivery} from './audit.js';
import {snapshotQuestion} from './question.js';
import type {QuestionExecution} from './question.js';

interface ProjectNeeds {
  readonly queue: InvestmentQueue;
  readonly releasePolicy: ReleaseRule;
  readonly channels: readonly DetectionChannel[];
  readonly state: Project;
  readonly questionExecution: Pick<QuestionExecution, 'duringResolution' | 'recordEffort'>;
  canBuild(): boolean;
  invalidateReview(fraction: number): void;
  addScope(amount: number): void;
  readonly implementationExecution: Pick<
    ImplementationExecution, 'start' | 'duringImplementation' | 'recordProgress'
  >;
  submitForReview(complexity: NeedComplexity): void;
  feedback(completed: boolean): void;
  log(action: string, details?: Record<string, number>): void;
}

/** The discovered alignment needs in the project's investment queue. */
export class AlignmentNeeds {
  private readonly investments: InvestmentQueue;
  private readonly factory: NeedFactory;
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
  private invalidated = 0;
  private scopeCorrection = 0;

  constructor(
    private readonly configuration: Config,
    private readonly seed: number,
    private readonly project: ProjectNeeds,
  ) {
    this.investments = project.queue;
    this.implementationExecution = {
      ...project.implementationExecution,
      available: need => this.project.canBuild() && this.canImplement(need),
      amount: need => this.prepareImplementation(need),
      multiplier: () => this.multiplier(),
      complete: (need, progress) => this.complete(need, progress),
    };
    this.factory = createNeedFactory(configuration, seed, {
      releasePolicy: project.releasePolicy,
      channels: project.channels,
      nextImplementationIndex: () => this.addedCount,
      resolutionContext: () => this.context(),
      questionExecution: {
        ...project.questionExecution,
        tracksActualScope: hasFixedScope(configuration),
        apply: resolution => this.applyResolution(resolution),
      },
      implementationExecution: this.implementationExecution,
    });
    // Independent of question discovery.
    this.discovery = new Random(seedOf(seed, 1000037, 712));
  }

  restore(snapshot: Snapshot): void {
    const scopeGap = hasFixedScope(this.configuration)
        ? this.configuration.T0 - snapshot.understoodScope : undefined;
    for (const question of this.factory.restoreQuestions(snapshot.knownNeeds ?? [], scopeGap)) {
      this.investments.add(question);
    }
    for (const need of snapshot.implementation?.implementations ?? []) {
      const restored = need.copy(this.implementationExecution);
      this.investments.add(restored);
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

  discoverQuestion(channel: Channel, random: Random): void {
    const {actualScope, understoodScope, completedWork} = this.project.state;
    const fixedScope = hasFixedScope(this.configuration);
    const context: DiscoveryContext = {
      exposedWork: completedWork,
      understoodScope,
      actual: fixedScope
          ? {scope: actualScope, validWork: this.validImplementation()} : undefined,
      scopeGap: fixedScope
          ? actualScope - understoodScope - this.knownScopeCorrection() : undefined,
    };
    this.investments.add(this.factory.discoverQuestion(channel, random, context));
  }

  context(): ResolutionContext {
    const {completedWork, understoodScope} = this.project.state;
    return {
      exposedWork: completedWork,
      understoodScope,
      remainingImplementation: this.remainingWork,
    };
  }

  audit(acceptedWork: number, hiddenNeeds: readonly number[]): DeliveryAudit {
    return auditDelivery(this.configuration, {
      acceptedWork,
      understoodScope: this.project.state.understoodScope,
      knownNeeds: this.questions,
      hiddenNeeds,
    }, this.factory, this.seed);
  }

  get invalidatedWork(): number {
    return this.invalidated;
  }

  get correctedScope(): number {
    return this.scopeCorrection;
  }

  reconcileScope(): void {
    const state = this.project.state;
    const correction = state.actualScope - state.understoodScope -
        this.knownScopeCorrection();
    if (Math.abs(correction) <= 1e-9) {
      return;
    }
    const previousRemaining = this.remainingWork;
    this.scopeCorrection += state.correctUnderstoodScope(correction);
    this.resizeImplementation(previousRemaining);
  }

  private applyResolution(resolution: Resolution): number {
    const state = this.project.state;
    const previousRemaining = this.remainingWork;
    const loss = resolution.implementationInvalidated;
    const fraction = state.completedWork > 0 ? loss / state.completedWork : 0;
    state.invalidateWork(loss);
    this.project.invalidateReview(fraction);
    const correction = state.correctUnderstoodScope(resolution.scopeCorrection);
    this.invalidated += loss;
    this.scopeCorrection += correction;
    this.resizeImplementation(previousRemaining, resolution.createNeeds());
    if (correction > 0 && !hasFixedScope(this.configuration)) {
      this.project.addScope(correction);
    }
    return correction;
  }

  estimateQuestion(channel: Channel, size: number) {
    return this.factory.estimateQuestion(channel, size);
  }

  restoreComplexity(amount: number) {
    return this.factory.restoreImplementation(amount).complexity;
  }

  get added(): number {
    return this.addedCount;
  }

  get builtUnits(): number {
    return this.built;
  }

  get buildingEffort(): number {
    return this.effort;
  }

  get summary() {
    return {
      count: this.implementations.length,
      added: this.addedCount,
      completed: this.completedCount,
      cancelled: this.cancelledCount,
      resolved: this.resolved.map(story => ({...story})),
    };
  }

  snapshot() {
    return {
      knownNeeds: this.questions.map(snapshotQuestion),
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

  get questions(): AlignmentNeed[] {
    return this.investments.values().filter((investment): investment is AlignmentNeed =>
      'kind' in investment && investment.kind === 'question');
  }

  get implementations(): ImplementationNeed[] {
    const needs = this.investments.values().filter((investment): investment is ImplementationNeed =>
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

  knownScopeCorrection(): number {
    const context = this.context();
    return sum(this.questions.map(need => need.resolve(context).scopeCorrection));
  }

  validImplementation(): number {
    const context = this.context();
    let validWork = context.exposedWork;
    for (const need of this.questions) {
      validWork -= need.resolve({...context, exposedWork: validWork}).implementationInvalidated;
    }
    return validWork;
  }

  private get remainingWork(): number {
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

  private resizeImplementation(previousRemaining: number, newNeeds?: ImplementationNeed[]): void {
    const target = this.remainingWork;
    const increase = Math.max(0, target - previousRemaining);
    const cancelledActive = this.trimImplementation(target);
    if (cancelledActive) {
      this.project.submitForReview(cancelledActive);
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
    this.investments.add(identified);
    this.addedCount++;
    return {size: amount, ...identified.complexity};
  }

  /** Cancel or trim identified work when understood scope shrinks. */
  private trimImplementation(target: number) {
    const needs = this.implementations;
    const active = needs[0];
    while (sum(needs.map(need => need.remaining)) > target + 1e-9) {
      const need = needs[needs.length - 1];
      need.reduceRemaining(Math.min(
          need.remaining, sum(needs.map(item => item.remaining)) - target));
      if (need.remaining <= 1e-9) {
        needs.pop();
        this.investments.remove(need);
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

  private complete(need: ImplementationNeed, progress: ImplementationProgress): void {
    const {amount, effort, resolution} = progress;
    this.effort += effort;
    this.built += amount;
    this.totalBuiltUnits += amount;
    this.activeImplementation = resolution ? undefined : need;
    if (resolution) {
      this.investments.remove(need);
      this.completedCount++;
      this.resolved.push(resolution);
      this.project.submitForReview(resolution);
    }
    this.project.log('build');
    if (this.totalBuiltUnits >= this.nextBuildUnit - 1e-9) {
      this.nextBuildUnit++;
      this.carriedRate = null;
      this.project.feedback(!!resolution);
    }
  }

  nextImplementation(): ImplementationNeed | undefined {
    return this.implementations[0];
  }
}
