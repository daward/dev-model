import {check} from './common.js';
import type {Investment} from './types.js';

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

  best(
    eligible: (investment: Investment) => boolean = () => true,
    minimumValue = -Infinity,
  ): Investment | undefined {
    let selected: Investment | undefined;
    let highest = minimumValue;
    for (const investment of this.investments) {
      if (!eligible(investment)) {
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
