import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord} from '../common/channels.js';
import type {ChannelValues, DetectionEstimate, DetectionReleaseRule, Project} from '../common/types.js';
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
  readonly expectedHiddenNeeds: number;
  readonly ratePerEffort: number;
  forecastDetection(options: {expectedHiddenNeeds: number; effort: number; includeDecay?: boolean}):
    {remainingHiddenNeeds: number; expectedDiscoveries: number};
  hiddenNeedsAfterWaiting(options: {expectedHiddenNeeds: number; effort: number}): number;
  hiddenNeedsAfterDays(options: {expectedHiddenNeeds: number; days: number}): number;
  effortWithoutDecay(options: {hiddenNeeds: number; target: number}): number;
  decayEnabled(): boolean;
}

interface ReleaseDetection {
  readonly project: Pick<Project, 'resolutionContext' | 'hiddenNeeds' | 'hasOutstandingResolution' | 'pendingReviewCount'>;
  readonly channels: Readonly<ChannelValues<ReleaseDetectionChannel>>;
}

/** Minimum outstanding effort across a pair, ignoring further decay. */
export function combinedDetectionEffort({
  first, second, firstHiddenNeeds, secondHiddenNeeds, target,
}: {
  first: ReleaseDetectionChannel;
  second: ReleaseDetectionChannel;
  firstHiddenNeeds: number;
  secondHiddenNeeds: number;
  target: number;
}): number {
  if (firstHiddenNeeds + secondHiddenNeeds <= target + 1e-12) return 0;
  const candidates = [
    first.effortWithoutDecay({hiddenNeeds: firstHiddenNeeds, target: target - secondHiddenNeeds}),
    second.effortWithoutDecay({hiddenNeeds: secondHiddenNeeds, target: target - firstHiddenNeeds}),
  ];
  const firstRate = first.ratePerEffort;
  const secondRate = second.ratePerEffort;
  if (firstRate > 0 && secondRate > 0) {
    // Equal marginal costs when both channels are used, bounded by their
    // current uncertainty. Also consider paying setup on only one channel.
    const remaining = Math.max(Math.max(0, target - secondHiddenNeeds),
        Math.min(firstHiddenNeeds, target * secondRate / (firstRate + secondRate)));
    candidates.push(first.effortWithoutDecay({hiddenNeeds: firstHiddenNeeds, target: remaining}) +
        second.effortWithoutDecay({hiddenNeeds: secondHiddenNeeds, target: target - remaining}));
  }
  return Math.min(...candidates);
}

/** Release requirements and the remaining effort imposed by them. */
export class ReleasePolicy implements ReleaseRule, DetectionReleaseRule {
  private releaseBaseline?: {
    readonly exposedWork: number;
    readonly understoodScope: number;
    readonly target: number;
    readonly hidden: ChannelValues<number>;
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
    const existing = channels[Channel.ExistingWhat].expectedHiddenNeeds
        + channels[Channel.ExistingHow].expectedHiddenNeeds;
    const future = channels[Channel.FutureWhat].expectedHiddenNeeds
        + channels[Channel.FutureHow].expectedHiddenNeeds;
    return Math.max(existing, future) <= -Math.log(this.configuration.confidenceTarget) + 1e-10;
  }

  /** Target for this channel if its companion's uncertainty stays unchanged. */
  detectionTarget(channel: Channel): number {
    const companion = {
      [Channel.ExistingWhat]: Channel.ExistingHow,
      [Channel.ExistingHow]: Channel.ExistingWhat,
      [Channel.FutureWhat]: Channel.FutureHow,
      [Channel.FutureHow]: Channel.FutureWhat,
    } as const;
    return -Math.log(this.configuration.confidenceTarget) - this.detectionState.channels[companion[channel]].expectedHiddenNeeds;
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
        id => previous.hidden[id] === channels[id].expectedHiddenNeeds)) {
      return previous;
    }
    const hidden = project.hiddenNeeds;
    // Decay eligibility depends on observed scope, not hidden needs.
    const decay = sameScope ? previous.decay : channelRecord(id => channels[id].decayEnabled());
    return this.releaseBaseline = {
      exposedWork, understoodScope, target, hidden, decay,
      effort: this.releaseDetectionEffort({hidden, target}),
    };
  }

  /** Value of the detection obligation removed by each offered investment. */
  releaseSavings(
    {
      channel,
      estimates,
      interval,
    }: {
      channel: Channel;
      estimates: readonly DetectionEstimate[];
      interval?: number;
    },
  ): (DetectionEstimate & {releaseSavings: number})[] {
    const {target, hidden, decay, effort: before} = this.releaseState();
    const {channels} = this.detectionState;
    const after = {...hidden};
    return estimates.map(estimate => {
      const {cost, effort} = estimate;
      const setupCost = cost - effort;
      for (const id of detectionChannels) {
        const detection = channels[id];
        if (interval !== undefined) {
          // Additional participants work during the same interval, not
          // additional elapsed time. Apply decay at the common boundary.
          const needs = id === channel ? detection.forecastDetection(
              {expectedHiddenNeeds: hidden[id], effort, includeDecay: false}).remainingHiddenNeeds : hidden[id];
          after[id] = decay[id] ? detection.hiddenNeedsAfterDays({expectedHiddenNeeds: needs, days: interval}) : needs;
        } else {
          // Setup is serial; active effort still uses the historical pooled
          // rate approximation for longer-run valuation.
          const afterSetup = decay[id] ? detection.hiddenNeedsAfterDays({expectedHiddenNeeds: hidden[id], days: setupCost}) : hidden[id];
          after[id] = id === channel
            ? detection.forecastDetection({expectedHiddenNeeds: afterSetup, effort, includeDecay: decay[id]}).remainingHiddenNeeds
            : decay[id] ? detection.hiddenNeedsAfterWaiting({expectedHiddenNeeds: afterSetup, effort}) : afterSetup;
        }
      }
      const remaining = this.releaseDetectionEffort({hidden: after, target});
      return {...estimate, releaseSavings: Number.isFinite(before) && Number.isFinite(remaining)
        ? before - remaining : 0};
    });
  }

  private releaseDetectionEffort({hidden, target}: {hidden: ChannelValues<number>; target: number}): number {
    const {channels} = this.detectionState;
    return combinedDetectionEffort({
      first: channels[Channel.ExistingWhat],
      second: channels[Channel.ExistingHow],
      firstHiddenNeeds: hidden[Channel.ExistingWhat],
      secondHiddenNeeds: hidden[Channel.ExistingHow],
      target,
    }) + combinedDetectionEffort({
      first: channels[Channel.FutureWhat],
      second: channels[Channel.FutureHow],
      firstHiddenNeeds: hidden[Channel.FutureWhat],
      secondHiddenNeeds: hidden[Channel.FutureHow],
      target,
    });
  }
}
