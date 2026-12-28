import type {AlignmentNeed, ReleaseRule, ResolutionContext} from '../types.js';
import type {Config} from '../config.js';

/** Determines which known needs must be resolved before release. */
export class ReleasePolicy implements ReleaseRule {
  private readonly strict: boolean;
  private readonly buildingRate: number;
  private readonly resolutionPriority: number;

  constructor(configuration: Config) {
    this.strict = configuration.release_rule === 'strict';
    this.buildingRate = configuration.kB;
    this.resolutionPriority = configuration.thetaR;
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
