import type {Channel, Detection} from '../types.js';

/** An opportunity to invest a specific amount of effort in one channel. */
export class DetectionInvestment implements Detection {
  readonly kind = 'detection';
  readonly channel: Channel;
  readonly effort: number;
  private readonly investmentCost: number;
  private readonly expectedBenefit: number;
  private readonly priority: number;

  constructor(opportunity: {
    channel: Channel;
    effort: number;
    cost: number;
    benefit: number;
    priority: number;
  }) {
    this.channel = opportunity.channel;
    this.effort = opportunity.effort;
    this.investmentCost = opportunity.cost;
    this.expectedBenefit = opportunity.benefit;
    this.priority = opportunity.priority;
  }

  economicValue(): number {
    return this.expectedBenefit - this.priority * this.investmentCost;
  }
}
