import {complexityAdjustedSize, sum} from '../common.js';
import {Channel} from '../types.js';
import type {InvestmentContext, NeedComplexity, PendingReview, ReviewSnapshot} from '../types.js';
import type {Random} from '../random.js';
import type {Config} from '../config.js';
import type {DetectionChannel} from './channel.js';
import type {DetectionChannels} from './channels.js';

interface ReviewExecution {
  readonly channels: Pick<
    DetectionChannels, 'elapse' | 'scope' | 'discoverByReview' |
    'discoverQuestions' | 'learnByDoing'
  >;
  restoreComplexity(amount: number): NeedComplexity;
  accept(amount: number): void;
}

/** Detection triggered by reviewing completed implementation. */
export class CodeReview {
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
  private readonly feedbackProbability: number;
  // Observed team-61 gross review-session P90/P10 = 147.2/6, rounded.
  private readonly maxCostMultiplier = 24.5;

  constructor(
    configuration: Config,
    snapshot: ReviewSnapshot = {},
    private readonly execution?: ReviewExecution,
  ) {
    this.minimumCost = configuration.fDB ?? 0.25;
    this.rate = configuration.kDB ?? 5;
    this.buildingRate = configuration.kB;
    this.codeComplexity = configuration.code_complexity;
    this.required = configuration.reviewRequired ?? false;
    this.latency = configuration.tDB ?? 0;
    this.capacity = configuration.R;
    this.unsubmittedWork = snapshot.unsubmittedWork ?? 0;
    this.unsubmittedOpportunities = snapshot.unsubmittedReviewOpportunities ?? 0;
    this.pendingReviews = snapshot.pendingReviews?.map(review => ({...review})) ?? [];
    this.feedbackProbability = configuration.betaB;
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

  get batches(): number {
    return this.reviewedBatches;
  }

  get nextReadyDay(): number {
    const batch = this.pendingReviews[0];
    if (!batch) {
      throw new Error('missing pending review');
    }
    return batch.readyDay;
  }

  /** Return the amount accepted immediately; otherwise hold it for review. */
  recordWork(amount: number): number {
    if (!this.required) {
      return amount;
    }
    this.unsubmittedWork += amount;
    return 0;
  }

  submit(elapsed: number, complexity?: NeedComplexity): void {
    if (!this.required || !this.hasUnsubmittedWork) {
      return;
    }
    const needComplexity = complexity ??
        this.dependencies.restoreComplexity(this.unsubmittedWork);
    this.pendingReviews.push({
      workUnits: this.unsubmittedWork,
      readyDay: elapsed + this.latency,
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

  processReady(elapsed: number, remainingWork: number, project: InvestmentContext): boolean {
    if (!this.required) {
      return false;
    }
    if (remainingWork <= 1e-9) {
      this.submit(elapsed);
    }
    const batch = this.pendingReviews[0];
    if (!batch || !(batch.readyDay <= elapsed + 1e-9)) {
      return false;
    }
    this.execute(batch, project);
    return true;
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

  private execute(batch: PendingReview, project: InvestmentContext): void {
    const complexity = this.complexity(batch);
    const cost = this.cost(batch.workUnits, complexity);
    project.spend(cost, () => this.dependencies.channels.elapse(cost));
    this.spentEffort += cost;
    const probability = this.discoveryProbability(
        this.dependencies.channels.scope(Channel.ExistingHow), batch.feedbackOpportunities);
    const expected = this.dependencies.channels.discoverByReview(probability);
    const found = this.dependencies.channels.discoverQuestions(Channel.CodeReview, expected);
    this.pendingReviews.shift();
    this.dependencies.accept(batch.workUnits);
    this.reviewedBatches++;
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
  feedback(project: InvestmentContext, completed: boolean, random: Random): void {
    const opportunities = Number(random.random() < this.feedbackProbability);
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
    const expected = this.dependencies.channels.learnByDoing(opportunities / this.buildingRate);
    if (expected !== undefined) {
      project.log('incidental', {
        channel: Channel.ExistingHow,
        found: this.dependencies.channels.discoverQuestions(Channel.CodeReview, expected),
      });
    }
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
