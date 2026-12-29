import {Channel} from '../common/types.js';
import {isExisting} from '../common/channels.js';
import type {Detection, Project, InvestmentAvailability, InvestmentContext, InvestmentExecutionEvent, InvestmentListener, NeedFactory} from '../common/types.js';
import type {DetectionChannel} from './channel.js';
import type {ProjectConfidence} from './confidence.js';

export interface DetectionExecutedEvent extends InvestmentExecutionEvent {
  readonly kind: 'detection';
  readonly channel: Channel;
  readonly found: number;
}

export interface DetectionExecution {
  readonly confidence: ProjectConfidence;
  readonly questionFactory: Pick<NeedFactory, 'discoverQuestion'>;
  readonly state: Project;
  readonly implementationFactory: Pick<NeedFactory, 'discoverImplementation'>;
  readonly listeners: readonly InvestmentListener<DetectionExecutedEvent>[];
  reconcileScope(): void;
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
  private readonly listeners: readonly InvestmentListener<DetectionExecutedEvent>[];

  constructor(
    private readonly source: DetectionChannel,
    private readonly value: () => DetectionQuote | undefined,
    private readonly detection: DetectionExecution,
    private readonly opportunity: DetectionOpportunity = {availability: () => 'optional'},
  ) {
    this.channel = source.id;
    this.listeners = detection.listeners.slice();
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
    this.notifySpent(overhead);

    const actualScope = confidence.actualScope(this.channel);
    const scale = confidence.tracksActualScope && !isExisting(this.channel)
        ? this.source.effortScale(confidence.scope(this.channel), actualScope) : 1;
    const effort = this.opportunity.physicalEffort ? quote.effort : quote.effort * scale;
    const estimated = this.opportunity.physicalEffort ? quote.effort / scale : quote.effort;
    const expected = project.spend(effort, () =>
      confidence.detectDuringEffort(this.channel, effort));
    this.notifySpent(effort);
    const found = this.source.discoverQuestions(expected, random => {
      project.add(detection.questionFactory.discoverQuestion(
          this.channel, random, detection.state.discoveryContext()));
    });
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
      const needs = this.source.discoverImplementation(
          detection.state.unidentifiedWork, this.source.discoveryProbability(actualScope, effort),
          detection.implementationFactory);
      for (const need of needs) {
        const identified = detection.state.limitImplementation(need);
        if (!identified) {
          break;
        }
        project.add(identified);
        project.log('implementation_need_identified', {
          size: identified.remaining, ...identified.complexity, channel: need.channel,
        });
      }
    }
    this.quote = undefined;
    this.opportunity.afterExecution?.();
    const event: DetectionExecutedEvent = {
      investment: this, kind: this.kind, completed: false,
      channel: this.channel, effort: effort + overhead, found,
    };
    for (const listener of this.listeners) {
      listener.onExecuted?.(event, project);
    }
  }

  private notifySpent(effort: number): void {
    for (const listener of this.listeners) {
      listener.onSpent?.({investment: this, kind: this.kind, channel: this.channel, effort});
    }
  }
}
