import {Channel, detectionChannels, isExisting} from '../channels.js';
import {complexityAdjustedSize, questionComplexity} from '../complexity.js';
import type {Config} from '../config.js';
import {
  DETECTION_REFERENCE_SIZE,
  effectiveConfidenceDecay,
} from './configuration.js';
import {Detection} from './detection.js';

interface InitialExposure {
  readonly scope: number;
  readonly hiddenNeeds?: number;
}

/** A source of hidden alignment needs and the capability to discover them. */
export class DetectionChannel {
  readonly id: number;
  readonly setupCost: number;
  private readonly effectiveness: number;
  private readonly rate: number;
  private readonly dailyDecay: number;
  private readonly capacity: number;
  private readonly complexity: number;
  private readonly density: number;
  private readonly incidentalRate: number;
  // What and how share the initial and newly accumulated risk equally.
  private readonly share = 0.5;
  private hidden: number;

  constructor(configuration: Config, id: number, initial: InitialExposure) {
    this.id = id;
    const existing = isExisting(id);
    const settings = configuration.channels?.[detectionChannels.indexOf(id)];
    this.setupCost = settings?.cost
        ?? (existing ? configuration.fDI : configuration.fDF)
        ?? configuration.fD;
    this.effectiveness = settings?.rate
        ?? (existing ? configuration.kDI : configuration.kDF)
        ?? configuration.kD;
    this.rate = -Math.log1p(-Math.min(1 - Number.EPSILON, this.effectiveness))
        * DETECTION_REFERENCE_SIZE;
    this.dailyDecay = id === Channel.CodeReview
        ? 0
        : this.share * effectiveConfidenceDecay(configuration);
    this.capacity = configuration.R;
    this.complexity = questionComplexity(configuration, id);
    this.density = configuration.density;
    this.incidentalRate = configuration.kDB
        ?? (this.rate * (configuration.incidentalScale ?? 1));
    this.hidden = initial.hiddenNeeds
        ?? this.initialNeeds(configuration, initial.scope);
  }

  private initialNeeds(configuration: Config, scope: number): number {
    if (this.id === Channel.CodeReview) {
      return 0;
    }
    const confidence = isExisting(this.id)
        ? configuration.CI0 : configuration.CF0;
    return confidence === null
        ? this.share * (this.density * scope)
        : this.share * -Math.log(confidence);
  }

  get valid(): boolean {
    return Number.isFinite(this.effectiveness) &&
        this.effectiveness >= 0 && this.effectiveness <= 1 &&
        this.setupCost >= 0;
  }

  get hiddenNeeds(): number {
    return this.hidden;
  }

  get confidence(): number {
    return Math.exp(-this.hidden);
  }

  confidenceWith(other: DetectionChannel): number {
    return Math.exp(-(this.hidden + other.hidden));
  }

  detection(scope: number): Detection {
    return new Detection({
      size: complexityAdjustedSize(scope, this.complexity),
      rate: this.rate,
      dailyDecay: this.dailyDecay,
      capacity: this.capacity,
      setupCost: this.setupCost,
    });
  }

  addScope(scope: number): void {
    this.hidden += this.share * this.density * scope;
  }

  /** Future uncertainty can create existing risk during an action. */
  addDependentDecay(effort: number, futureConfidence: number): void {
    const hazard = this.dailyDecay * effort / this.capacity;
    this.hidden += Math.max(
        0, hazard + futureConfidence * Math.expm1(-hazard));
  }

  discoverFraction(fraction: number): number {
    const discovered = this.hidden * fraction;
    this.hidden -= discovered;
    return discovered;
  }

  learnByDoing(effort: number, scope: number): number {
    const size = complexityAdjustedSize(scope, this.complexity);
    return this.discoverFraction(
        -Math.expm1(-this.incidentalRate * effort / size));
  }

  transferTo(target: DetectionChannel, fraction: number): void {
    const transferred = this.hidden * fraction;
    this.hidden -= transferred;
    target.hidden += transferred;
  }

  idle(days: number): void {
    this.hidden += this.dailyDecay * days;
  }

  /** Advance risk while working, without detection on this channel. */
  elapse(effort: number, decayEnabled: boolean): void {
    const decay = decayEnabled ? this.dailyDecay / this.capacity : 0;
    this.hidden += decay * effort;
  }

  /** Advance this channel while actively examining it. */
  detect(
    detection: Detection,
    effort: number,
    decayEnabled: boolean,
  ): number {
    const {remaining, discovered} = detection.project(
        this.hidden, effort, decayEnabled);
    this.hidden = remaining;
    return discovered;
  }
}
