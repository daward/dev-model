import {complexityAdjustedSize} from '../complexity.js';
import type {NeedComplexity} from '../complexity.js';
import type {Config} from '../config.js';
import type {DetectionChannel} from './channel.js';

/** Detection triggered by reviewing completed implementation. */
export class CodeReview {
  private readonly minimumCost: number;
  private readonly rate: number;
  private readonly buildingRate: number;
  private readonly codeComplexity: number;
  // Observed team-61 gross review-session P90/P10 = 147.2/6, rounded.
  private readonly maxCostMultiplier = 24.5;

  constructor(configuration: Config) {
    this.minimumCost = configuration.fDB ?? 0.25;
    this.rate = configuration.kDB ?? 5;
    this.buildingRate = configuration.kB;
    this.codeComplexity = configuration.code_complexity;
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
