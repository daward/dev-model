import {Channel} from '../common/types.js';
import {channelRecord, isExisting} from '../common/channels.js';
import {check, complexityAdjustedSize, bestBy} from '../common/utils.js';
import {PoissonProcess, Random, seedOf} from '../common/random.js';
import type {DetectionChannelConfig, DetectionConfig} from './types.js';
import {DETECTION_REFERENCE_SIZE} from './configuration.js';
import {DetectionInvestment} from './detection.js';
import type {DetectionExecution, DetectionOpportunity, DetectionQuote} from './detection.js';
import {DetectionProjection} from './projection.js';
import type {CodeReview} from './code-review.js';
import type {ProjectConfidence} from './confidence.js';
import type {ChannelValues, Detection, DetectionChannel as ChannelContract, NeedFactory, ImplementationNeed, ResolutionContext} from '../common/types.js';

interface DetectionContext {
  readonly project: ResolutionContext;
  readonly needs: Pick<NeedFactory, 'estimateQuestion'>;
  readonly codeReview: Pick<CodeReview, 'discoveryProbability'>;
  readonly confidence: ProjectConfidence;
  readonly confidenceTarget: number;
  readonly requiredForRelease: boolean;
}

interface InitialExposure {
  readonly scope: number;
  readonly expectedHiddenNeeds?: number;
}

/** A source of hidden alignment needs and the capability to discover them. */
export class DetectionChannel implements ChannelContract {
  readonly id: Channel;
  readonly setupCost: number;
  readonly questionComplexity: number;
  private readonly priority: number;
  private readonly rate: number;
  private readonly dailyDecay: number;
  private readonly capacity: number;
  private readonly density: number;
  private readonly incidentalRate: number;
  private readonly riskTransfersOnBuild: boolean;
  private readonly reviewRequired: boolean;
  private readonly reviewOpportunitiesPerWork: number;
  private readonly buildingRate: number;
  // What and how share the initial and newly accumulated hidden needs.
  private readonly share = 0.5;
  private hiddenNeedExpectation: number;
  private discoveries = 0;
  private readonly discoveryProcess: PoissonProcess;
  private readonly consequenceRandom: Random;
  private readonly implementationRandom?: Random;

  constructor(configuration: DetectionChannelConfig, id: Channel, initial: InitialExposure, seed = 0) {
    // Preserve the historical, independent discovery and consequence sequences.
    const offsets = {
      [Channel.ExistingWhat]: {discovery: 2, consequence: 4},
      [Channel.FutureWhat]: {discovery: 3, consequence: 5},
      [Channel.CodeReview]: {discovery: 6, consequence: 7},
      [Channel.ExistingHow]: {discovery: 8, consequence: 10},
      [Channel.FutureHow]: {discovery: 9, consequence: 11},
    };
    const {discovery, consequence} = offsets[id];
    this.discoveryProcess = new PoissonProcess(new Random(seedOf(seed, 16, discovery)));
    this.consequenceRandom = new Random(seedOf(seed, 16, consequence));
    if (id === Channel.FutureWhat) {
      this.implementationRandom = new Random(seedOf(seed, 1000037, 712));
    }
    this.id = id;
    this.riskTransfersOnBuild = configuration.riskTransfersOnBuild;
    this.reviewRequired = configuration.reviewRequired;
    this.reviewOpportunitiesPerWork = configuration.reviewOpportunitiesPerWork;
    this.buildingRate = configuration.buildingRate;
    this.priority = configuration.priority;
    this.setupCost = configuration.setupCost;
    const effectiveness = configuration.effectiveness;
    if (id !== Channel.CodeReview) {
      const name = Object.entries(Channel).find(([, channel]) => channel === id)?.[0];
      check(Number.isFinite(effectiveness) && effectiveness >= 0 && effectiveness <= 1,
          `invalid configuration: ${name} detection effectiveness must be between 0 and 1`);
      check(Number.isFinite(this.setupCost) && this.setupCost >= 0,
          `invalid configuration: ${name} detection setup cost must be finite and nonnegative`);
      check(Number.isFinite(this.priority) && this.priority > 0,
          `invalid configuration: ${name} detection priority must be finite and positive`);
    }
    this.rate = -Math.log1p(-Math.min(1 - Number.EPSILON, effectiveness))
        * DETECTION_REFERENCE_SIZE;
    this.dailyDecay = id === Channel.CodeReview
        ? 0
        : this.share * configuration.dailyDecay;
    this.capacity = configuration.capacity;
    this.questionComplexity = configuration.questionComplexity;
    this.density = configuration.density;
    this.incidentalRate = configuration.incidentalRate
        ?? (this.rate * configuration.incidentalScale);
    this.hiddenNeedExpectation = initial.expectedHiddenNeeds
        ?? this.initialNeeds(configuration.initialConfidence, initial.scope);
  }

  /** Realize discoveries in order, preserving the process across investments. */
  discoverQuestions(expected: number, addQuestion: (random: Random) => void): number {
    const count = this.discoveryProcess.count(Math.max(0, expected));
    for (let i = 0; i < count; i++) {
      addQuestion(this.consequenceRandom);
      this.discoveries++;
    }
    return count;
  }

  discoverImplementation(
    availableWork: number,
    probability: number,
    factory: Pick<NeedFactory, 'discoverImplementation'>,
  ): ImplementationNeed[] {
    if (!this.implementationRandom || availableWork <= 1e-9) {
      return [];
    }
    return factory.discoverImplementation(availableWork, probability, this.implementationRandom);
  }

  get discoveredQuestions(): number {
    return this.discoveries;
  }

  private initialNeeds(confidence: number | null, scope: number): number {
    if (this.id === Channel.CodeReview) {
      return 0;
    }
    return confidence === null
        ? this.share * (this.density * scope)
        : this.share * -Math.log(confidence);
  }

  get expectedHiddenNeeds(): number {
    return this.hiddenNeedExpectation;
  }

  get confidence(): number {
    return Math.exp(-this.hiddenNeedExpectation);
  }

  confidenceWith(other: DetectionChannel): number {
    return Math.exp(-(
        this.hiddenNeedExpectation + other.hiddenNeedExpectation));
  }

  projection(scope: number): DetectionProjection {
    return new DetectionProjection({
      size: complexityAdjustedSize(scope, this.questionComplexity),
      rate: this.rate,
      dailyDecay: this.dailyDecay,
      capacity: this.capacity,
      setupCost: this.setupCost,
    });
  }

  /** Effort changes with the actual extent of work being detected against. */
  effortScale(estimatedScope: number, actualScope: number): number {
    return this.projection(estimatedScope).effortScaleTo(
        this.projection(actualScope));
  }

  discoveryProbability(scope: number, effort: number): number {
    return this.projection(scope).discoveryProbability(effort);
  }

  efficientEffort(scope: number): number {
    return this.projection(scope).efficientEffort();
  }

  /** Offer the most valuable amount of detection effort in this channel. */
  investment(
    context: () => DetectionContext,
    execution: DetectionExecution,
    opportunity: DetectionOpportunity & {checkpoint: boolean},
  ): Detection {
    return new DetectionInvestment(this, () => this.quote(context(), opportunity.checkpoint), execution, opportunity);
  }

  implementationDiscovery(
    context: () => ResolutionContext,
    execution: DetectionExecution,
    opportunity: DetectionOpportunity,
  ): Detection | undefined {
    if (this.id !== Channel.FutureWhat) {
      return undefined;
    }
    return new DetectionInvestment(this, () => {
      const {understoodScope, exposedWork} = context();
      return {effort: this.efficientEffort(understoodScope - exposedWork), value: 0};
    }, execution, opportunity);
  }

  private quote(context: DetectionContext, checkpoint: boolean): DetectionQuote | undefined {
    const {confidence, confidenceTarget, requiredForRelease} = context;
    const scope = Math.max(0, confidence.scope(this.id));
    const projection = this.projection(scope);
    if ((!requiredForRelease && scope <= 1e-9) || !projection.possible) {
      return undefined;
    }
    const value = this.valuePerDiscovery(context);
    const priority = checkpoint ? 1 : this.priority;
    const estimates = projection.opportunities(this.expectedHiddenNeeds);
    // The exact local confidence target is also a candidate, when attainable.
    const total = projection.effortToReach(
        this.expectedHiddenNeeds, confidence.detectionTarget(this.id, confidenceTarget));
    if (Number.isFinite(total) && total > projection.setupCost) {
      const effort = total - projection.setupCost;
      estimates.push({effort, cost: total, expectedDiscoveries:
          projection.project(this.expectedHiddenNeeds, effort, false).expectedDiscoveries});
    }
    const investments = confidence.releaseSavings(this.id, confidenceTarget, estimates).map(option => ({
      effort: option.effort,
      // Before release, value avoided rework and detection expenditure in
      // person-days. Once detection is mandatory, favor savings per effort,
      // even if none of the options has a positive net return.
      value: requiredForRelease ? option.releaseSavings / option.cost
        : option.expectedDiscoveries * value + option.releaseSavings - priority * option.cost,
    }));
    return bestBy(investments, investment => investment.value);
  }

  /** Expected savings from discovery now instead of later feedback. */
  private valuePerDiscovery(context: DetectionContext): number {
    const {project, needs} = context;
    const {exposedWork, understoodScope} = project;
    const scopeNow = isExisting(this.id) ? exposedWork : understoodScope - exposedWork;
    const scopeLater = isExisting(this.id) || this.riskTransfersOnBuild
        ? understoodScope : 0;
    const early = needs.estimateQuestion(this.id, scopeNow).remainingExpenditure(project);
    const late = needs.estimateQuestion(this.id, scopeLater).remainingExpenditure(project);
    const detectingNow = Math.min(early.now, early.later);
    return Math.max(0, this.costOfWaiting(context, late.later) - detectingNow);
  }

  private costOfWaiting(context: DetectionContext, waiting: number): number {
    const {project, needs, codeReview} = context;
    const {exposedWork, understoodScope} = project;
    const reviewCanDiscover = this.id === Channel.ExistingHow ||
        (this.id === Channel.FutureHow && this.riskTransfersOnBuild);
    if (!this.reviewRequired || !reviewCanDiscover ||
        understoodScope <= exposedWork) {
      return waiting;
    }

    // Approximate feedback at the midpoint of available review exposure.
    // Future hidden needs transfer during building and see half the opportunities.
    const availableWork = (understoodScope - exposedWork)
        * (this.id === Channel.FutureHow ? 0.5 : 1);
    const reviewExposure = understoodScope - availableWork / 2;
    const probability = codeReview.discoveryProbability(
        reviewExposure, this.reviewOpportunitiesPerWork * availableWork);
    const review = needs.estimateQuestion(Channel.CodeReview, reviewExposure)
        .remainingExpenditure({exposedWork: reviewExposure, understoodScope});
    const feedbackCost = (reviewExposure - exposedWork) / this.buildingRate
        + Math.min(review.now, review.later);
    // Code review is paid in either alternative.
    return waiting + probability * (feedbackCost - waiting);
  }

  addScope(scope: number): void {
    this.hiddenNeedExpectation += this.share * this.density * scope;
  }

  /** Future hidden needs can contribute to existing hidden needs. */
  addDependentDecay(effort: number, futureConfidence: number): void {
    const additionalHiddenNeeds = this.dailyDecay * effort / this.capacity;
    this.hiddenNeedExpectation += Math.max(
        0, additionalHiddenNeeds
        + futureConfidence * Math.expm1(-additionalHiddenNeeds));
  }

  /** Apply detection to the expected hidden needs, not realized discoveries. */
  applyDetection(probabilityOfDiscovery: number): number {
    const expectedDiscoveries = this.hiddenNeedExpectation
        * probabilityOfDiscovery;
    this.hiddenNeedExpectation -= expectedDiscoveries;
    return expectedDiscoveries;
  }

  learnByDoing(effort: number, scope: number): number {
    const size = complexityAdjustedSize(scope, this.questionComplexity);
    return this.applyDetection(
        -Math.expm1(-this.incidentalRate * effort / size));
  }

  transferTo(
    target: DetectionChannel,
    fractionOfHiddenNeeds: number,
  ): void {
    const transferred = this.hiddenNeedExpectation * fractionOfHiddenNeeds;
    this.hiddenNeedExpectation -= transferred;
    target.hiddenNeedExpectation += transferred;
  }

  idle(days: number): void {
    this.hiddenNeedExpectation += this.dailyDecay * days;
  }

  /** Accumulate hidden needs while working without detection. */
  elapse(effort: number, decayEnabled: boolean): void {
    const decay = decayEnabled ? this.dailyDecay / this.capacity : 0;
    this.hiddenNeedExpectation += decay * effort;
  }

  /** Apply detection while hidden needs accumulate during the effort. */
  applyDetectionDuringEffort(
    scope: number,
    effort: number,
    decayEnabled: boolean,
  ): number {
    const {remainingHiddenNeeds, expectedDiscoveries} = this.projection(scope).project(
        this.hiddenNeedExpectation, effort, decayEnabled);
    this.hiddenNeedExpectation = remainingHiddenNeeds;
    return expectedDiscoveries;
  }
}

/** Construct the channels for a project, or unpopulated channels for need creation. */
export function createDetectionChannels(
  configuration: DetectionConfig,
  initial: (channel: Channel) => InitialExposure =
      () => ({scope: 0, expectedHiddenNeeds: 0}),
  seed = 0,
): ChannelValues<DetectionChannel> {
  return channelRecord(channel =>
    new DetectionChannel(configuration.channels[channel], channel, initial(channel), seed));
}
