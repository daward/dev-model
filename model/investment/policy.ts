import type {AlignmentNeed} from '../alignment-needs/index.js';
import {best} from '../common.js';
import {Channel} from '../channels.js';
import type {Config, Policy} from '../config.js';
import type {Detection} from '../detection/index.js';

export type InvestmentOption = AlignmentNeed | Detection;

/** Compares investments using the configured economic priorities. */
export class InvestmentPolicy {
  private readonly detectionPriority: Readonly<Record<number, number>>;
  private readonly resolutionPriority: number;
  private readonly policy: Policy;

  constructor(configuration: Config) {
    this.detectionPriority = {
      [Channel.ExistingWhat]: configuration.thetaIW ?? configuration.thetaI,
      [Channel.FutureWhat]: configuration.thetaFW ?? configuration.thetaF,
      [Channel.ExistingHow]: configuration.thetaIH ?? configuration.thetaI,
      [Channel.FutureHow]: configuration.thetaFH ?? configuration.thetaF,
    };
    this.resolutionPriority = configuration.thetaR;
    this.policy = configuration.decision_policy;
  }

  get valid(): boolean {
    return Object.values(this.detectionPriority).every(
        weight => Number.isFinite(weight) && weight > 0);
  }

  private priority(investment: InvestmentOption): number {
    switch (investment.kind) {
      case 'detection': return this.detectionPriority[investment.channel];
      case 'question': return this.resolutionPriority;
      case 'implementation': return 1;
    }
  }

  choose<T extends InvestmentOption>(
    investments: readonly T[],
    understoodScope: number,
    checkpoint = false,
  ): T | undefined {
    const ranked = investments.flatMap(investment => {
      const cost = investment.cost();
      const benefit = investment.benefit();
      const net = benefit - (checkpoint ? 1 : this.priority(investment)) * cost;
      if (!checkpoint && !(net > 0) && investment.kind !== 'implementation') {
        return [];
      }
      return [{investment, rank: this.rank(
        investment, {cost, benefit, net}, understoodScope, checkpoint)}];
    });
    return best(ranked, candidate => candidate.rank)?.investment;
  }

  private rank(
    investment: InvestmentOption,
    value: {cost: number; benefit: number; net: number},
    understoodScope: number,
    checkpoint: boolean,
  ): number[] {
    const {cost, benefit, net} = value;
    if (checkpoint) {
      return [net];
    }
    // Implementation is the neutral alternative to a positive saving.
    if (investment.kind === 'implementation') {
      return [0];
    }
    switch (this.policy) {
      case 'efficiency': return [1, net / cost];
      case 'exposure': return [
        1, investment.kind === 'detection'
            ? understoodScope * investment.probabilityOfHiddenNeed : 0, net,
      ];
      case 'resolution_first': return [
        1, Number(investment.kind === 'question'), net / cost,
      ];
      case 'consequence_first': return [
        1, Number(investment.kind === 'question'), benefit, net / cost,
      ];
      default: return [1, net];
    }
  }
}
