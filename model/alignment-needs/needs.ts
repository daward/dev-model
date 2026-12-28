import {check, sum} from '../common.js';
import type {InvestmentQueue} from '../investment-queue.js';
import type {AlignmentNeed, ImplementationNeed} from '../types.js';

/** The discovered alignment needs in the project's investment queue. */
export class AlignmentNeeds {
  constructor(private readonly investments: InvestmentQueue) {}

  get questions(): AlignmentNeed[] {
    return this.investments.values().filter((investment): investment is AlignmentNeed =>
      'kind' in investment && investment.kind === 'question');
  }

  get implementations(): ImplementationNeed[] {
    const needs = this.investments.values().filter((investment): investment is ImplementationNeed =>
      'kind' in investment && investment.kind === 'implementation');
    // Partially built implementation must retain its pending review.
    const active = needs.findIndex(need => need.started);
    if (active > 0) {
      const need = needs[active];
      needs.splice(active, 1);
      needs.unshift(need);
    }
    return needs;
  }

  get identifiedWork(): number {
    return sum(this.implementations.map(need => need.remaining));
  }

  addImplementation(need: ImplementationNeed, available: number) {
    const amount = Math.min(need.remaining, available);
    if (amount <= 1e-9) {
      return undefined;
    }
    const identified = need.limitTo(amount);
    this.investments.add(identified);
    return {size: amount, ...identified.complexity};
  }

  /** Cancel or trim identified work when understood scope shrinks. */
  resizeImplementation(target: number) {
    const needs = this.implementations;
    const active = needs[0];
    let cancelled = 0;
    while (sum(needs.map(need => need.remaining)) > target + 1e-9) {
      const need = needs[needs.length - 1];
      need.reduceRemaining(Math.min(
          need.remaining, sum(needs.map(item => item.remaining)) - target));
      if (need.remaining <= 1e-9) {
        needs.pop();
        this.investments.remove(need);
        cancelled++;
      }
    }
    const cancelledActive = active && !needs.includes(active)
        ? active.complexity : undefined;
    return {cancelled, cancelledActive};
  }

  availableImplementation(): readonly ImplementationNeed[] {
    const needs = this.implementations;
    return needs[0]?.started ? [needs[0]] : needs;
  }

  prepareImplementation(need: ImplementationNeed, limit: number): number {
    check(this.availableImplementation().includes(need) && need.remaining > 1e-9,
      'implementation need is not available');
    return Math.min(limit, need.remaining);
  }

  nextImplementation(): ImplementationNeed | undefined {
    return this.implementations[0];
  }
}
