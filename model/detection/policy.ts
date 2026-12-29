import {check} from '../common/utils.js';
import type {DetectionOpportunity} from './detection.js';
import type {DetectionPolicyState, TimingSummary} from '../common/types.js';
import type {DetectionPolicyConfig, DetectionTrigger} from './types.js';
interface DetectionPeriodEvent {
  readonly action: 'examination_period_start' | 'examination_period_end';
  readonly details: Record<string, number>;
}

/** Governs detection timing independently of channel mechanics. */
export class DetectionPolicy {
  private readonly trigger: DetectionTrigger;
  private readonly interval: number;
  private next: number;
  private active: boolean;
  private detectionPerformed: boolean;
  private periodCount = 0;

  constructor(
    configuration: DetectionPolicyConfig,
    hasSnapshot: boolean,
    restored?: DetectionPolicyState,
  ) {
    this.trigger = configuration.trigger;
    const interval = configuration.interval;
    this.validate(interval, hasSnapshot, restored);
    this.interval = interval ?? 0;
    this.next = restored?.next ?? 0;
    this.active = restored?.active ?? false;
    this.detectionPerformed = restored?.reviewed ?? false;
  }

  get scheduled(): boolean {
    return this.trigger !== 'economic';
  }

  get periods(): number {
    return this.periodCount;
  }

  summarizeTiming(): TimingSummary | undefined {
    return this.scheduled ? {examinationPeriods: this.periodCount} : undefined;
  }

  get inPeriod(): boolean {
    return this.active;
  }

  get nextTime(): number {
    return this.trigger === 'time' ? this.next * this.interval : Infinity;
  }

  private validate(
    interval: number | undefined,
    hasSnapshot: boolean,
    restored?: DetectionPolicyState,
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

  opportunity(
    requiresDiscovery: () => boolean,
    requiresReleaseDetection: () => boolean,
  ): DetectionOpportunity & {checkpoint: boolean} {
    return {
      checkpoint: this.scheduled,
      availability: () => {
        if (requiresReleaseDetection()) {
          return 'required';
        }
        if (!this.scheduled) {
          return 'optional';
        }
        return this.allowsDetection(true) && !requiresDiscovery()
            ? 'required' : 'unavailable';
      },
      afterExecution: () => this.recordDetection(),
    };
  }

  implementationDiscoveryOpportunity(
    requiresDiscovery: () => boolean,
  ): DetectionOpportunity {
    return {
      availability: () => requiresDiscovery() ? 'required' : 'unavailable',
      afterExecution: () => {
        if (this.inPeriod) {
          this.recordDetection();
        }
      },
    };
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

  snapshot(): DetectionPolicyState | undefined {
    return this.scheduled
        ? {
          next: this.next,
          active: this.active,
          reviewed: this.detectionPerformed,
        }
        : undefined;
  }
}
