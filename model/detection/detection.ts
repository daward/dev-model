import {Channel, isExisting} from '../types.js';
import type {Random} from '../random.js';
import type {Detection, InvestmentAvailability, InvestmentContext} from '../types.js';
import type {DetectionChannel} from './channel.js';
import type {ProjectConfidence} from './confidence.js';

export interface DetectionExecution {
  readonly confidence: ProjectConfidence;
  addDiscoveredQuestion(channel: Channel, random: Random): void;
  recordEffort(channel: Channel, effort: number): void;
  reconcileScope(): void;
  discoverImplementation(probability: number): void;
}

export interface DetectionOpportunity {
  availability(): InvestmentAvailability;
  afterExecution?(): void;
  readonly physicalEffort?: boolean;
}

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
    private readonly detection: DetectionExecution,
    private readonly opportunity: DetectionOpportunity = {availability: () => 'optional'},
  ) {
    this.channel = source.id;
  }

  availability(): InvestmentAvailability {
    return this.opportunity.availability();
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
    const detection = this.detection;
    const {confidence} = detection;
    const overhead = this.source.setupCost;
    project.spend(overhead, () => confidence.elapse(overhead));
    detection.recordEffort(this.channel, overhead);

    const actualScope = confidence.actualScope(this.channel);
    const scale = confidence.tracksActualScope && !isExisting(this.channel)
        ? this.source.effortScale(confidence.scope(this.channel), actualScope) : 1;
    const effort = this.opportunity.physicalEffort ? quote.effort : quote.effort * scale;
    const estimated = this.opportunity.physicalEffort ? quote.effort / scale : quote.effort;
    const expected = project.spend(effort, () =>
      confidence.detectDuringEffort(this.channel, effort));
    detection.recordEffort(this.channel, effort);
    const found = this.source.discoverQuestions(expected, random =>
      detection.addDiscoveredQuestion(this.channel, random));
    if ((this.channel === Channel.ExistingWhat || this.channel === Channel.FutureWhat) &&
        confidence.tracksActualScope && confidence.scopeKnown(1e-10)) {
      detection.reconcileScope();
    }
    project.log('review', {
      channel: this.channel,
      found,
      cost: effort + overhead,
      ...(confidence.tracksActualScope ? {estimated_cost: estimated + overhead} : {}),
    });

    if (this.channel === Channel.FutureWhat) {
      detection.discoverImplementation(
          this.source.discoveryProbability(actualScope, effort));
    }
    this.quote = undefined;
    this.opportunity.afterExecution?.();
  }
}
