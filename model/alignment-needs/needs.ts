import {check, sum} from '../common.js';
import type {Config} from '../config.js';
import {buildMultiplier, Random, seedOf} from '../random.js';
import type {InvestmentQueue} from '../investment-queue.js';
import type {
  AlignmentNeed,
  Channel,
  DetectionChannel,
  DiscoveryContext,
  ImplementationExecution,
  ImplementationNeed,
  ImplementationProgress,
  NeedComplexity,
  NeedFactory,
  ReleaseRule,
  ResolutionContext,
  Snapshot,
  StoryResolution,
} from '../types.js';
import {createNeedFactory} from './factory.js';
import {snapshotQuestion} from './question.js';
import type {QuestionExecution} from './question.js';

interface ProjectNeeds {
  readonly queue: InvestmentQueue;
  readonly releasePolicy: ReleaseRule;
  readonly channels: readonly DetectionChannel[];
  context(): ResolutionContext;
  readonly questionExecution: QuestionExecution;
  readonly implementationExecution: Pick<
    ImplementationExecution, 'start' | 'duringImplementation' | 'recordProgress'
  >;
  remainingWork(): number;
  setRemainingWork(amount: number): void;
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
  private built = 0;
  private effort = 0;

  constructor(
    private readonly configuration: Config,
    private readonly seed: number,
    private readonly project: ProjectNeeds,
  ) {
    this.investments = project.queue;
    this.implementationExecution = {
      ...project.implementationExecution,
      amount: need => this.prepareImplementation(need),
      multiplier: () => this.multiplier(),
      complete: (need, progress) => this.complete(need, progress),
    };
    this.factory = createNeedFactory(configuration, seed, {
      releasePolicy: project.releasePolicy,
      channels: project.channels,
      nextImplementationIndex: () => this.addedCount,
      resolutionContext: () => project.context(),
      questionExecution: project.questionExecution,
      implementationExecution: this.implementationExecution,
    });
    // Independent of question discovery.
    this.discovery = new Random(seedOf(seed, 1000037, 712));
  }

  restore(snapshot: Snapshot): void {
    const scopeGap = this.configuration.world_model === 'fixed_scope'
        ? this.configuration.T0 - snapshot.understoodScope : undefined;
    for (const question of this.factory.restoreQuestions(snapshot.knownNeeds ?? [], scopeGap)) {
      this.investments.add(question);
    }
    for (const need of snapshot.implementation?.implementations ?? []) {
      this.investments.add(need.copy(this.implementationExecution));
    }
    this.addedCount = snapshot.implementation?.added ?? 0;
    this.completedCount = snapshot.implementation?.completed ?? 0;
    this.cancelledCount = snapshot.implementation?.cancelled ?? 0;
    this.resolved = snapshot.implementation?.resolved.map(story => ({...story})) ?? [];
    this.totalBuiltUnits = snapshot.totalBuiltUnits ?? 0;
    this.nextBuildUnit = snapshot.nextBuildUnit ?? 1;
    this.carriedRate = snapshot.carriedBuildRate ?? null;
  }

  createQuestion(channel: Channel, random: Random, context: DiscoveryContext): AlignmentNeed {
    return this.factory.discoverQuestion(channel, random, context);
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
    const context = this.project.context();
    return sum(this.questions.map(need => need.resolve(context).scopeCorrection));
  }

  validImplementation(): number {
    const context = this.project.context();
    let validWork = context.exposedWork;
    for (const need of this.questions) {
      validWork -= need.resolve({...context, exposedWork: validWork}).implementationInvalidated;
    }
    return validWork;
  }

  private get remainingWork(): number {
    return this.project.remainingWork();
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

  resizeImplementation(target: number, newNeeds?: ImplementationNeed[]): void {
    const increase = Math.max(0, target - this.remainingWork);
    this.project.setRemainingWork(target);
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
        this.cancelledCount++;
      }
    }
    return active && !needs.includes(active) ? active.complexity : undefined;
  }

  availableImplementation(): readonly ImplementationNeed[] {
    const needs = this.implementations;
    return needs[0]?.started ? [needs[0]] : needs;
  }

  private prepareImplementation(need: ImplementationNeed): number {
    check(this.availableImplementation().includes(need) && need.remaining > 1e-9,
      'implementation need is not available');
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
    this.project.setRemainingWork(this.remainingWork - amount);
    this.totalBuiltUnits += amount;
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
