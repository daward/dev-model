import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import type {ChannelValues, DetectionEstimate, DetectionReleaseRule, Project, ReleaseDetectionProjection} from '../common/types.js';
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

interface ReleaseDetection {
  readonly project: Pick<Project, 'resolutionContext' | 'hiddenNeeds'>;
  readonly channels: Readonly<ChannelValues<{
    readonly expectedHiddenNeeds: number;
    projection(scope: number): ReleaseDetectionProjection;
    decayEnabled(): boolean;
  }>>;
}

/** Release requirements and the remaining effort imposed by them. */
export class ReleasePolicy implements ReleaseRule, DetectionReleaseRule {
  private releaseBaseline?: {
    readonly exposedWork: number;
    readonly understoodScope: number;
    readonly target: number;
    readonly hidden: ChannelValues<number>;
    readonly projections: ChannelValues<ReleaseDetectionProjection>;
    readonly decay: ChannelValues<boolean>;
    readonly effort: number;
  };

  private readonly detection?: ReleaseDetection;
  private readonly strict: boolean;
  private readonly buildingRate: number;
  private readonly resolutionPriority: number;
  private readonly confidenceTarget: number;
  private readonly legacyDecision: boolean;

  constructor({
    configuration: {strict, buildingRate, resolutionPriority, confidenceTarget, legacyDecision},
    detection,
  }: {
    configuration: ReleaseConfig;
    detection?: ReleaseDetection;
  }) {
    this.detection = detection;
    this.strict = strict;
    this.buildingRate = buildingRate;
    this.resolutionPriority = resolutionPriority;
    this.confidenceTarget = confidenceTarget;
    this.legacyDecision = legacyDecision;
  }

  readyForRelease({remainingWork, pendingWork}: {remainingWork: number; pendingWork: number}): boolean {
    return remainingWork <= 1e-9 && pendingWork <= 1e-9;
  }

  releaseValue({need, context}: {need: AlignmentNeed; context: ResolutionContext}): number | undefined {
    if (!this.requiresResolution({need, context})) {
      return undefined;
    }
    return this.legacyDecision
        ? -need.cost()
        : this.consequenceValue({need, context}) - this.resolutionPriority * need.cost();
  }

  consequenceValue({need, context}: {need: AlignmentNeed; context: ResolutionContext}): number {
    const {implementationInvalidated, scopeCorrection} = need.resolve(context);
    return (implementationInvalidated + Math.abs(scopeCorrection))
        / this.buildingRate;
  }

  requiresResolution({need, context}: {need: AlignmentNeed; context: ResolutionContext}): boolean {
    return this.strict ||
        this.consequenceValue({need, context}) > this.resolutionPriority * need.cost();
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
    return Math.max(existing, future) <= -Math.log(this.confidenceTarget) + 1e-10;
  }

  /** Target for this channel if its companion's uncertainty stays unchanged. */
  detectionTarget(channel: Channel): number {
    const companion = {
      [Channel.ExistingWhat]: Channel.ExistingHow,
      [Channel.ExistingHow]: Channel.ExistingWhat,
      [Channel.FutureWhat]: Channel.FutureHow,
      [Channel.FutureHow]: Channel.FutureWhat,
    } as const;
    return -Math.log(this.confidenceTarget) - this.detectionState.channels[companion[channel]].expectedHiddenNeeds;
  }

  /** Reuse the same observed state while competing investments are valued. */
  private releaseState() {
    const {project, channels} = this.detectionState;
    const {exposedWork, understoodScope} = project.resolutionContext();
    const target = -Math.log(this.confidenceTarget);
    const previous = this.releaseBaseline;
    const sameScope = previous && previous.exposedWork === exposedWork &&
        previous.understoodScope === understoodScope;
    if (sameScope && previous.target === target && detectionChannels.every(
        id => previous.hidden[id] === channels[id].expectedHiddenNeeds)) {
      return previous;
    }
    const hidden = project.hiddenNeeds;
    // Projections and decay eligibility depend on observed scope, not hidden needs.
    const projections = sameScope ? previous.projections : channelRecord(id =>
      channels[id].projection(Math.max(0, isExisting(id) ?
        exposedWork : understoodScope - exposedWork)));
    const decay = sameScope ? previous.decay : channelRecord(id => channels[id].decayEnabled());
    return this.releaseBaseline = {
      exposedWork, understoodScope, target, hidden, projections, decay,
      effort: this.releaseDetectionEffort({hidden, projections, target}),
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
    const {target, projections, hidden, decay, effort: before} = this.releaseState();
    const after = {...hidden};
    return estimates.map(estimate => {
      const {cost, effort} = estimate;
      const setupCost = cost - effort;
      for (const id of detectionChannels) {
        const projection = projections[id];
        if (interval !== undefined) {
          // Additional participants work during the same interval, not
          // additional elapsed time. Apply decay at the common boundary.
          const needs = id === channel ? projection.project(
              {expectedHiddenNeeds: hidden[id], effort, includeDecay: false}).remainingHiddenNeeds : hidden[id];
          after[id] = decay[id] ? projection.hiddenNeedsAfterDays({expectedHiddenNeeds: needs, days: interval}) : needs;
        } else {
          // Setup is serial; active effort still uses the historical pooled
          // rate approximation for longer-run valuation.
          const afterSetup = decay[id] ? projection.hiddenNeedsAfterDays({expectedHiddenNeeds: hidden[id], days: setupCost}) : hidden[id];
          after[id] = id === channel
            ? projection.project({expectedHiddenNeeds: afterSetup, effort, includeDecay: decay[id]}).remainingHiddenNeeds
            : decay[id] ? projection.hiddenNeedsAfterWaiting({expectedHiddenNeeds: afterSetup, effort}) : afterSetup;
        }
      }
      const remaining = this.releaseDetectionEffort({hidden: after, projections, target});
      return {...estimate, releaseSavings: Number.isFinite(before) && Number.isFinite(remaining)
        ? before - remaining : 0};
    });
  }

  private releaseDetectionEffort(
    {
      hidden,
      projections,
      target,
    }: {
      hidden: ChannelValues<number>;
      projections: ChannelValues<ReleaseDetectionProjection>;
      target: number;
    },
  ): number {
    return projections[Channel.ExistingWhat].combinedEffortToReach({
      hiddenNeeds: hidden[Channel.ExistingWhat],
      other: projections[Channel.ExistingHow],
      otherHiddenNeeds: hidden[Channel.ExistingHow],
      target,
    }) +
      projections[Channel.FutureWhat].combinedEffortToReach({
        hiddenNeeds: hidden[Channel.FutureWhat],
        other: projections[Channel.FutureHow],
        otherHiddenNeeds: hidden[Channel.FutureHow],
        target,
      });
  }

}
