interface DetectionParameters {
  readonly size: number;
  readonly rate: number;
  readonly dailyDecay: number;
  readonly capacity: number;
  readonly setupCost: number;
}

interface DiscoveryProjection {
  readonly remainingHiddenNeeds: number;
  readonly expectedDiscoveries: number;
}

interface DetectionOpportunity {
  readonly effort: number;
  readonly cost: number;
  readonly expectedDiscoveries: number;
}

/** A projection of detection against a particular extent of work. */
export class DetectionProjection {
  readonly setupCost: number;
  private readonly size: number;
  private readonly rate: number;
  private readonly ratePerEffort: number;
  private readonly dailyDecay: number;
  private readonly capacity: number;
  private readonly decayPerEffort: number;

  constructor(parameters: DetectionParameters) {
    this.size = parameters.size;
    this.rate = parameters.rate;
    this.ratePerEffort = this.rate / this.size;
    this.dailyDecay = parameters.dailyDecay;
    this.capacity = parameters.capacity;
    this.decayPerEffort = this.dailyDecay / this.capacity;
    this.setupCost = parameters.setupCost;
  }

  get possible(): boolean {
    return this.ratePerEffort > 0;
  }

  /** Convert estimated effort to the actual extent of work. */
  effortScaleTo(actual: DetectionProjection): number {
    return actual.size / this.size;
  }

  discoveryProbability(effort: number): number {
    return -Math.expm1(-this.rate * effort / this.size);
  }

  /** Project expected hidden needs and discoveries, excluding setup cost. */
  project(
    expectedHiddenNeeds: number,
    effort: number,
    includeDecay = true,
  ): DiscoveryProjection {
    const decay = includeDecay ? this.decayPerEffort : 0;
    if (this.ratePerEffort === 0) {
      return {
        remainingHiddenNeeds: expectedHiddenNeeds + decay * effort,
        expectedDiscoveries: 0,
      };
    }
    const probabilityOfDiscovery = -Math.expm1(-this.ratePerEffort * effort);
    const remainingHiddenNeeds = expectedHiddenNeeds
        * (1 - probabilityOfDiscovery)
        + decay / this.ratePerEffort * probabilityOfDiscovery;
    return {
      remainingHiddenNeeds,
      expectedDiscoveries: Math.max(
          0, expectedHiddenNeeds + decay * effort - remainingHiddenNeeds),
    };
  }

  hiddenNeedsAfterWaiting(
    expectedHiddenNeeds: number,
    effort: number,
  ): number {
    return expectedHiddenNeeds + this.decayPerEffort * effort;
  }

  /** Remaining expected hidden needs under indefinitely sustained detection. */
  minimumHiddenNeeds(): number {
    return this.possible ? this.decayPerEffort / this.ratePerEffort : Infinity;
  }

  /** Effort to reach a target, including setup and decay during setup. */
  effortToReach(expectedHiddenNeeds: number, target: number): number {
    if (expectedHiddenNeeds <= target + 1e-12) {
      return 0;
    }
    if (this.size <= 0 || !this.possible) {
      return Infinity;
    }
    const floor = this.minimumHiddenNeeds();
    if (floor >= target) {
      return Infinity;
    }
    return this.setupCost
        + Math.log((expectedHiddenNeeds
          + this.dailyDecay * this.setupCost / this.capacity - floor)
          / (target - floor)) / this.ratePerEffort
        + 1e-8;
  }

  /** Share of the remaining target that equalizes marginal effort in a pair. */
  balancedShare(other: DetectionProjection, spare: number): number {
    return spare * other.ratePerEffort
        / (this.ratePerEffort + other.ratePerEffort);
  }

  /** An incremental detection when the exact target cannot yet be met. */
  incrementalEffort(expectedHiddenNeeds: number, target: number): number {
    const total = this.effortToReach(expectedHiddenNeeds, target);
    return Number.isFinite(total) && total > this.setupCost
        ? total - this.setupCost
        : 1 / this.ratePerEffort;
  }

  private durations(): number[] {
    return [0.125, 0.25, 0.5, 1, 2, 4].map(
        factor => factor / this.ratePerEffort);
  }

  /** Compare investments using only the currently expected hidden needs. */
  opportunities(expectedHiddenNeeds: number): DetectionOpportunity[] {
    return this.durations().map(effort => ({
      effort,
      cost: this.setupCost + effort,
      expectedDiscoveries:
          this.project(expectedHiddenNeeds, effort, false).expectedDiscoveries,
    }));
  }

  /** Lowest total cost per unit of discovery probability. */
  efficientEffort(): number {
    if (!this.possible) {
      throw new Error('resource limit');
    }
    let best = Infinity;
    let effort = Infinity;
    for (const active of this.durations()) {
      const cost = (this.setupCost + active)
          / (-Math.expm1(-this.ratePerEffort * active));
      if (cost < best) {
        best = cost;
        effort = active;
      }
    }
    return effort;
  }
}
