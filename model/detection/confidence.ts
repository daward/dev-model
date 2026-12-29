import type {ConfidenceConfig, DetectionConfig} from './types.js';
import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import type {ChannelValues, DetectionChannel as ChannelContract, ResolutionContext, Snapshot} from '../common/types.js';
import {createDetectionChannels} from './channel.js';
import type {DetectionChannel} from './channel.js';
import type {DetectionEstimate, DetectionProjection} from './projection.js';

interface ProjectExposure {
  readonly initialScope: number;
  readonly initialAccepted: number;
  readonly snapshot?: Snapshot;
  context(): ResolutionContext;
  actualRemaining(): number;
}

/** Shared confidence mechanics: elapsed time and transfer between channels. */
export class ProjectConfidence {
  private readonly channels: ChannelValues<DetectionChannel>;
  readonly tracksActualScope: boolean;

  constructor(
    private readonly configuration: {
      readonly project: {
        readonly actualScope: number;
        readonly fixedScope: boolean;
      };
      readonly confidence: ConfidenceConfig;
      readonly detection: DetectionConfig;
    },
    private readonly project: ProjectExposure,
    seed: number,
  ) {
    this.tracksActualScope = configuration.project.fixedScope;
    this.channels = createDetectionChannels(configuration.detection, channel => ({
      scope: this.initialExposure(channel),
      expectedHiddenNeeds: project.snapshot?.hiddenNeeds[channel],
    }), seed);
  }

  channel(id: Channel): DetectionChannel {
    return this.channels[id];
  }

  private initialExposure(channel: Channel): number {
    if (!this.tracksActualScope) {
      return this.project.initialScope;
    }
    return isExisting(channel) ? this.project.initialAccepted
        : Math.max(0, this.configuration.project.actualScope - this.project.initialAccepted);
  }

  get questionChannels(): Readonly<ChannelValues<ChannelContract>> {
    return this.channels;
  }

  get hiddenNeeds(): ChannelValues<number> {
    return channelRecord(channel => this.channels[channel].expectedHiddenNeeds);
  }

  /** Preserve the historical index order of serialized snapshots. */
  snapshotHiddenNeeds(): number[] {
    const hidden = this.hiddenNeeds;
    return [
      hidden[Channel.ExistingWhat],
      hidden[Channel.FutureWhat],
      hidden[Channel.CodeReview],
      hidden[Channel.ExistingHow],
      hidden[Channel.FutureHow],
    ];
  }

  get futureWhatHiddenNeeds(): number {
    return this.channels[Channel.FutureWhat].expectedHiddenNeeds;
  }

  scopeKnown(tolerance: number): boolean {
    return this.channels[Channel.ExistingWhat].expectedHiddenNeeds
        + this.futureWhatHiddenNeeds <= tolerance;
  }

  get existingConfidence(): number {
    return this.channels[Channel.ExistingWhat].confidenceWith(
        this.channels[Channel.ExistingHow]);
  }

  get futureConfidence(): number {
    return this.channels[Channel.FutureWhat].confidenceWith(
        this.channels[Channel.FutureHow]);
  }

  get confidenceState() {
    return {
      existingConfidence: this.existingConfidence,
      futureConfidence: this.futureConfidence,
      existingWhatConfidence: this.channels[Channel.ExistingWhat].confidence,
      existingHowConfidence: this.channels[Channel.ExistingHow].confidence,
      futureWhatConfidence: this.channels[Channel.FutureWhat].confidence,
      futureHowConfidence: this.channels[Channel.FutureHow].confidence,
    };
  }

  meetsConfidence(target: number): boolean {
    const existing = this.channels[Channel.ExistingWhat].expectedHiddenNeeds
        + this.channels[Channel.ExistingHow].expectedHiddenNeeds;
    const future = this.futureWhatHiddenNeeds
        + this.channels[Channel.FutureHow].expectedHiddenNeeds;
    return Math.max(existing, future) <= -Math.log(target) + 1e-10;
  }

  /** Target for this channel if its companion's uncertainty stays unchanged. */
  detectionTarget(channel: Channel, confidenceTarget: number): number {
    if (channel === Channel.CodeReview) {
      throw Error('code review has no detection confidence target');
    }
    const companion = {
      [Channel.ExistingWhat]: Channel.ExistingHow,
      [Channel.ExistingHow]: Channel.ExistingWhat,
      [Channel.FutureWhat]: Channel.FutureHow,
      [Channel.FutureHow]: Channel.FutureWhat,
    } as const;
    return -Math.log(confidenceTarget) - this.channels[companion[channel]].expectedHiddenNeeds;
  }

  /** Value of the detection obligation removed by each offered investment. */
  releaseSavings(
    channel: Channel,
    confidenceTarget: number,
    estimates: readonly DetectionEstimate[],
  ): (DetectionEstimate & {releaseSavings: number})[] {
    const target = -Math.log(confidenceTarget);
    // Use observed scope, not the unobserved actual remaining implementation.
    const projections = channelRecord(id => this.channels[id].projection(Math.max(0, this.scope(id))));
    const hidden = this.hiddenNeeds;
    const before = this.releaseDetectionEffort(hidden, projections, target);
    const setupCost = projections[channel].setupCost;
    return estimates.map(estimate => {
      const after = channelRecord(id => {
        const projection = projections[id];
        const decay = this.decayEnabled(id);
        if (id === channel) {
          return projection.project(
              decay ? projection.hiddenNeedsAfterWaiting(hidden[id], setupCost) : hidden[id],
              estimate.effort, decay).remainingHiddenNeeds;
        }
        return decay ? projection.hiddenNeedsAfterWaiting(hidden[id], estimate.cost) : hidden[id];
      });
      const remaining = this.releaseDetectionEffort(after, projections, target);
      return {...estimate, releaseSavings: Number.isFinite(before) && Number.isFinite(remaining)
        ? before - remaining : 0};
    });
  }

  private releaseDetectionEffort(
    hidden: ChannelValues<number>,
    projections: ChannelValues<DetectionProjection>,
    target: number,
  ): number {
    return projections[Channel.ExistingWhat].combinedEffortToReach(
        hidden[Channel.ExistingWhat], projections[Channel.ExistingHow],
        hidden[Channel.ExistingHow], target) +
      projections[Channel.FutureWhat].combinedEffortToReach(
        hidden[Channel.FutureWhat], projections[Channel.FutureHow],
        hidden[Channel.FutureHow], target);
  }

  get understoodScope(): number {
    return this.project.context().understoodScope;
  }

  scope(channel: Channel): number {
    const {exposedWork, understoodScope} = this.project.context();
    return isExisting(channel) ? exposedWork : understoodScope - exposedWork;
  }

  actualScope(channel: Channel): number {
    return this.tracksActualScope && !isExisting(channel)
        ? this.project.actualRemaining() : this.scope(channel);
  }

  private decayEnabled(channel: Channel, workBuilt = 0): boolean {
    return !this.tracksActualScope || !isExisting(channel) ||
        this.configuration.confidence.initialExistingConfidence !== null ||
        this.project.context().exposedWork > 1e-9 || workBuilt > 0;
  }

  elapse(effort: number, workBuilt = 0): void {
    for (const channel of detectionChannels) {
      this.channels[channel].elapse(effort, this.decayEnabled(channel, workBuilt));
    }
  }

  idle(days: number): void {
    for (const channel of detectionChannels) {
      if (this.decayEnabled(channel)) {
        this.channels[channel].idle(days);
      }
    }
  }

  detectDuringEffort(channel: Channel, effort: number): number {
    let discovered = 0;
    for (const id of detectionChannels) {
      const source = this.channels[id];
      const decayEnabled = this.decayEnabled(id);
      if (id === channel) {
        discovered = source.applyDetectionDuringEffort(
            this.actualScope(id), effort, decayEnabled);
      } else {
        source.elapse(effort, decayEnabled);
      }
    }
    return discovered;
  }

  duringResolution(effort: number): void {
    const futureConfidence = this.channels[Channel.FutureWhat].confidence;
    this.elapse(effort);
    this.addDependentDecay(effort, futureConfidence);
  }

  duringImplementation(effort: number, amount: number): void {
    const futureConfidence = this.channels[Channel.FutureWhat].confidence;
    this.elapse(effort, amount);
    this.addDependentDecay(effort, futureConfidence, amount);
    this.transferRisk(amount);
  }

  private addDependentDecay(
    effort: number, futureConfidence: number, amount = 0,
  ): void {
    if (this.configuration.confidence.actionDependentDecay &&
        this.decayEnabled(Channel.ExistingWhat, amount)) {
      this.channels[Channel.ExistingWhat].addDependentDecay(effort, futureConfidence);
    }
  }

  private transferRisk(amount: number): void {
    if (!this.configuration.confidence.riskTransferOnBuild || amount <= 0) {
      return;
    }
    const remaining = this.tracksActualScope
        ? this.project.actualRemaining()
        : Math.max(0, this.scope(Channel.FutureWhat));
    const fraction = remaining > 0 ? Math.min(1, amount / remaining) : 1;
    this.channels[Channel.FutureWhat].transferTo(
        this.channels[Channel.ExistingWhat], fraction);
    this.channels[Channel.FutureHow].transferTo(
        this.channels[Channel.ExistingHow], fraction);
  }

  addScope(amount: number): void {
    for (const channel of detectionChannels) {
      this.channels[channel].addScope(amount);
    }
  }
}
