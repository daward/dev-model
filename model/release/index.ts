import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord} from '../common/channels.js';
import type {ChannelValues, DetectionReleaseRule, Project} from '../common/types.js';
import type {AlignmentNeed, ReleaseRule, ResolutionContext} from '../common/types.js';

export {ReleaseReport} from './report.js';
export {auditDelivery} from './audit.js';

export interface ReleaseConfig {
  readonly strict: boolean;
  readonly confidenceTarget: number;
  readonly legacyDecision: boolean;
  readonly buildingRate: number;
  readonly resolutionPriority: number;
}

interface ReleaseDetectionChannel {
  readonly confidenceDeficit: number;
  readonly ratePerEffort: number;
  forecastDetection(options: {confidenceDeficit: number; duration: number; people: number; includeDecay?: boolean}):
    {remainingConfidenceDeficit: number; expectedDiscoveries: number};
  confidenceDeficitAfterDays(options: {confidenceDeficit: number; days: number}): number;
  effortWithoutDecay(options: {confidenceDeficit: number; target: number}): number;
  decayEnabled(): boolean;
}

interface ReleaseDetection {
  readonly project: Pick<Project, 'resolutionContext' | 'confidenceDeficits' | 'hasOutstandingResolution' | 'pendingReviewCount'>;
  readonly channels: Readonly<ChannelValues<ReleaseDetectionChannel>>;
}

/** Minimum outstanding effort across a pair, ignoring further decay. */
export function combinedDetectionEffort({
  first, second, firstDeficit, secondDeficit, target,
}: {
  first: ReleaseDetectionChannel;
  second: ReleaseDetectionChannel;
  firstDeficit: number;
  secondDeficit: number;
  target: number;
}): number {
  if (firstDeficit + secondDeficit <= target + 1e-12) return 0;
  const candidates = [
    first.effortWithoutDecay({confidenceDeficit: firstDeficit, target: target - secondDeficit}),
    second.effortWithoutDecay({confidenceDeficit: secondDeficit, target: target - firstDeficit}),
  ];
  const firstRate = first.ratePerEffort;
  const secondRate = second.ratePerEffort;
  if (firstRate > 0 && secondRate > 0) {
    // Equal marginal costs when both channels are used, bounded by their
    // current confidence deficits.
    const remaining = Math.max(Math.max(0, target - secondDeficit),
        Math.min(firstDeficit, target * secondRate / (firstRate + secondRate)));
    candidates.push(first.effortWithoutDecay({confidenceDeficit: firstDeficit, target: remaining}) +
        second.effortWithoutDecay({confidenceDeficit: secondDeficit, target: target - remaining}));
  }
  return Math.min(...candidates);
}

/** Release requirements and the remaining effort imposed by them. */
export class ReleasePolicy implements ReleaseRule, DetectionReleaseRule {
  private releaseBaseline?: {
    readonly exposedWork: number;
    readonly understoodScope: number;
    readonly target: number;
    readonly deficits: ChannelValues<number>;
    readonly decay: ChannelValues<boolean>;
    readonly effort: number;
  };

  private readonly detection?: ReleaseDetection;
  private readonly configuration: ReleaseConfig;

  constructor({
    configuration,
    detection,
  }: {
    configuration: ReleaseConfig;
    detection?: ReleaseDetection;
  }) {
    this.configuration = configuration;
    this.detection = detection;
  }

  readyForRelease({remainingWork, pendingWork}: {remainingWork: number; pendingWork: number}): boolean {
    return remainingWork <= 1e-9 && pendingWork <= 1e-9;
  }

  /** Detection in progress is not itself a release obligation. */
  hasOutstandingWork(): boolean {
    const {project} = this.detectionState;
    return project.hasOutstandingResolution || project.pendingReviewCount > 0;
  }

  releaseValue({need, context}: {need: AlignmentNeed; context: ResolutionContext}): number | undefined {
    if (!this.requiresResolution({need, context})) {
      return undefined;
    }
    const {legacyDecision, resolutionPriority} = this.configuration;
    return legacyDecision
        ? -need.cost()
        : this.consequenceValue({need, context}) - resolutionPriority * need.cost();
  }

  consequenceValue({need, context}: {need: AlignmentNeed; context: ResolutionContext}): number {
    const expected = need.expectedConsequences?.(context);
    if (expected) return (expected.implementationInvalidated + expected.absoluteScopeCorrection) /
        this.configuration.buildingRate;
    const {implementationInvalidated, scopeCorrection} = need.resolve(context);
    return (implementationInvalidated + Math.abs(scopeCorrection))
        / this.configuration.buildingRate;
  }

  requiresResolution({need, context}: {need: AlignmentNeed; context: ResolutionContext}): boolean {
    const {strict, resolutionPriority} = this.configuration;
    return strict || this.consequenceValue({need, context}) > resolutionPriority * need.cost();
  }

  private get detectionState(): ReleaseDetection {
    if (!this.detection) throw Error('release detection requires project state');
    return this.detection;
  }

  meetsConfidence(): boolean {
    const {channels} = this.detectionState;
    const existing = channels[Channel.ExistingWhat].confidenceDeficit
        + channels[Channel.ExistingHow].confidenceDeficit;
    const future = channels[Channel.FutureWhat].confidenceDeficit
        + channels[Channel.FutureHow].confidenceDeficit;
    return Math.max(existing, future) <= -Math.log(this.configuration.confidenceTarget) + 1e-10;
  }

  /** Reuse the same observed state while competing investments are valued. */
  private releaseState() {
    const {project, channels} = this.detectionState;
    const {exposedWork, understoodScope} = project.resolutionContext();
    const target = -Math.log(this.configuration.confidenceTarget);
    const previous = this.releaseBaseline;
    const sameScope = previous && previous.exposedWork === exposedWork &&
        previous.understoodScope === understoodScope;
    if (sameScope && previous.target === target && detectionChannels.every(
        id => previous.deficits[id] === channels[id].confidenceDeficit)) {
      return previous;
    }
    const deficits = project.confidenceDeficits;
    // Decay eligibility depends on observed scope, not confidence deficits.
    const decay = sameScope ? previous.decay : channelRecord(id => channels[id].decayEnabled());
    return this.releaseBaseline = {
      exposedWork, understoodScope, target, deficits, decay,
      effort: this.releaseDetectionEffort({deficits, target}),
    };
  }

  /** Savings from a session with fixed duration and a proposed number of people. */
  releaseSavings({channel, duration, people, horizon = 0}: {
    channel: Channel; duration: number; people: number; horizon?: number;
  }): number {
    const {target, deficits, decay, effort: before} = this.releaseState();
    const {channels} = this.detectionState;
    const after = channelRecord(id => {
      const detection = channels[id];
      if (id === channel) {
        return detection.forecastDetection({
          confidenceDeficit: deficits[id], duration, people, includeDecay: decay[id],
        }).remainingConfidenceDeficit;
      }
      return decay[id] ? detection.confidenceDeficitAfterDays({confidenceDeficit: deficits[id], days: duration}) : deficits[id];
    });
    const atHorizon = horizon > 0 ? channelRecord(id => decay[id]
        ? channels[id].confidenceDeficitAfterDays({confidenceDeficit: after[id], days: horizon})
        : after[id]) : after;
    const remaining = this.releaseDetectionEffort({deficits: atHorizon, target});
    return Number.isFinite(before) && Number.isFinite(remaining) ? before - remaining : 0;
  }

  private releaseDetectionEffort({deficits, target}: {deficits: ChannelValues<number>; target: number}): number {
    const {channels} = this.detectionState;
    return combinedDetectionEffort({
      first: channels[Channel.ExistingWhat],
      second: channels[Channel.ExistingHow],
      firstDeficit: deficits[Channel.ExistingWhat],
      secondDeficit: deficits[Channel.ExistingHow],
      target,
    }) + combinedDetectionEffort({
      first: channels[Channel.FutureWhat],
      second: channels[Channel.FutureHow],
      firstDeficit: deficits[Channel.FutureWhat],
      secondDeficit: deficits[Channel.FutureHow],
      target,
    });
  }
}
