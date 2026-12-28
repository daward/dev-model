import {bestBy} from '../common.js';
import type {AlignmentNeed, Investment, InvestmentContext, ReleaseRule, ResolutionContext} from '../types.js';
import type {Config} from '../config.js';

/** Determines which known needs must be resolved before release. */
export class ReleasePolicy implements ReleaseRule {
  private readonly strict: boolean;
  private readonly buildingRate: number;
  private readonly resolutionPriority: number;
  private readonly confidenceTarget: number;
  private readonly legacyDecision: boolean;

  constructor(configuration: Config) {
    this.strict = configuration.release_rule === 'strict';
    this.buildingRate = configuration.kB;
    this.resolutionPriority = configuration.thetaR;
    this.confidenceTarget = configuration.CG;
    this.legacyDecision = configuration.decision_policy === 'legacy';
  }

  /** Perform work required for release, or confirm the project can be released. */
  prepareRelease(
    state: {
      questions(): readonly AlignmentNeed[];
      context: ResolutionContext;
      confidence: {meetsConfidence(target: number): boolean};
      detection: {releaseInvestments(target: number): Investment[]};
    },
    project: InvestmentContext,
  ): boolean {
    const {questions, context, confidence, detection} = state;
    const eligible = questions().filter(need => this.requiresResolution(need, context));
    if (eligible.length) {
      const investment = bestBy(eligible, need => this.legacyDecision
          ? -need.cost()
          : this.consequenceValue(need, context) - this.resolutionPriority * need.cost())
          ?? eligible[0];
      investment.execute(project);
      return false;
    }
    if (confidence.meetsConfidence(this.confidenceTarget)) {
      return true;
    }
    const count = questions().length;
    for (const investment of detection.releaseInvestments(this.confidenceTarget)) {
      investment.execute(project);
      if (questions().length !== count) {
        break;
      }
    }
    return false;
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
