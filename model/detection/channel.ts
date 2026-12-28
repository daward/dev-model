import {Channel, detectionChannels, isExisting} from '../channels.js';
import {examinationSize, questionComplexity} from '../complexity.js';
import type {Config} from '../config.js';

function channelConfiguration(configuration: Config, channel: number) {
  return configuration.channels?.[detectionChannels.indexOf(channel)];
}
/** Lower sensitivity means greater willingness to invest in detection. */
export function detectionSensitivity(
  configuration: Config,
  channel: number,
): number {
  switch (channel) {
    case Channel.ExistingWhat:
      return configuration.thetaIW ?? configuration.thetaI;
    case Channel.FutureWhat:
      return configuration.thetaFW ?? configuration.thetaF;
    case Channel.ExistingHow:
      return configuration.thetaIH ?? configuration.thetaI;
    case Channel.FutureHow:
      return configuration.thetaFH ?? configuration.thetaF;
    default:
      return isExisting(channel) ? configuration.thetaI : configuration.thetaF;
  }
}

/**
 * Equal split of initial hidden needs and decay between what and how.
 * This is an illustrative modeling assumption, not a calibrated measurement.
 */
export const uncertaintyShare = 0.5;
/** Combine what and how for the corresponding stage. */
export function combined(hiddenNeeds: number[], whatChannel: number): number {
  return hiddenNeeds[whatChannel] + hiddenNeeds[whatChannel + 3];
}
export function confidence(hiddenNeeds: number[], channel: number): number {
  return Math.exp(-combined(hiddenNeeds, channel));
}
export function detectionCost(configuration: Config, channel: number): number {
  return channelConfiguration(configuration, channel)?.cost ??
    (isExisting(channel) ? configuration.fDI : configuration.fDF) ??
    configuration.fD;
}
/** Reference: 200 work units, complexity 0.5, one active person-day. */
const DETECTION_REFERENCE_SIZE = Math.sqrt(200);
export function detectionEffectiveness(
  configuration: Config,
  channel: number,
): number {
  return channelConfiguration(configuration, channel)?.rate ??
    (isExisting(channel) ? configuration.kDI : configuration.kDF) ??
    configuration.kD;
}
/** Convert the bounded detection fraction into an exponential rate. */
export function detectionRate(configuration: Config, channel: number): number {
  const effectiveness = Math.min(
      1 - Number.EPSILON, detectionEffectiveness(configuration, channel));
  return -Math.log1p(-effectiveness) * DETECTION_REFERENCE_SIZE;
}

/** Preserve the original detection rates when translating saved links. */
export function legacyDetectionEffectiveness(rate: number): number {
  return -Math.expm1(-rate / DETECTION_REFERENCE_SIZE);
}

/** The decay parameter is referenced to a ten-person team. */
export function effectiveConfidenceDecay(
  configuration: Pick<Config, 'confidence_decay' | 'R'>,
): number {
  return configuration.confidence_decay * configuration.R / 10;
}

function dailyDecay(configuration: Config, channel: number): number {
  return channel === Channel.CodeReview
      ? 0
      : uncertaintyShare * effectiveConfidenceDecay(configuration);
}

/** Daily accumulation of hidden needs in each saved channel. */
export function decay(configuration: Config): number[] {
  return Array.from(
      {length: 5}, (_, channel) => dailyDecay(configuration, channel));
}

/** Project the hidden needs and discoveries during an investment of effort. */
export function flow(
  hiddenNeeds: number,
  decayPerEffort: number,
  detectionRatePerEffort: number,
  effort: number,
): [remainingHiddenNeeds: number, discoveredNeeds: number] {
  if (detectionRatePerEffort === 0) {
    return [hiddenNeeds + decayPerEffort * effort, 0];
  }
  const detectionFraction = -Math.expm1(-detectionRatePerEffort * effort);
  const remainingHiddenNeeds = hiddenNeeds * (1 - detectionFraction)
    + decayPerEffort / detectionRatePerEffort * detectionFraction;
  return [
    remainingHiddenNeeds,
    Math.max(
      0,
      hiddenNeeds + decayPerEffort * effort - remainingHiddenNeeds
    )
  ];
}
/** Shared numerical search grid for active detection durations. */
function detectionDurations(rate: number): number[] {
  return [0.125, 0.25, 0.5, 1, 2, 4].map(factor => factor / rate);
}
/** Choose the lowest effort per expected fraction discovered. */
function efficientDetectionEffort(rate: number, setup: number): number {
  let best = Infinity;
  let effort = Infinity;
  for (const activeEffort of detectionDurations(rate)) {
    const cost = (setup + activeEffort) / (-Math.expm1(-rate * activeEffort));
    if (cost < best) {
      best = cost;
      effort = activeEffort;
    }
  }
  return effort;
}

/** One source of alignment needs and its detection capabilities. */
export class DetectionChannel {
  readonly cost: number;
  readonly effectiveness: number;
  readonly sensitivity: number;
  readonly rate: number;
  readonly dailyDecay: number;
  private readonly capacity: number;
  private readonly complexity: number;
  private hidden: number;

  constructor(configuration: Config, channel: number, hiddenNeeds: number) {
    this.cost = detectionCost(configuration, channel);
    this.effectiveness = detectionEffectiveness(configuration, channel);
    this.sensitivity = detectionSensitivity(configuration, channel);
    this.rate = detectionRate(configuration, channel);
    this.dailyDecay = dailyDecay(configuration, channel);
    this.capacity = configuration.R;
    this.complexity = questionComplexity(configuration, channel);
    this.hidden = hiddenNeeds;
  }

  get hiddenNeeds(): number {
    return this.hidden;
  }

  get confidence(): number {
    return Math.exp(-this.hidden);
  }

  size(relevantScope: number): number {
    return examinationSize(relevantScope, this.complexity);
  }

  addHiddenNeeds(amount: number): void {
    this.hidden += amount;
  }

  discoverFraction(fraction: number): number {
    const discovered = this.hidden * fraction;
    this.hidden -= discovered;
    return discovered;
  }

  transferTo(target: DetectionChannel, fraction: number): void {
    const transferred = this.hidden * fraction;
    this.hidden -= transferred;
    target.addHiddenNeeds(transferred);
  }

  idle(days: number): void {
    this.hidden += this.dailyDecay * days;
  }

  /** Accumulate and discover hidden needs during an action. */
  advance(
    effort: number,
    detectionSize: number,
    decayEnabled: boolean,
  ): number {
    const decayPerEffort = decayEnabled ? this.dailyDecay / this.capacity : 0;
    const rate = detectionSize > 0 ? this.rate / detectionSize : 0;
    const [remaining, discovered] = flow(
        this.hidden, decayPerEffort, rate, effort);
    this.hidden = remaining;
    return discovered;
  }

  /** Estimate discoveries from existing risk, without including decay. */
  expectedDiscoveries(effort: number, size: number): number {
    return flow(this.hidden, 0, this.rate / size, effort)[1];
  }

  discoveryFraction(effort: number, size: number): number {
    return -Math.expm1(-this.rate * effort / size);
  }

  durations(size: number): number[] {
    return detectionDurations(this.rate / size);
  }

  efficientEffort(size: number): number {
    return efficientDetectionEffort(this.rate / size, this.cost);
  }
}
