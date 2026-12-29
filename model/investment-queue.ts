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

  updateEconomicValue(day: number): void {
    for (const investment of this.investments) {
      investment.updateEconomicValue(day);
    }
  }

  /** Freeze today's selections before any of their outcomes become visible. */
  allocate(capacity: number, release: boolean, allowOrdinary: boolean):
      {investment: Investment; effort: number}[] {
    const candidates = this.investments.flatMap(investment => {
      const availability = investment.availability();
      if (availability === 'unavailable') {
        return [];
      }
      const releaseValue = release ? investment.releaseValue?.() : undefined;
      if (availability === 'immediate') {
        return [{investment, rank: 0, value: investment.economicValue()}];
      }
      if (releaseValue !== undefined) {
        return [{investment, rank: 1, value: releaseValue}];
      }
      if (release && !allowOrdinary) {
        return [];
      }
      const value = investment.economicValue();
      if (value === -Infinity || (availability === 'optional' && value <= 0)) {
        return [];
      }
      return [{investment, rank: availability === 'optional' ? 2 :
          availability === 'required' ? 3 : 4, value}];
    }).sort((a, b) => a.rank - b.rank || b.value - a.value);
    const allocations: {investment: Investment; effort: number}[] = [];
    for (const {investment} of candidates) {
      const limit = investment.dailyCapacity();
      check(Number.isFinite(limit) && limit >= 0, 'invalid daily investment capacity');
      if (capacity <= 1e-9 && limit > 1e-9) {
        continue;
      }
      const effort = Math.min(capacity, limit);
      allocations.push({investment, effort});
      capacity -= effort;
    }
    return allocations;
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
