import {bestBy} from './common.js';
import type {BuildQueue} from './build-queue.js';
import type {AlignmentNeed, Investment} from './types.js';

/** Rank available investments against the current project state each turn. */
export class InvestmentQueue {
  constructor(
    private readonly implementation: BuildQueue,
    private readonly questions: AlignmentNeed[],
    private readonly detections: {
      opportunities: readonly Investment[];
      acquisition?: Investment;
    },
  ) {}

  best(allowDetection: boolean, allowImplementation: boolean): Investment | undefined {
    const investments: Investment[] = [];
    if (allowImplementation) {
      investments.push(...this.implementation.availableInvestments());
    }
    if (allowDetection) {
      investments.push(...this.detections.opportunities);
    }
    investments.push(...this.questions);
    const ranked = investments.map(investment => ({
      investment,
      value: investment.economicValue(),
    })).filter(option => option.value > 0)
      .sort((left, right) => right.value - left.value);
    return ranked[0]?.investment;
  }

  /** Acquiring work is required when no identified implementation remains. */
  acquisition(): Investment | undefined {
    return this.implementation.remaining > 1e-9 &&
        this.implementation.identified <= 1e-9
      ? this.detections.acquisition : undefined;
  }

  scheduled(): Investment | undefined {
    return bestBy(this.detections.opportunities, investment => investment.economicValue());
  }

  nextImplementation(): Investment | undefined {
    return this.implementation.nextInvestment();
  }
}
