import {hasFixedScope} from '../config.js';
import {Channel, detectionChannels, isExisting} from '../types.js';
import type {DetectionChannel as ChannelContract, ConfidenceSummary, NeedFactory, QuestionDiscovery, ResolutionContext, Snapshot, NeedComplexity, WorkAcceptance, ReviewSummary} from '../types.js';
import type {Config} from '../config.js';
import type {DiscoveryStreams} from '../random.js';
import {createDetectionChannels} from './channel.js';
import type {DetectionChannel} from './channel.js';
import type {DetectionExecution} from './detection.js';
import {CodeReview} from './code-review.js';
import {check} from '../common.js';
import type {DetectionPolicy} from './policy.js';
import {planReleaseDetection} from './acceptance.js';

interface ProjectExposure extends QuestionDiscovery {
  readonly initialScope: number;
  readonly initialAccepted: number;
  readonly snapshot?: Snapshot;
  elapsed(): number;
  restoreComplexity(amount: number): NeedComplexity;
  context(): ResolutionContext;
  actualRemaining(): number;
  reconcileScope(): void;
  discoverImplementation(probability: number): void;
  requiresImplementationDiscovery(): boolean;
}

/** The channels share exposure, confidence and the transfer of hidden needs. */
export class DetectionChannels implements DetectionExecution {
  private readonly channels: DetectionChannel[];
  private readonly review: CodeReview;
  readonly tracksActualScope: boolean;
  private readonly confidenceIntegral = [0, 0];
  private readonly confidenceGapIntegral = [0, 0];
  private firstBuildConfidence?: number;
  private readonly effortByChannel = [0, 0, 0, 0, 0];
  private existingEffort = 0;
  private futureEffort = 0;

  constructor(
    private readonly configuration: Config,
    private readonly project: ProjectExposure,
    private readonly streams: DiscoveryStreams,
  ) {
    this.tracksActualScope = hasFixedScope(configuration);
    this.channels = createDetectionChannels(configuration, channel => ({
      scope: this.initialExposure(channel),
      expectedHiddenNeeds: project.snapshot?.hiddenNeeds[channel],
    }));
    this.review = new CodeReview(configuration, project.snapshot, {
      channels: this,
      restoreComplexity: amount => project.restoreComplexity(amount),
      elapsed: () => project.elapsed(),
      remainingWork: () => {
        const {exposedWork, understoodScope} = project.context();
        return Math.max(0, understoodScope - exposedWork);
      },
      random: streams.b,
    });
  }

  get acceptance(): WorkAcceptance {
    return this.review;
  }

  validateAcceptance(): void {
    check(!this.review.required || this.review.valid, 'invalid review configuration');
    const snapshot = this.project.snapshot;
    if (snapshot && !snapshot.implementation && this.review.hasUnsubmittedWork) {
      throw new Error('Snapshot must include active implementation need');
    }
  }

  acceptanceSnapshot() {
    return this.review.snapshot();
  }

  acceptanceState(day: number): Record<string, number> {
    return this.review.required ? {pendingWork: this.review.pendingWork, day} : {};
  }

  summarizeReviews(elapsed: number): ReviewSummary | undefined {
    return this.review.required ? this.review.summarize(elapsed) : undefined;
  }

  get reviewEffort(): number {
    return this.review.effort;
  }

  observeEffort<T>(effort: number, work: () => T): T {
    return this.review.observeEffort(
        effort, () => this.observe(effort / this.configuration.R, work));
  }

  observeIdle(days: number): void {
    this.review.recordIdle(days);
    this.observe(days, () => this.idle(days));
  }

  private initialExposure(channel: Channel): number {
    if (!this.tracksActualScope) {
      return this.project.initialScope;
    }
    return isExisting(channel) ? this.project.initialAccepted
        : Math.max(0, this.configuration.T0 - this.project.initialAccepted);
  }

  get questionChannels(): readonly ChannelContract[] {
    return this.channels;
  }

  get valid(): boolean {
    return detectionChannels.every(channel => this.channels[channel].valid);
  }

  get hiddenNeeds(): number[] {
    return this.channels.map(channel => channel.expectedHiddenNeeds);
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

  recordFirstBuild(): void {
    this.firstBuildConfidence ??= this.futureConfidence;
  }

  summarizeConfidence(elapsedDays: number, hasElapsed: boolean): ConfidenceSummary {
    return {
      existing: this.existingConfidence,
      future: this.futureConfidence,
      existingWhat: this.channels[Channel.ExistingWhat].confidence,
      existingHow: this.channels[Channel.ExistingHow].confidence,
      futureWhat: this.channels[Channel.FutureWhat].confidence,
      futureHow: this.channels[Channel.FutureHow].confidence,
      meanExisting: hasElapsed ? this.confidenceIntegral[0] / elapsedDays : 1,
      meanFuture: hasElapsed ? this.confidenceIntegral[1] / elapsedDays : 1,
      existingGap: this.confidenceGapIntegral[0],
      futureGap: this.confidenceGapIntegral[1],
      futureBeforeFirstBuild: this.firstBuildConfidence ?? this.futureConfidence,
    };
  }

  get expenditureSummary() {
    return {
      existingDetection: this.existingEffort,
      futureDetection: this.futureEffort,
      existingWhatDetection: this.effortByChannel[Channel.ExistingWhat],
      futureWhatDetection: this.effortByChannel[Channel.FutureWhat],
      existingHowDetection: this.effortByChannel[Channel.ExistingHow],
      futureHowDetection: this.effortByChannel[Channel.FutureHow],
    };
  }

  meetsConfidence(target: number): boolean {
    const existing = this.channels[Channel.ExistingWhat].expectedHiddenNeeds
        + this.channels[Channel.ExistingHow].expectedHiddenNeeds;
    const future = this.futureWhatHiddenNeeds
        + this.channels[Channel.FutureHow].expectedHiddenNeeds;
    return Math.max(existing, future) <= -Math.log(target) + 1e-10;
  }

  scope(channel: Channel): number {
    const {exposedWork, understoodScope} = this.project.context();
    return isExisting(channel) ? exposedWork : understoodScope - exposedWork;
  }

  actualScope(channel: Channel): number {
    return this.tracksActualScope && !isExisting(channel)
        ? this.project.actualRemaining() : this.scope(channel);
  }

  investments(
    needs: Pick<NeedFactory, 'estimateQuestion'>,
    policy: DetectionPolicy,
  ) {
    const context = () => ({project: this.project.context(), needs, codeReview: this.review});
    const acquisition = this.channels[Channel.FutureWhat].implementationDiscovery(
        () => this.project.context(), this, {
          availability: () => this.project.requiresImplementationDiscovery()
              ? 'required' : 'unavailable',
          afterExecution: () => {
            if (policy.inPeriod) {
              policy.recordDetection();
            }
          },
        });
    const opportunities = detectionChannels.map(channel =>
      this.channels[channel].investment(context, this, {
        checkpoint: policy.scheduled,
        availability: () => {
          if (!policy.scheduled) {
            return 'optional';
          }
          return policy.allowsDetection(true) && !this.project.requiresImplementationDiscovery()
              ? 'required' : 'unavailable';
        },
        afterExecution: () => policy.recordDetection(),
      }));
    return [this.review, ...opportunities, ...(acquisition ? [acquisition] : [])];
  }

  investmentForEffort(channel: Channel, effort: number, physical = false) {
    return this.channels[channel].investmentForEffort(effort, this, {
      availability: () => 'optional',
      physicalEffort: physical,
    });
  }

  forcedInvestment(channel: Channel, effort: number, policy: DetectionPolicy) {
    return this.channels[channel].investmentForEffort(effort, this, {
      availability: () => 'optional',
      afterExecution: () => policy.recordDetection(),
    });
  }

  releaseInvestments(target: number) {
    const plan = planReleaseDetection(this.channels.map(channel => ({
      channel, scope: this.actualScope(channel.id),
    })), target);
    return plan.map(({channel, activeEffort}) =>
      this.investmentForEffort(channel, activeEffort, true));
  }

  /** Capture confidence before and after an action, including its effects. */
  private observe<T>(days: number, action: () => T): T {
    const existing = this.existingConfidence;
    const future = this.futureConfidence;
    const result = action();
    const scope = this.project.context().understoodScope;
    const averageExisting = (existing + this.existingConfidence) / 2;
    const averageFuture = (future + this.futureConfidence) / 2;
    this.confidenceIntegral[0] += days * averageExisting;
    this.confidenceIntegral[1] += days * averageFuture;
    this.confidenceGapIntegral[0] += days * scope * (1 - averageExisting);
    this.confidenceGapIntegral[1] += days * scope * (1 - averageFuture);
    return result;
  }

  private decayEnabled(channel: Channel, workBuilt = 0): boolean {
    return !this.tracksActualScope || !isExisting(channel) ||
        this.configuration.CI0 !== null ||
        this.project.context().exposedWork > 1e-9 || workBuilt > 0;
  }

  elapse(effort: number, workBuilt = 0): void {
    for (const channel of detectionChannels) {
      this.channels[channel].elapse(effort, this.decayEnabled(channel, workBuilt));
    }
  }

  private idle(days: number): void {
    for (const channel of detectionChannels) {
      if (this.decayEnabled(channel)) {
        this.channels[channel].idle(days);
      }
    }
  }

  detect(channel: Channel, effort: number): number {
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

  recordEffort(channel: Channel, effort: number): void {
    this.effortByChannel[channel] += effort;
    if (isExisting(channel)) {
      this.existingEffort += effort;
    } else {
      this.futureEffort += effort;
    }
  }

  reconcileScope(): void {
    if (this.tracksActualScope && this.scopeKnown(1e-10)) {
      this.project.reconcileScope();
    }
  }

  discoverImplementation(probability: number): void {
    this.project.discoverImplementation(probability);
  }

  discoverQuestions(channel: Channel, expected: number): number {
    const count = this.streams.poisson(channel, Math.max(0, expected));
    // Each question may change the facts used to create the next one.
    for (let i = 0; i < count; i++) {
      this.project.discoverQuestion(channel, this.streams.mark(channel));
    }
    return count;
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
    if (this.configuration.action_dependent_decay &&
        this.decayEnabled(Channel.ExistingWhat, amount)) {
      this.channels[Channel.ExistingWhat].addDependentDecay(effort, futureConfidence);
    }
  }

  private transferRisk(amount: number): void {
    if (!this.configuration.risk_transfer_on_build || amount <= 0) {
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

  discoverByReview(probability: number): number {
    return this.channels[Channel.ExistingHow].applyDetection(probability);
  }

  learnByDoing(effort: number): number | undefined {
    if (!this.project.context().understoodScope) {
      return undefined;
    }
    return this.channels[Channel.ExistingHow].learnByDoing(
        effort, this.scope(Channel.ExistingHow));
  }
}
