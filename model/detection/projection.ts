import type {DetectionEstimate} from '../common/types.js';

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

/** A projection of detection against a particular extent of work. */
export class DetectionProjection {
  private readonly parameters: DetectionParameters;
  private readonly ratePerEffort: number;
  private readonly decayPerEffort: number;

  constructor(parameters: DetectionParameters) {
    const {size, rate, dailyDecay, capacity} = parameters;
    this.parameters = parameters;
    this.ratePerEffort = rate / size;
    this.decayPerEffort = dailyDecay / capacity;
  }

  get setupCost(): number {
    return this.parameters.setupCost;
  }

  get possible(): boolean {
    return this.ratePerEffort > 0;
  }

  /** Convert estimated effort to the actual extent of work. */
  effortScaleTo({parameters: {size}}: DetectionProjection): number {
    return size / this.parameters.size;
  }

  discoveryProbability(effort: number): number {
    const {rate, size} = this.parameters;
    return -Math.expm1(-rate * effort / size);
  }

  /** Project expected hidden needs and discoveries, excluding setup cost. */
  project(
    {
      expectedHiddenNeeds,
      effort,
      includeDecay = true,
    }: {
      expectedHiddenNeeds: number;
      effort: number;
      includeDecay?: boolean;
    },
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
    {expectedHiddenNeeds, effort}: {expectedHiddenNeeds: number; effort: number},
  ): number {
    return expectedHiddenNeeds + this.decayPerEffort * effort;
  }

  hiddenNeedsAfterDays({expectedHiddenNeeds, days}: {expectedHiddenNeeds: number; days: number}): number {
    return expectedHiddenNeeds + this.parameters.dailyDecay * days;
  }

  /** Remaining expected hidden needs under indefinitely sustained detection. */
  private minimumHiddenNeeds(): number {
    return this.possible ? this.decayPerEffort / this.ratePerEffort : Infinity;
  }

  /** Effort to reach a target, including setup and decay during setup. */
  effortToReach({expectedHiddenNeeds, target}: {expectedHiddenNeeds: number; target: number}): number {
    if (expectedHiddenNeeds <= target + 1e-12) {
      return 0;
    }
    if (this.parameters.size <= 0 || !this.possible) {
      return Infinity;
    }
    const floor = this.minimumHiddenNeeds();
    if (floor >= target) {
      return Infinity;
    }
    return this.setupCost
        + Math.log((expectedHiddenNeeds
          + this.parameters.dailyDecay * this.setupCost - floor)
          / (target - floor)) / this.ratePerEffort
        + 1e-8;
  }

  /** Estimate outstanding effort against a combined confidence target.
   * Ignore future decay in the obligation itself; projected investments account
   * for decay during their expenditure. No detection order is selected here.
   */
  combinedEffortToReach(
    {
      hiddenNeeds,
      other,
      otherHiddenNeeds,
      target,
    }: {
      hiddenNeeds: number;
      other: DetectionProjection;
      otherHiddenNeeds: number;
      target: number;
    },
  ): number {
    if (hiddenNeeds + otherHiddenNeeds <= target + 1e-12) {
      return 0;
    }
    const candidates = [
      this.effortWithoutDecay({hiddenNeeds, target: target - otherHiddenNeeds}),
      other.effortWithoutDecay({hiddenNeeds: otherHiddenNeeds, target: target - hiddenNeeds}),
    ];
    if (this.possible && other.possible) {
      // Equal marginal costs when both channels are used, bounded by their
      // current uncertainty. Also consider paying setup on only one channel.
      const remaining = Math.max(Math.max(0, target - otherHiddenNeeds),
          Math.min(hiddenNeeds, target * other.ratePerEffort /
            (this.ratePerEffort + other.ratePerEffort)));
      candidates.push(this.effortWithoutDecay({hiddenNeeds, target: remaining}) +
          other.effortWithoutDecay({hiddenNeeds: otherHiddenNeeds, target: target - remaining}));
    }
    return Math.min(...candidates);
  }

  private effortWithoutDecay({hiddenNeeds, target}: {hiddenNeeds: number; target: number}): number {
    if (hiddenNeeds <= target + 1e-12) {
      return 0;
    }
    return target <= 0 || !this.possible ? Infinity
      : this.setupCost + Math.log(hiddenNeeds / target) / this.ratePerEffort;
  }

  private durations(): number[] {
    return [0.125, 0.25, 0.5, 1, 2, 4].map(
        factor => factor / this.ratePerEffort);
  }

  /** Estimate discoveries from active effort; cost includes any setup. */
  estimate({expectedHiddenNeeds, effort, cost}: {
    expectedHiddenNeeds: number; effort: number; cost: number;
  }): DetectionEstimate {
    return {
      effort,
      cost,
      expectedDiscoveries: this.project({expectedHiddenNeeds, effort, includeDecay: false}).expectedDiscoveries,
    };
  }

  /** Candidate efforts, including the effort to reach the local confidence target. */
  opportunities({expectedHiddenNeeds, target}: {expectedHiddenNeeds: number; target: number}): DetectionEstimate[] {
    const estimates = this.durations().map(effort => this.estimate({
      expectedHiddenNeeds, effort, cost: this.setupCost + effort,
    }));
    const total = this.effortToReach({expectedHiddenNeeds, target});
    if (Number.isFinite(total) && total > this.setupCost) {
      estimates.push(this.estimate({expectedHiddenNeeds, effort: total - this.setupCost, cost: total}));
    }
    return estimates;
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
