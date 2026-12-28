import {Channel, isExisting} from '../types.js';
import type {Detection, InvestmentContext} from '../types.js';
import type {DetectionChannel} from './channel.js';

export interface DetectionQuote {
  readonly effort: number;
  readonly value: number;
}

/** A persistent opportunity to invest in one detection channel. */
export class DetectionInvestment implements Detection {
  readonly kind = 'detection';
  readonly channel: Channel;
  private quote?: DetectionQuote;

  constructor(
    private readonly source: DetectionChannel,
    private readonly value: () => DetectionQuote | undefined,
    private readonly physicalEffort = false,
  ) {
    this.channel = source.id;
  }

  economicValue(): number {
    this.quote = this.value();
    return this.quote?.value ?? -Infinity;
  }

  execute(project: InvestmentContext): void {
    const quote = this.quote ?? this.value();
    if (!quote) {
      throw new Error('detection is unavailable');
    }
    const detection = project.detection;
    const overhead = this.source.setupCost;
    project.spend(overhead, () => project.channels.elapse(overhead));
    detection.recordEffort(this.channel, overhead);

    const actualScope = project.channels.actualScope(this.channel);
    const scale = project.tracksActualScope && !isExisting(this.channel)
        ? this.source.effortScale(project.channels.scope(this.channel), actualScope) : 1;
    const effort = this.physicalEffort ? quote.effort : quote.effort * scale;
    const estimated = this.physicalEffort ? quote.effort / scale : quote.effort;
    const expected = project.spend(effort, () =>
      project.channels.detect(this.channel, effort));
    detection.recordEffort(this.channel, effort);
    const found = project.channels.discoverQuestions(this.channel, expected, detection);
    if (this.channel === Channel.ExistingWhat || this.channel === Channel.FutureWhat) {
      detection.reconcileScope();
    }
    project.log('review', {
      channel: this.channel,
      found,
      cost: effort + overhead,
      ...(project.tracksActualScope ? {estimated_cost: estimated + overhead} : {}),
    });

    if (this.channel === Channel.FutureWhat) {
      detection.discoverImplementation(
          this.source.discoveryProbability(actualScope, effort));
    }
    this.quote = undefined;
  }
}
