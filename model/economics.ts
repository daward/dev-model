import type { Config, AlignmentNeed } from './config.js';
import { check } from './common.js';
/** Stable channel indices used by saved configurations, snapshots and results. */
export const Channel = {
  ExistingWhat: 0,
  FutureWhat: 1,
  CodeReview: 2,
  ExistingHow: 3,
  FutureHow: 4,
} as const;
export const detectionChannels: number[] = [
  Channel.ExistingWhat,
  Channel.FutureWhat,
  Channel.ExistingHow,
  Channel.FutureHow,
];
export const ids = detectionChannels;
export const isExisting = (channel: number) => channel === Channel.ExistingWhat
  || channel === Channel.ExistingHow
  || channel === Channel.CodeReview;
const channelConfiguration = (configuration: Config, channel: number) => configuration.channels?.[detectionChannels.indexOf(channel)];
/** Inverse detection priority: lower sensitivity means greater willingness to spend. */
export function detectionSensitivity(
  configuration: Config,
  channel: number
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

/** Equal split of initial hidden needs and decay between what and how.
 * This is an illustrative modeling assumption, not a calibrated measurement.
 */
export const uncertaintyShare = .5;
/** A revelation can correct an estimate, never create or destroy true scope. */
export function boundedScopeCorrection(
  channel: number,
  magnitude: number,
  gap: number
): number {
  return (channel === Channel.ExistingWhat
    || channel === Channel.FutureWhat)
    ? Math.sign(gap) * Math.min(Math.abs(gap), Math.abs(magnitude))
    : 0;
}
/** Combine what and how for the same stage. Their stable indices differ by three. */
export function combined(hiddenNeeds: number[], whatChannel: number): number {
  return hiddenNeeds[whatChannel] + hiddenNeeds[whatChannel + 3];
}
export const confidence = (hiddenNeeds: number[], channel: number) => Math.exp(-combined(hiddenNeeds, channel));
export function detectionCost(configuration: Config, channel: number): number {
  return channelConfiguration(configuration, channel)?.cost ??
    (isExisting(channel) ? configuration.fDI : configuration.fDF) ??
    configuration.fD;
}
/** Sublinear examination scaling, without an arbitrary reference project size. */
export function examinationSize(size: number, complexity = 1): number {
  check(
    Number.isFinite(complexity) && complexity >= 0 && complexity <= 1,
    'invalid complexity'
  );
  return Math.pow(Math.max(1e-8, size), complexity);
}
/** Code-review and incidental questions are how questions. */
export function questionComplexity(
  configuration: Config,
  channel: number
): number {
  return channel === Channel.ExistingWhat || channel === Channel.FutureWhat
    ? configuration.requirements_complexity
    : configuration.code_complexity;
}
/** A wrong decision can affect at most one unit locally or all available work globally. */
export function affectedWork(size: number, complexity: number): number {
  return Math.min(Math.max(0, size), examinationSize(size, complexity));
}
/** Preserve the old existing/future average (45%) without changing a
 * problem's severity when implementation transfers its risk. The v0.13
 * probabilities were illustrative, not calibrated. Incidental code review
 * (channel 2) is a separate discovery mechanism and retains its own prior. */
export const consequenceProbability = (channel: number) => channel === Channel.CodeReview ? .25 : .45;
export function invalidatedWork(
  configuration: Config,
  channel: number,
  size: number,
  severity: number
): number {
  return Math.min(
    Math.max(0, size),
    affectedWork(size, questionComplexity(configuration, channel)) * severity
  );
}
/** Resolution work is determined at discovery, before team effectiveness and fixed overhead. */
export function resolutionWork(
  configuration: Config,
  channel: number,
  size: number
): number {
  return affectedWork(
    Math.max(0, size),
    questionComplexity(configuration, channel)
  );
}
/** The same resolution expense is used for decisions and execution. */
export function resolutionExpense(configuration: Config, item: AlignmentNeed): number {
  const {resolutionWork} = item;
  const { fR: setupCost, kR: resolutionRate } = configuration;
  return setupCost + resolutionWork / resolutionRate;
}
/** Value of a specific known consequence at delivery, not the prior mean of a channel. */
export function knownConsequenceValue(
  configuration: Config,
  item: AlignmentNeed,
  exposed: number
): number {
  const {channel, scopeCorrection, severity} = item;
  return (invalidatedWork(configuration, channel, exposed, severity)
    + Math.abs(scopeCorrection))
    / configuration.kB;
}
export function resolveAtRelease(
  configuration: Config,
  item: AlignmentNeed,
  exposed: number
): boolean {
  return configuration.release_rule === 'strict'
    || knownConsequenceValue(configuration, item, exposed) > configuration.thetaR * resolutionExpense(configuration, item);
}
/** Compare remaining expenditure if this known need is resolved now or at delivery.
 * Resolution work is already determined at discovery. A scope correction changes
 * the quantity still to build in both alternatives; it is not itself a saving.
 * Priority weights voluntary spending now; mandatory future expense is unweighted.
 * For permissive release, the omitted resolution retains corrective-build liability.
 */
export function knownResolutionEconomics(
  configuration: Config,
  item: AlignmentNeed,
  exposedWork: number,
  understoodScope: number
) {
  const {channel, scopeCorrection, severity} = item;
  const cost = resolutionExpense(configuration, item);
  const correctedScope = Math.max(0, understoodScope + scopeCorrection);
  const { kB: buildingRate, thetaR: resolutionSensitivity } = configuration;
  const finalExposure = Math.max(exposedWork, understoodScope);
  function remainingBuildCost(exposure: number): number {
    return Math.max(
      0,
      correctedScope - exposure
      + invalidatedWork(configuration, channel, exposure, severity)
    ) / buildingRate;
  }
  const release = resolveAtRelease(configuration, item, finalExposure);
  const costNow = cost + remainingBuildCost(exposedWork);
  const costLater = (release ? cost : 0)
    + (finalExposure - exposedWork) / buildingRate
    + remainingBuildCost(finalExposure);
  const net = costLater - costNow + (1 - resolutionSensitivity) * cost;
  return {
    cost,
    now: costNow,
    later: costLater,
    net,
    benefit: net + resolutionSensitivity * cost,
    release
  };
}
/** Shared feedback equation: completed implementation supplies review opportunities. */
export function reviewDiscoveryFraction(
  configuration: Config,
  exposedWork: number,
  opportunities: number
): number {
  const reviewRate = configuration.kDB ?? 5;
  const reviewSize = examinationSize(exposedWork, configuration.code_complexity);
  return -Math.expm1(-reviewRate * (opportunities / configuration.kB) / reviewSize);
}

/** Savings from finding a problem now rather than through later feedback or detection. */
export function detectionValue(
  configuration: Config,
  channel: number,
  exposedWork: number,
  understoodScope: number,
  severity: number
): number {
  const relevantScopeNow = isExisting(channel)
    ? exposedWork
    : understoodScope - exposedWork;
  const relevantScopeLater = isExisting(channel) || configuration.risk_transfer_on_build
    ? understoodScope
    : 0;

  const earlyNeed: AlignmentNeed = {
    channel,
    resolutionWork: resolutionWork(configuration, channel, relevantScopeNow),
    scopeCorrection: 0,
    severity,
  };
  const lateNeed: AlignmentNeed = {
    channel,
    resolutionWork: resolutionWork(configuration, channel, relevantScopeLater),
    scopeCorrection: 0,
    severity,
  };

  const early = knownResolutionEconomics(
    configuration,
    earlyNeed,
    exposedWork,
    understoodScope
  );
  const costOfDetectingNow = Math.min(early.now, early.later);
  let costOfWaiting = knownResolutionEconomics(
    configuration,
    lateNeed,
    exposedWork,
    understoodScope
  ).later;

  const reviewCanDiscover = channel === Channel.ExistingHow ||
    (channel === Channel.FutureHow && configuration.risk_transfer_on_build);

  if (configuration.reviewRequired && reviewCanDiscover
    && understoodScope > exposedWork) {
    // Approximate feedback at the midpoint of its available exposure.
    // Future risk transfers during building, so on average it sees half
    // of the remaining review opportunities. Existing risk sees all.
    const availableWork = (understoodScope - exposedWork)
      * (channel === Channel.FutureHow ? .5 : 1);
    const expectedReviewExposure = understoodScope - availableWork / 2;
    const reviewOpportunities = configuration.betaB * availableWork;
    const reviewDiscoveryProbability = reviewDiscoveryFraction(
      configuration,
      expectedReviewExposure,
      reviewOpportunities
    );

    const reviewNeed: AlignmentNeed = {
      channel: Channel.CodeReview,
      resolutionWork: resolutionWork(configuration, Channel.CodeReview, expectedReviewExposure),
      scopeCorrection: 0,
      severity: consequenceProbability(Channel.CodeReview) / 2,
    };
    const review = knownResolutionEconomics(
      configuration,
      reviewNeed,
      expectedReviewExposure,
      understoodScope
    );
    const feedbackCost = (expectedReviewExposure - exposedWork) / configuration.kB +
      Math.min(review.now, review.later);

    // Mandatory code review is paid in either alternative.
    costOfWaiting += reviewDiscoveryProbability * (feedbackCost - costOfWaiting);
  }

  return Math.max(0, costOfWaiting - costOfDetectingNow);
}
/** Observed team-61 gross review-session P90/P10 = 147.2/6; rounded to 24.5. */
export const REVIEW_EFFORT_MAX_MULTIPLIER = 24.5;
export interface NeedComplexity {
  requirements_complexity: number;
  code_complexity: number;
}
export function implementationComplexity(
  configuration: Config,
  amount: number,
  scope: number
): NeedComplexity {
  const share = scope > 0 ? Math.min(1, Math.max(0, amount / scope)) : 0;
  return {
    requirements_complexity: configuration.requirements_complexity * share,
    code_complexity: configuration.code_complexity * share
  };
}
/** Review cost depends on the completed need's own complexity, not the whole project's. */
export function reviewCost(
  configuration: Config,
  amount: number,
  complexity: NeedComplexity = implementationComplexity(
    configuration,
    amount,
    configuration.T0
  )
): number {
  const minimum = configuration.fDB ?? .25;
  const multiplier = 1
    + Math.max(0, amount) / configuration.kB
    * (1 + complexity.requirements_complexity
      + complexity.code_complexity);
  return minimum * Math.min(REVIEW_EFFORT_MAX_MULTIPLIER, multiplier);
}
/** Reference: 200 units of relevant work, complexity 0.5, one active person-day. */
const DETECTION_REFERENCE_SIZE = Math.sqrt(200);
export function detectionEffectiveness(
  configuration: Config,
  channel: number
): number {
  return channelConfiguration(configuration, channel)?.rate ??
    (isExisting(channel) ? configuration.kDI : configuration.kDF) ??
    configuration.kD;
}
/** Convert a bounded fraction to the exponential rate used in confidence flow. */
export const detectionRate = (configuration: Config, channel: number) => -Math.log1p(-Math.min(
  1 - Number.EPSILON,
  detectionEffectiveness(configuration, channel)
))
  * DETECTION_REFERENCE_SIZE;
/** Translate old saved links without changing their original detection rates. */
export const legacyDetectionEffectiveness = (rate: number) => -Math.expm1(-rate / DETECTION_REFERENCE_SIZE);
// The configured decay rate is referenced to a ten-person team. Keep one environmental parameter.
export const effectiveConfidenceDecay = (configuration: Pick<Config, 'confidence_decay' | 'R'>) => configuration.confidence_decay * configuration.R / 10;
export const decay = (configuration: Config) => Array.from(
  { length: 5 },
  (_, channel) => channel === Channel.CodeReview
    ? 0
    : uncertaintyShare * effectiveConfidenceDecay(configuration)
);
export function flow(
  hiddenNeeds: number,
  decayPerEffort: number,
  detectionRatePerEffort: number,
  effort: number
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
export const detectionDurations = (rate: number) => [.125, .25, .5, 1, 2, 4].map(factor => factor / rate);
/** Active detection duration with the lowest expenditure per expected fraction discovered. */
export function efficientDetectionEffort(rate: number, setup: number): number {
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
