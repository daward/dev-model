import {check} from './common/utils.js';
import type {Investment, InvestmentAvailability} from './common/types.js';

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

  prepare(): void {
    for (const investment of this.investments) {
      investment.prepare?.();
    }
  }

  immediate(): Investment | undefined {
    return this.bestAvailable('immediate');
  }

  nextAvailability(): {day: number; waitEvent: string} | undefined {
    let next: {day: number; waitEvent: string} | undefined;
    for (const investment of this.investments) {
      const available = investment.nextAvailability?.();
      if (available && (!next || available.day < next.day)) {
        next = available;
      }
    }
    return next;
  }

  /** Honor immediate mandates, then profitable, required and fallback work. */
  best(allowOptional = true): Investment | undefined {
    return this.immediate() ??
        (allowOptional ? this.bestAvailable('optional', 0) : undefined) ??
        this.bestAvailable('required') ??
        this.bestAvailable('fallback');
  }

  /** Select required release work using the investments’ own release values. */
  bestForRelease(): Investment | undefined {
    let firstEligible: Investment | undefined;
    let selected: Investment | undefined;
    let highest = -Infinity;
    for (const investment of this.investments) {
      const value = investment.releaseValue?.();
      if (value === undefined) {
        continue;
      }
      firstEligible ??= investment;
      if (value > highest) {
        selected = investment;
        highest = value;
      }
    }
    return selected ?? firstEligible;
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
