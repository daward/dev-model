import {complexityAdjustedSize} from '../common.js';
import {Channel} from '../types.js';
import type {InvestmentContext, NeedComplexity, PendingReview} from '../types.js';
import type {Random} from '../random.js';
import type {Config} from '../config.js';
import type {DetectionChannel} from './channel.js';

/** Detection triggered by reviewing completed implementation. */
export class CodeReview {
  private readonly minimumCost: number;
  private readonly rate: number;
  private readonly buildingRate: number;
  private readonly codeComplexity: number;
  private readonly reviewRequired: boolean;
  private readonly feedbackProbability: number;
  // Observed team-61 gross review-session P90/P10 = 147.2/6, rounded.
  private readonly maxCostMultiplier = 24.5;

  constructor(configuration: Config) {
    this.minimumCost = configuration.fDB ?? 0.25;
    this.rate = configuration.kDB ?? 5;
    this.buildingRate = configuration.kB;
    this.codeComplexity = configuration.code_complexity;
    this.reviewRequired = configuration.reviewRequired ?? false;
    this.feedbackProbability = configuration.betaB;
  }

  get valid(): boolean {
    return Number.isFinite(this.minimumCost) && this.minimumCost > 0 &&
        Number.isFinite(this.rate) && this.rate >= 0;
  }

  /** Review cost depends on the completed need's own complexity. */
  cost(amount: number, complexity: NeedComplexity): number {
    const multiplier = 1 + Math.max(0, amount) / this.buildingRate
        * (1 + complexity.requirements_complexity + complexity.code_complexity);
    return this.minimumCost * Math.min(this.maxCostMultiplier, multiplier);
  }

  execute(batch: PendingReview, project: InvestmentContext): void {
    const complexity = this.complexity(batch, project);
    const cost = this.cost(batch.workUnits, complexity);
    project.spend(cost, () => project.channels.elapse(cost));
    project.review.recordEffort(cost);
    const probability = this.discoveryProbability(
        project.channels.scope(Channel.ExistingHow), batch.feedbackOpportunities);
    const expected = project.channels.discoverByReview(probability);
    const found = project.detection.discoverQuestions(Channel.CodeReview, expected);
    project.review.accept();
    project.log('code_review', {accepted: batch.workUnits, found, cost, ...complexity});
  }

  private complexity(batch: PendingReview, project: InvestmentContext): NeedComplexity {
    const {requirementsComplexity, codeComplexity} = batch;
    if (requirementsComplexity !== undefined && codeComplexity !== undefined) {
      return {
        requirements_complexity: requirementsComplexity,
        code_complexity: codeComplexity,
      };
    }
    // Older snapshots do not store the complexity of already-built work.
    const restored = project.review.restoreComplexity(batch.workUnits);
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
    if (this.reviewRequired) {
      project.review.recordFeedback(completed, opportunities);
      return;
    }
    const expected = project.channels.learnByDoing(opportunities / this.buildingRate);
    if (expected !== undefined) {
      project.log('incidental', {
        channel: Channel.ExistingHow,
        found: project.detection.discoverQuestions(Channel.CodeReview, expected),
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
