import type {ConfidenceConfig, DetectionConfig} from './types.js';
import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import type {ChannelValues, DetectionChannel as ChannelContract, ResolutionContext, Snapshot, NeedFactory, InvestmentWorkEvent, QuestionResolvedEvent, ImplementationExecutedEvent} from '../common/types.js';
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
  private releaseBaseline?: {
    readonly exposedWork: number;
    readonly understoodScope: number;
    readonly target: number;
    readonly hidden: ChannelValues<number>;
    readonly projections: ChannelValues<DetectionProjection>;
    readonly decay: ChannelValues<boolean>;
    readonly effort: number;
  };

  private readonly configuration: {
    readonly project: {
      readonly actualScope: number;
      readonly fixedScope: boolean;
    };
    readonly confidence: ConfidenceConfig;
    readonly detection: DetectionConfig;
  };
  private readonly project: ProjectExposure;

  constructor(
    {
      configuration,
      project,
      seed,
    }: {
      configuration: {
        readonly project: {
          readonly actualScope: number;
          readonly fixedScope: boolean;
        };
        readonly confidence: ConfidenceConfig;
        readonly detection: DetectionConfig;
      };
      project: ProjectExposure;
      seed: number;
    },
  ) {
    this.configuration = configuration;
    this.project = project;
    this.tracksActualScope = configuration.project.fixedScope;
    this.channels = createDetectionChannels({
      configuration: configuration.detection,
      initial: channel => ({
        scope: this.initialExposure(channel),
        expectedHiddenNeeds: project.snapshot?.hiddenNeeds[channel],
      }),
      seed,
    });
    for (const id of detectionChannels) {
      this.channels[id].restoreSchedule({
        next: project.snapshot?.detectionSchedule?.[id],
        legacy: project.snapshot?.examinationPolicyState,
        hasSnapshot: !!project.snapshot,
      });
      this.channels[id].restoreProgress(project.snapshot?.detectionProgress?.[id]);
    }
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

  snapshot(): Pick<Snapshot, 'hiddenNeeds' | 'detectionProgress' | 'detectionSchedule'> {
    return {
      hiddenNeeds: this.snapshotHiddenNeeds(),
      detectionProgress: Object.fromEntries(detectionChannels.map(id =>
        [id, this.channels[id].snapshotProgress()])),
      detectionSchedule: this.snapshotDetectionSchedule(),
    };
  }

  private snapshotDetectionSchedule(): Partial<ChannelValues<number>> | undefined {
    const state: Partial<ChannelValues<number>> = {};
    for (const id of detectionChannels) {
      const next = this.channels[id].snapshotSchedule();
      if (next !== undefined) state[id] = next;
    }
    return Object.keys(state).length ? state : undefined;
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
      0, // Preserve the retired feedback slot in serialized snapshots.
      hidden[Channel.ExistingHow],
      hidden[Channel.FutureHow],
    ];
  }

  private get futureWhatHiddenNeeds(): number {
    return this.channels[Channel.FutureWhat].expectedHiddenNeeds;
  }

  /** Historical scope prior: FutureWhat contributes the expected correction. */
  initialScopeEstimate(questions: Pick<NeedFactory, 'questionStatistics'>) {
    return {
      expectedCorrection: this.futureWhatHiddenNeeds *
          questions.questionStatistics(Channel.FutureWhat).expectedScopeCorrection,
      scopeKnown: this.scopeKnown(1e-12),
    };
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
  detectionTarget({channel, confidenceTarget}: {channel: Channel; confidenceTarget: number}): number {
    const companion = {
      [Channel.ExistingWhat]: Channel.ExistingHow,
      [Channel.ExistingHow]: Channel.ExistingWhat,
      [Channel.FutureWhat]: Channel.FutureHow,
      [Channel.FutureHow]: Channel.FutureWhat,
    } as const;
    return -Math.log(confidenceTarget) - this.channels[companion[channel]].expectedHiddenNeeds;
  }

  /** Reuse the same observed state while competing investments are valued. */
  private releaseState(confidenceTarget: number) {
    const {exposedWork, understoodScope} = this.project.context();
    const target = -Math.log(confidenceTarget);
    const previous = this.releaseBaseline;
    const sameScope = previous && previous.exposedWork === exposedWork &&
        previous.understoodScope === understoodScope;
    if (sameScope && previous.target === target && detectionChannels.every(
        id => previous.hidden[id] === this.channels[id].expectedHiddenNeeds)) {
      return previous;
    }
    const hidden = this.hiddenNeeds;
    // Projections and decay eligibility depend on observed scope, not hidden needs.
    const projections = sameScope ? previous.projections : channelRecord(id =>
      this.channels[id].projection(Math.max(0, isExisting(id) ?
        exposedWork : understoodScope - exposedWork)));
    const decay = sameScope ? previous.decay : channelRecord(id => this.decayEnabled({channel: id}));
    return this.releaseBaseline = {
      exposedWork, understoodScope, target, hidden, projections, decay,
      effort: this.releaseDetectionEffort({hidden, projections, target}),
    };
  }

  /** Value of the detection obligation removed by each offered investment. */
  releaseSavings(
    {
      channel,
      confidenceTarget,
      estimates,
      interval,
    }: {
      channel: Channel;
      confidenceTarget: number;
      estimates: readonly DetectionEstimate[];
      interval?: number;
    },
  ): (DetectionEstimate & {releaseSavings: number})[] {
    const {target, projections, hidden, decay, effort: before} = this.releaseState(confidenceTarget);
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
      projections: ChannelValues<DetectionProjection>;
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

  decayEnabled({channel, workBuilt = 0}: {channel: Channel; workBuilt?: number}): boolean {
    return !this.tracksActualScope || !isExisting(channel) ||
        this.configuration.confidence.initialExistingConfidence !== null ||
        this.project.context().exposedWork > 1e-9 || workBuilt > 0;
  }

  onWorking(event: InvestmentWorkEvent): void {
    if (event.kind === 'implementation') {
      this.duringImplementation({effort: event.effort, amount: event.amount});
    } else {
      this.duringResolution(event.effort);
    }
  }

  onExecuted({event}: {event: QuestionResolvedEvent | ImplementationExecutedEvent}): void {
    if (event.kind === 'question' && event.scopeCorrection > 0 && !this.tracksActualScope) {
      this.addScope(event.scopeCorrection);
    }
  }

  private duringResolution(effort: number): void {
    const futureConfidence = this.channels[Channel.FutureWhat].confidence;
    this.addDependentDecay({effort, futureConfidence});
  }

  duringImplementation({effort, amount}: {effort: number; amount: number}): void {
    const futureConfidence = this.channels[Channel.FutureWhat].confidence;
    this.addDependentDecay({effort, futureConfidence, amount});
    this.transferRisk(amount);
  }

  private addDependentDecay(
    {effort, futureConfidence, amount = 0}: {effort: number; futureConfidence: number; amount?: number},
  ): void {
    if (this.configuration.confidence.actionDependentDecay &&
        this.decayEnabled({channel: Channel.ExistingWhat, workBuilt: amount})) {
      this.channels[Channel.ExistingWhat].addDependentDecay({effort, futureConfidence});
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
        {target: this.channels[Channel.ExistingWhat], fractionOfHiddenNeeds: fraction});
    this.channels[Channel.FutureHow].transferTo(
        {target: this.channels[Channel.ExistingHow], fractionOfHiddenNeeds: fraction});
  }

  private addScope(amount: number): void {
    for (const channel of detectionChannels) {
      this.channels[channel].addScope(amount);
    }
  }
}
