import {Channel} from '../channels.js';
import {check} from '../common.js';
import type {
  Config,
  ExaminationPolicyState,
  ExaminationTrigger,
} from '../config.js';
import type {DetectionChannel} from './channel.js';
import type {Detection} from './detection.js';

interface DetectionCandidate {
  readonly effort: number;
  readonly cost: number;
  readonly benefit: number;
  readonly net: number;
}

interface DetectionPeriodEvent {
  readonly action: 'examination_period_start' | 'examination_period_end';
  readonly details: Record<string, number>;
}

/** Governs detection timing independently of channel mechanics. */
export class DetectionPolicy {
  readonly reviewRequired: boolean;
  private readonly reviewLatency: number;
  private readonly costWeights: Readonly<Record<number, number>>;
  private readonly trigger: ExaminationTrigger;
  private readonly interval: number;
  private next: number;
  private active: boolean;
  private detectionPerformed: boolean;
  private periodCount = 0;

  constructor(
    configuration: Config,
    hasSnapshot: boolean,
    restored?: ExaminationPolicyState,
  ) {
    this.reviewRequired = configuration.reviewRequired ?? false;
    this.reviewLatency = configuration.tDB ?? 0;
    this.costWeights = {
      [Channel.ExistingWhat]: configuration.thetaIW ?? configuration.thetaI,
      [Channel.FutureWhat]: configuration.thetaFW ?? configuration.thetaF,
      [Channel.ExistingHow]: configuration.thetaIH ?? configuration.thetaI,
      [Channel.FutureHow]: configuration.thetaFH ?? configuration.thetaF,
    };
    this.trigger = configuration.examination_trigger ?? 'economic';
    const interval = configuration.examination_interval;
    this.validate(interval, hasSnapshot, restored);
    this.interval = interval ?? 0;
    this.next = restored?.next ?? 0;
    this.active = restored?.active ?? false;
    this.detectionPerformed = restored?.reviewed ?? false;
  }

  get valid(): boolean {
    return Object.values(this.costWeights).every(
        weight => Number.isFinite(weight) && weight > 0);
  }

  /** Score detection opportunities according to the current policy. */
  candidates(
    channel: DetectionChannel,
    detection: Detection,
    valuePerDiscovery: number,
    checkpoint: boolean,
  ): DetectionCandidate[] {
    if (!this.allowsDetection(checkpoint) || !detection.possible ||
        (!checkpoint && channel.expectedHiddenNeeds <= 0)) {
      return [];
    }
    const costWeight = checkpoint ? 1 : this.costWeights[channel.id];
    const candidates: DetectionCandidate[] = [];
    for (const option of detection.opportunities(channel.expectedHiddenNeeds)) {
      const benefit = option.expectedDiscoveries * valuePerDiscovery;
      const net = benefit - costWeight * option.cost;
      if (checkpoint || net > 0) {
        candidates.push({
          effort: option.effort, cost: option.cost, benefit, net,
        });
      }
    }
    return candidates;
  }

  get scheduled(): boolean {
    return this.trigger !== 'economic';
  }

  get periods(): number {
    return this.periodCount;
  }

  get inPeriod(): boolean {
    return this.active;
  }

  /** When an implementation-triggered review can be performed. */
  reviewReadyDay(elapsed: number): number {
    return elapsed + this.reviewLatency;
  }

  reviewIsReady(readyDay: number, elapsed: number): boolean {
    return this.reviewRequired && readyDay <= elapsed + 1e-9;
  }

  get validReviewTiming(): boolean {
    return !this.reviewRequired ||
        (Number.isFinite(this.reviewLatency) && this.reviewLatency >= 0);
  }

  get nextTime(): number {
    return this.trigger === 'time' ? this.next * this.interval : Infinity;
  }

  private validate(
    interval: number | undefined,
    hasSnapshot: boolean,
    restored?: ExaminationPolicyState,
  ): void {
    check(
        ['economic', 'progress', 'time'].includes(this.trigger) &&
        (this.scheduled
          ? interval !== undefined && Number.isFinite(interval) &&
            interval >= 0.01 && (this.trigger !== 'progress' || interval <= 100)
          : interval === undefined),
        'invalid examination policy');
    check(
        !this.scheduled || !hasSnapshot || !!restored,
        'scheduled examination snapshot requires policy state');
    check(
        !restored ||
        (this.scheduled && Number.isSafeInteger(restored.next) &&
          restored.next >= 0 && typeof restored.active === 'boolean' &&
          (!restored.active || restored.next > 0)),
        'invalid examination policy state');
  }

  /** Current position in the policy's units: days or percent implemented. */
  position(elapsed: number, exposedWork: number, scope: number): number {
    if (this.trigger === 'time') {
      return elapsed;
    }
    return scope > 1e-9 ? 100 * exposedWork / scope : 100;
  }

  private due(position: number): boolean {
    return this.scheduled &&
        (this.trigger !== 'progress' ||
          this.next * this.interval < 100 - 1e-9) &&
        position + 1e-9 >= this.next * this.interval;
  }

  private consumeDue(position: number): void {
    this.next = Math.max(
        this.next, Math.floor((position + 1e-9) / this.interval) + 1);
  }

  /** Whether to consider detection as part of this decision. */
  allowsDetection(checkpoint: boolean): boolean {
    return !this.scheduled ||
        (checkpoint && this.active && !this.detectionPerformed);
  }

  recordDetection(): void {
    if (this.scheduled) {
      this.detectionPerformed = true;
    }
  }

  update(
    position: number,
    atRelease: boolean,
  ): DetectionPeriodEvent | undefined {
    if (atRelease) {
      const event = this.close(position);
      if (this.due(position)) {
        this.consumeDue(position);
      }
      return event;
    }
    if (!this.active && this.due(position)) {
      const milestone = this.next * this.interval;
      this.consumeDue(position);
      this.active = true;
      this.periodCount++;
      this.detectionPerformed = false;
      return {
        action: 'examination_period_start',
        details: {milestone, position},
      };
    }
    return undefined;
  }

  close(position: number): DetectionPeriodEvent | undefined {
    if (!this.scheduled || !this.active) {
      return undefined;
    }
    this.consumeDue(position);
    this.active = false;
    return {
      action: 'examination_period_end',
      details: {position, next_trigger: this.next * this.interval},
    };
  }

  snapshot(): ExaminationPolicyState | undefined {
    return this.scheduled
        ? {
          next: this.next,
          active: this.active,
          reviewed: this.detectionPerformed,
        }
        : undefined;
  }
}
