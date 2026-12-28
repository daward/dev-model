import {check} from './common.js';
import type {Investment, InvestmentAvailability} from './types.js';

/** Rank investments without knowing what they do. */
export class InvestmentQueue {
  private readonly investments: Investment[] = [];

  add(investment: Investment): void {
    this.investments.push(investment);
  }

  remove(investment: Investment): void {
    const index = this.investments.indexOf(investment);
    check(index >= 0, 'investment is not queued');
    this.investments.splice(index, 1);
  }

  values(): readonly Investment[] {
    return this.investments.slice();
  }

  /** Prefer profitable optional work, then required work, then fallback work. */
  best(allowOptional = true): Investment | undefined {
    return (allowOptional ? this.bestAvailable('optional', 0) : undefined) ??
        this.bestAvailable('required') ??
        this.bestAvailable('fallback');
  }

  private bestAvailable(
    availability: InvestmentAvailability,
    minimumValue = -Infinity,
  ): Investment | undefined {
    let selected: Investment | undefined;
    let highest = minimumValue;
    for (const investment of this.investments) {
      if (investment.availability() !== availability) {
        continue;
      }
      const value = investment.economicValue();
      if (value > highest) {
        selected = investment;
        highest = value;
      }
    }
    return selected;
  }
}
