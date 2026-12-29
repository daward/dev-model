import {check, complexityAdjustedSize, sum} from '../common/utils.js';
import {Channel} from '../common/types.js';
import type {Investment, InvestmentAvailability, InvestmentContext, InvestmentExecutionEvent, ImplementationExecutedEvent, InvestmentListener, DiscoveryContext, NeedFactory, NeedComplexity, PendingReview, ReviewSnapshot, ReviewSummary, Snapshot, WorkAcceptance} from '../common/types.js';
import {Random, seedOf} from '../common/random.js';
import type {CodeReviewConfig} from './types.js';
import type {DetectionChannel} from './channel.js';
import type {ProjectConfidence} from './confidence.js';

interface CodeReviewExecutedEvent extends InvestmentExecutionEvent {
  readonly kind: 'codeReview';
  readonly accepted: number;
  readonly found: number;
}

interface ReviewDependencies {
  readonly confidence: ProjectConfidence;
  restoreComplexity(amount: number): NeedComplexity;
  elapsed(): number;
  remainingWork(): number;
  readonly random?: Random;
  readonly listeners?: readonly InvestmentListener<CodeReviewExecutedEvent>[];
}

/** Custom review execution can retain its original discovery callback. */
export type ReviewExecution = ReviewDependencies & (
  {questionFactory: Pick<NeedFactory, 'discoverQuestion'>; discoveryContext(): DiscoveryContext} |
  {addDiscoveredQuestion(channel: Channel, random: Random): void} |
  {discoverQuestions(channel: Channel, expected: number): number}
);

/** Detection triggered by reviewing completed implementation. */
export class CodeReview implements Investment, WorkAcceptance {
  private readonly minimumCost: number;
  private readonly rate: number;
  private readonly buildingRate: number;
  private readonly codeComplexity: number;
  readonly required: boolean;
  private readonly latency: number;
  private readonly capacity: number;
  private unsubmittedWork: number;
  private unsubmittedOpportunities: number;
  private readonly pendingReviews: PendingReview[];
  private spentEffort = 0;
  private reviewedBatches = 0;
  private idleDays = 0;
  private peakPending: number;
  private pendingArea = 0;
  private readonly feedbackProbability: number;
  private readonly feedbackRandom: Random;
  private readonly listeners: readonly InvestmentListener<CodeReviewExecutedEvent>[];
  // Observed team-61 gross review-session P90/P10 = 147.2/6, rounded.
  private readonly maxCostMultiplier = 24.5;

  constructor(
    configuration: CodeReviewConfig,
    snapshot: ReviewSnapshot = {},
    private readonly execution?: ReviewExecution,
    seed = 0,
  ) {
    this.feedbackRandom = execution?.random ?? new Random(seedOf(seed, 16, 1));
    this.listeners = execution?.listeners?.slice() ?? [];
    this.minimumCost = configuration.minimumCost;
    this.rate = configuration.discoveryRate;
    this.buildingRate = configuration.buildingRate;
    this.codeComplexity = configuration.codeComplexity;
    this.required = configuration.required;
    this.latency = configuration.latency;
    this.capacity = configuration.capacity;
    this.unsubmittedWork = snapshot.unsubmittedWork ?? 0;
    this.unsubmittedOpportunities = snapshot.unsubmittedReviewOpportunities ?? 0;
    this.pendingReviews = snapshot.pendingReviews?.map(review => ({...review})) ?? [];
    this.feedbackProbability = configuration.feedbackProbability;
    this.peakPending = this.pendingWork;
  }

  private get dependencies(): ReviewExecution {
    if (!this.execution) {
      throw new Error('code review has no execution dependencies');
    }
    return this.execution;
  }

  get valid(): boolean {
    return Number.isFinite(this.minimumCost) && this.minimumCost > 0 &&
        Number.isFinite(this.rate) && this.rate >= 0 &&
        (!this.required || (this.capacity >= 2 &&
          Number.isFinite(this.latency) && this.latency >= 0));
  }

  validateSnapshot(snapshot?: Snapshot): void {
    check(!this.required || this.valid, 'invalid review configuration');
    if (snapshot && !snapshot.implementation && this.hasUnsubmittedWork) {
      throw new Error('Snapshot must include active implementation need');
    }
  }

  acceptanceState(day: number): Record<string, number> {
    return this.required ? {pendingWork: this.pendingWork, day} : {};
  }

  summarizeReviews(elapsed: number): ReviewSummary | undefined {
    return this.required ? this.summarize(elapsed) : undefined;
  }

  get pendingWork(): number {
    return this.unsubmittedWork + sum(this.pendingReviews.map(review => review.workUnits));
  }

  get pendingCount(): number {
    return this.pendingReviews.length;
  }

  get hasUnsubmittedWork(): boolean {
    return this.unsubmittedWork > 1e-9;
  }

  get effort(): number {
    return this.spentEffort;
  }

  observeEffort<T>(effort: number, action: () => T): T {
    this.pendingArea += this.pendingWork * effort / this.capacity;
    const result = action();
    this.peakPending = Math.max(this.peakPending, this.pendingWork);
    return result;
  }

  recordIdle(days: number): void {
    this.pendingArea += this.pendingWork * days;
    this.idleDays += days;
  }

  summarize(elapsedDays: number): ReviewSummary {
    return {
      effort: this.effort,
      idleDays: this.idleDays,
      batches: this.reviewedBatches,
      peakPending: this.peakPending,
      meanPending: this.pendingArea / Math.max(1e-12, elapsedDays),
      pendingWork: this.pendingWork,
    };
  }

  nextAvailability(): {day: number; waitEvent: string} | undefined {
    const batch = this.pendingReviews[0];
    return this.required && batch
        ? {day: batch.readyDay, waitEvent: 'wait_review'} : undefined;
  }

  prepare(): void {
    if (this.required && this.dependencies.remainingWork() <= 1e-9) {
      this.submit();
    }
  }

  availability(): InvestmentAvailability {
    const next = this.nextAvailability();
    return next && next.day <= this.dependencies.elapsed() + 1e-9
        ? 'immediate' : 'unavailable';
  }

  economicValue(): number {
    // The immediate-review mandate controls selection for now.
    // Economic review timing will require its own marginal-cost calculation.
    return 0;
  }

  onExecuted(event: ImplementationExecutedEvent): void {
    if (event.resolution) {
      this.submit(event.resolution);
    }
  }

  /** Hold completed work for review when required. */
  recordWork(amount: number): void {
    if (this.required) {
      this.unsubmittedWork += amount;
    }
  }

  submit(complexity?: NeedComplexity): void {
    if (!this.required || !this.hasUnsubmittedWork) {
      return;
    }
    const needComplexity = complexity ??
        this.dependencies.restoreComplexity(this.unsubmittedWork);
    this.pendingReviews.push({
      workUnits: this.unsubmittedWork,
      readyDay: this.dependencies.elapsed() + this.latency,
      feedbackOpportunities: this.unsubmittedOpportunities,
      requirementsComplexity: needComplexity.requirements_complexity,
      codeComplexity: needComplexity.code_complexity,
    });
    this.unsubmittedWork = 0;
    this.unsubmittedOpportunities = 0;
  }

  invalidate(fraction: number): void {
    if (!this.required) {
      return;
    }
    this.unsubmittedWork *= 1 - fraction;
    for (const batch of this.pendingReviews) {
      batch.workUnits *= 1 - fraction;
    }
  }

  snapshot(): ReviewSnapshot {
    return {
      pendingReviews: this.pendingReviews.map(review => ({...review})),
      unsubmittedWork: this.unsubmittedWork,
      unsubmittedReviewOpportunities: this.unsubmittedOpportunities,
    };
  }

  /** Review cost depends on the completed need's own complexity. */
  cost(amount: number, complexity: NeedComplexity): number {
    const multiplier = 1 + Math.max(0, amount) / this.buildingRate
        * (1 + complexity.requirements_complexity + complexity.code_complexity);
    return this.minimumCost * Math.min(this.maxCostMultiplier, multiplier);
  }

  execute(project: InvestmentContext): void {
    const batch = this.pendingReviews[0];
    if (!batch || this.availability() !== 'immediate') {
      throw new Error('code review is unavailable');
    }
    const complexity = this.complexity(batch);
    const cost = this.cost(batch.workUnits, complexity);
    project.spend(cost, () => this.dependencies.confidence.elapse(cost));
    this.spentEffort += cost;
    for (const listener of this.listeners) {
      listener.onSpent?.({investment: this, kind: 'codeReview', effort: cost});
    }
    const {confidence} = this.dependencies;
    const expected = this.applyDetection(
        confidence.channel(Channel.ExistingHow),
        confidence.scope(Channel.ExistingHow),
        batch.feedbackOpportunities);
    const found = this.discoverQuestions(expected, project);
    this.pendingReviews.shift();
    this.reviewedBatches++;
    const event: CodeReviewExecutedEvent = {
      investment: this, kind: 'codeReview', completed: false, effort: cost,
      accepted: batch.workUnits, found,
    };
    for (const listener of this.listeners) {
      listener.onExecuted?.(event, project);
    }
    project.log('code_review', {accepted: batch.workUnits, found, cost, ...complexity});
  }

  private complexity(batch: PendingReview): NeedComplexity {
    const {requirementsComplexity, codeComplexity} = batch;
    if (requirementsComplexity !== undefined && codeComplexity !== undefined) {
      return {
        requirements_complexity: requirementsComplexity,
        code_complexity: codeComplexity,
      };
    }
    // Older snapshots do not store the complexity of already-built work.
    const restored = this.dependencies.restoreComplexity(batch.workUnits);
    return {
      requirements_complexity: requirementsComplexity ?? restored.requirements_complexity,
      code_complexity: codeComplexity ?? restored.code_complexity,
    };
  }

  /** A completed work unit may expose a need during review or incidental feedback. */
  feedback(project: InvestmentContext, completed: boolean): void {
    const opportunities = Number(this.feedbackRandom.random() < this.feedbackProbability);
    if (!opportunities) {
      return;
    }
    if (this.required) {
      if (completed && this.pendingReviews.length) {
        this.pendingReviews[this.pendingReviews.length - 1].feedbackOpportunities += opportunities;
      } else {
        this.unsubmittedOpportunities += opportunities;
      }
      return;
    }
    const {confidence} = this.dependencies;
    if (confidence.understoodScope) {
      const expected = confidence.channel(Channel.ExistingHow).learnByDoing(
          opportunities / this.buildingRate, confidence.scope(Channel.ExistingHow));
      project.log('incidental', {
        channel: Channel.ExistingHow,
        found: this.discoverQuestions(expected, project),
      });
    }
  }

  private discoverQuestions(expected: number, project: InvestmentContext): number {
    const execution = this.dependencies;
    if ('discoverQuestions' in execution) {
      return execution.discoverQuestions(Channel.CodeReview, expected);
    }
    return execution.confidence.channel(Channel.CodeReview).discoverQuestions(
        expected, random => {
          if ('addDiscoveredQuestion' in execution) {
            execution.addDiscoveredQuestion(Channel.CodeReview, random);
          } else {
            project.add(execution.questionFactory.discoverQuestion(
                Channel.CodeReview, random, execution.discoveryContext()));
          }
        });
  }

  /** Probability of discovering an existing-how hidden need during review. */
  discoveryProbability(exposedWork: number, opportunities: number): number {
    const size = complexityAdjustedSize(exposedWork, this.codeComplexity);
    return -Math.expm1(-this.rate * (opportunities / this.buildingRate) / size);
  }

  applyDetection(
    existingHow: DetectionChannel,
    exposedWork: number,
    opportunities: number,
  ): number {
    return existingHow.applyDetection(
        this.discoveryProbability(exposedWork, opportunities));
  }
}

/** Work acceptance supplies an investment when review is required. */
export function createWorkAcceptance(
  configuration: CodeReviewConfig,
  snapshot: Snapshot | undefined,
  execution: ReviewExecution,
  seed: number,
): CodeReview {
  return new CodeReview(configuration, snapshot, execution, seed);
}
