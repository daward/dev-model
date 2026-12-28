interface ExaminationParameters {
  readonly size: number;
  readonly rate: number;
  readonly dailyDecay: number;
  readonly capacity: number;
  readonly setupCost: number;
}

interface DiscoveryProjection {
  readonly remaining: number;
  readonly discovered: number;
}

interface DetectionOpportunity {
  readonly effort: number;
  readonly cost: number;
  readonly discoveries: number;
}

/** A detection investment against a particular extent of work. */
export class Examination {
  readonly setupCost: number;
  private readonly size: number;
  private readonly rate: number;
  private readonly ratePerEffort: number;
  private readonly dailyDecay: number;
  private readonly capacity: number;
  private readonly decayPerEffort: number;

  constructor(parameters: ExaminationParameters) {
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
  effortScaleTo(actual: Examination): number {
    return actual.size / this.size;
  }

  fraction(effort: number): number {
    return -Math.expm1(-this.rate * effort / this.size);
  }

  /** Predict the effect of active detection, excluding its setup cost. */
  project(
    hidden: number,
    effort: number,
    includeDecay = true,
  ): DiscoveryProjection {
    const decay = includeDecay ? this.decayPerEffort : 0;
    if (this.ratePerEffort === 0) {
      return {remaining: hidden + decay * effort, discovered: 0};
    }
    const fraction = -Math.expm1(-this.ratePerEffort * effort);
    const remaining = hidden * (1 - fraction)
        + decay / this.ratePerEffort * fraction;
    return {
      remaining,
      discovered: Math.max(0, hidden + decay * effort - remaining),
    };
  }

  afterWaiting(hidden: number, effort: number): number {
    return hidden + this.decayPerEffort * effort;
  }

  /** Remaining hidden needs under indefinitely sustained detection. */
  minimumRemaining(): number {
    return this.possible ? this.decayPerEffort / this.ratePerEffort : Infinity;
  }

  /** Effort to reach a target, including setup and decay during setup. */
  effortToReach(hidden: number, target: number): number {
    if (hidden <= target + 1e-12) {
      return 0;
    }
    if (this.size <= 0 || !this.possible) {
      return Infinity;
    }
    const floor = this.minimumRemaining();
    if (floor >= target) {
      return Infinity;
    }
    return this.setupCost
        + Math.log((hidden + this.dailyDecay * this.setupCost / this.capacity
          - floor) / (target - floor)) / this.ratePerEffort
        + 1e-8;
  }

  /** Share of the remaining target that equalizes marginal effort in a pair. */
  balancedShare(other: Examination, spare: number): number {
    return spare * other.ratePerEffort
        / (this.ratePerEffort + other.ratePerEffort);
  }

  /** An incremental examination when the exact target cannot yet be met. */
  incrementalEffort(hidden: number, target: number): number {
    const total = this.effortToReach(hidden, target);
    return Number.isFinite(total) && total > this.setupCost
        ? total - this.setupCost
        : 1 / this.ratePerEffort;
  }

  private durations(): number[] {
    return [0.125, 0.25, 0.5, 1, 2, 4].map(
        factor => factor / this.ratePerEffort);
  }

  /** Compare investments without valuing risk created by the action. */
  opportunities(hidden: number): DetectionOpportunity[] {
    return this.durations().map(effort => ({
      effort,
      cost: this.setupCost + effort,
      discoveries: this.project(hidden, effort, false).discovered,
    }));
  }

  /** Lowest effort per expected fraction discovered. */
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
