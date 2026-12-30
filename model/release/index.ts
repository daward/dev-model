import type {AlignmentNeed, ReleaseRule, ResolutionContext} from '../common/types.js';

export {ReleaseReport} from './report.js';
export {auditDelivery} from './audit.js';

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

  constructor({strict, buildingRate, resolutionPriority, confidenceTarget, legacyDecision}: ReleaseConfig) {
    this.strict = strict;
    this.buildingRate = buildingRate;
    this.resolutionPriority = resolutionPriority;
    this.confidenceTarget = confidenceTarget;
    this.legacyDecision = legacyDecision;
  }

  readyForRelease({remainingWork, pendingWork}: {remainingWork: number; pendingWork: number}): boolean {
    return remainingWork <= 1e-9 && pendingWork <= 1e-9;
  }

  releaseValue({need, context}: {need: AlignmentNeed; context: ResolutionContext}): number | undefined {
    if (!this.requiresResolution({need, context})) {
      return undefined;
    }
    return this.legacyDecision
        ? -need.cost()
        : this.consequenceValue({need, context}) - this.resolutionPriority * need.cost();
  }

  consequenceValue({need, context}: {need: AlignmentNeed; context: ResolutionContext}): number {
    const {implementationInvalidated, scopeCorrection} = need.resolve(context);
    return (implementationInvalidated + Math.abs(scopeCorrection))
        / this.buildingRate;
  }

  requiresResolution({need, context}: {need: AlignmentNeed; context: ResolutionContext}): boolean {
    return this.strict ||
        this.consequenceValue({need, context}) > this.resolutionPriority * need.cost();
  }
}
