import type {Config} from './config.js';
import {Channel, isExisting} from './channels.js';
import type {CodeReview} from './detection/index.js';
import type {AlignmentNeed, NeedFactory, ResolutionContext} from './alignment-needs/index.js';

/** Value of a specific known consequence at delivery, not the prior mean of a channel. */
export function knownConsequenceValue(
  configuration: Config,
  item: AlignmentNeed,
  context: ResolutionContext,
): number {
  const resolution = item.resolve(context);
  return (resolution.implementationInvalidated + Math.abs(resolution.scopeCorrection))
    / configuration.kB;
}
export function resolveAtRelease(
  configuration: Config,
  item: AlignmentNeed,
  context: ResolutionContext,
): boolean {
  return configuration.release_rule === 'strict'
    || knownConsequenceValue(configuration, item, context)
        > configuration.thetaR * item.cost();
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
  const {scopeCorrection} = item.resolve({exposedWork, understoodScope});
  const cost = item.cost();
  const correctedScope = Math.max(0, understoodScope + scopeCorrection);
  const { kB: buildingRate, thetaR: resolutionSensitivity } = configuration;
  const finalExposure = Math.max(exposedWork, understoodScope);
  function remainingBuildCost(exposure: number): number {
    return Math.max(
      0,
      correctedScope - exposure
      + item.resolve({exposedWork: exposure, understoodScope}).implementationInvalidated
    ) / buildingRate;
  }
  const release = resolveAtRelease(configuration, item, {exposedWork: finalExposure, understoodScope});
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
/** Savings from finding a problem now rather than through later feedback or detection. */
export function detectionValue(
  configuration: Config,
  channel: number,
  context: ResolutionContext,
  factory: NeedFactory,
  codeReview: CodeReview,
): number {
  const {exposedWork, understoodScope} = context;
  const relevantScopeNow = isExisting(channel)
    ? exposedWork
    : understoodScope - exposedWork;
  const relevantScopeLater = isExisting(channel) || configuration.risk_transfer_on_build
    ? understoodScope
    : 0;

  const earlyNeed = factory.estimateQuestion(channel, relevantScopeNow);
  const lateNeed = factory.estimateQuestion(channel, relevantScopeLater);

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
    // Future hidden needs transfer during building, so on average it sees half
    // of the remaining review opportunities. Existing hidden needs see all.
    const availableWork = (understoodScope - exposedWork)
      * (channel === Channel.FutureHow ? .5 : 1);
    const expectedReviewExposure = understoodScope - availableWork / 2;
    const reviewOpportunities = configuration.betaB * availableWork;
    const reviewDiscoveryProbability = codeReview.discoveryProbability(
      expectedReviewExposure, reviewOpportunities);

    const reviewNeed = factory.estimateQuestion(Channel.CodeReview, expectedReviewExposure);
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
