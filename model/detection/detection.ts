import type {Investment} from '../investment/index.js';

/** An opportunity to invest a specific amount of effort in one channel. */
export class Detection implements Investment {
  readonly kind = 'detection';
  readonly channel: number;
  readonly effort: number;
  readonly probabilityOfHiddenNeed: number;
  private readonly investmentCost: number;
  private readonly expectedBenefit: number;

  constructor(opportunity: {
    channel: number;
    effort: number;
    cost: number;
    benefit: number;
    probabilityOfHiddenNeed: number;
  }) {
    this.channel = opportunity.channel;
    this.effort = opportunity.effort;
    this.investmentCost = opportunity.cost;
    this.expectedBenefit = opportunity.benefit;
    this.probabilityOfHiddenNeed = opportunity.probabilityOfHiddenNeed;
  }

  cost(): number {
    return this.investmentCost;
  }

  benefit(): number {
    return this.expectedBenefit;
  }
}
