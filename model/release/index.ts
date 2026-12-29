import type {AlignmentNeed, Investment, InvestmentContext, ReleaseRule, ResolutionContext} from '../common/types.js';

export {ReleaseReport} from './report.js';

export interface ReleaseConfig {
  readonly strict: boolean;
  readonly confidenceTarget: number;
  readonly legacyDecision: boolean;
  readonly buildingRate: number;
  readonly resolutionPriority: number;
}

/** Determines which known needs must be resolved before release. */
export class ReleasePolicy implements ReleaseRule {
  private readonly strict: boolean;
  private readonly buildingRate: number;
  private readonly resolutionPriority: number;
  private readonly confidenceTarget: number;
  private readonly legacyDecision: boolean;

  constructor(configuration: ReleaseConfig) {
    this.strict = configuration.strict;
    this.buildingRate = configuration.buildingRate;
    this.resolutionPriority = configuration.resolutionPriority;
    this.confidenceTarget = configuration.confidenceTarget;
    this.legacyDecision = configuration.legacyDecision;
  }

  readyForRelease(remainingWork: number, pendingWork: number): boolean {
    return remainingWork <= 1e-9 && pendingWork <= 1e-9;
  }

  /** Perform work required for release, or confirm the project can be released. */
  prepareRelease(
    state: {
      nextRequiredInvestment(): Investment | undefined;
      openQuestions(): number;
      confidence: {meetsConfidence(target: number): boolean};
      detection: {releaseInvestments(target: number): Investment[]};
    },
    project: InvestmentContext,
  ): boolean {
    const {nextRequiredInvestment, openQuestions, confidence, detection} = state;
    const investment = nextRequiredInvestment();
    if (investment) {
      investment.execute(project);
      return false;
    }
    if (confidence.meetsConfidence(this.confidenceTarget)) {
      return true;
    }
    const count = openQuestions();
    for (const investment of detection.releaseInvestments(this.confidenceTarget)) {
      investment.execute(project);
      if (openQuestions() !== count) {
        break;
      }
    }
    return false;
  }

  releaseValue(need: AlignmentNeed, context: ResolutionContext): number | undefined {
    if (!this.requiresResolution(need, context)) {
      return undefined;
    }
    return this.legacyDecision
        ? -need.cost()
        : this.consequenceValue(need, context) - this.resolutionPriority * need.cost();
  }

  consequenceValue(need: AlignmentNeed, context: ResolutionContext): number {
    const {implementationInvalidated, scopeCorrection} = need.resolve(context);
    return (implementationInvalidated + Math.abs(scopeCorrection))
        / this.buildingRate;
  }

  requiresResolution(need: AlignmentNeed, context: ResolutionContext): boolean {
    return this.strict ||
        this.consequenceValue(need, context) > this.resolutionPriority * need.cost();
  }
}
