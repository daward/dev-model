import {sum} from '../common/utils.js';
import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord} from '../common/channels.js';
import type {ChannelValues, ReleaseDetection} from '../common/types.js';
import type {DetectionChannel} from './channel.js';
import type {DetectionProjection} from './projection.js';

const confidenceChannelPairs = [
  {whatChannel: Channel.ExistingWhat, howChannel: Channel.ExistingHow},
  {whatChannel: Channel.FutureWhat, howChannel: Channel.FutureHow},
];
const permutations = (channels: readonly Channel[]): Channel[][] => channels.length
  ? channels.flatMap(channel => permutations(channels.filter(k => k !== channel)).map(t => [channel, ...t]))
  : [[]];
const orders = permutations(detectionChannels);
const pairs: Record<Exclude<Channel, typeof Channel.CodeReview>, Channel> = {
  [Channel.ExistingWhat]: Channel.ExistingHow,
  [Channel.ExistingHow]: Channel.ExistingWhat,
  [Channel.FutureWhat]: Channel.FutureHow,
  [Channel.FutureHow]: Channel.FutureWhat,
};

interface ReleaseConditions {
  detections: Readonly<ChannelValues<DetectionProjection>>;
  hiddenNeeds: Readonly<ChannelValues<number>>;
  confidenceHazardLimit: number;
}

interface DetectionTiming {
  before: ChannelValues<number>;
  after: ChannelValues<number>;
}

interface HiddenNeedTargets {
  what: number;
  how: number;
}

/** Balance the marginal investigation costs of what and how, including
 * decay before and after each detection and the cost of starting it.
 */
function pairTargets(
  conditions: ReleaseConditions,
  timing: DetectionTiming,
  whatChannel: Channel,
  howChannel: Channel,
): HiddenNeedTargets | null {
  const {
    detections, hiddenNeeds, confidenceHazardLimit,
  } = conditions;
  const {before, after} = timing;
  const upper = (channel: Channel) => detections[channel].hiddenNeedsAfterWaiting(
    hiddenNeeds[channel], before[channel] + after[channel]);
  const floor = (channel: Channel) => detections[channel].hiddenNeedsAfterWaiting(
    detections[channel].minimumHiddenNeeds(), after[channel]);
  const whatUpper = upper(whatChannel);
  const howUpper = upper(howChannel);
  if (whatUpper + howUpper <= confidenceHazardLimit) {
    return {what: whatUpper, how: howUpper};
  }

  const effort = (channel: Channel, target: number) =>
    detections[channel].effortToReach(
      detections[channel].hiddenNeedsAfterWaiting(hiddenNeeds[channel], before[channel]),
      target - detections[channel].hiddenNeedsAfterWaiting(0, after[channel]),
    );
  const whatFloor = floor(whatChannel);
  const spare = confidenceHazardLimit - whatFloor - floor(howChannel);
  const candidates = [
    {what: confidenceHazardLimit - howUpper, how: howUpper},
    {what: whatUpper, how: confidenceHazardLimit - whatUpper},
  ];
  if (spare > 0) {
    const what = Math.min(
      whatUpper,
      Math.max(
        confidenceHazardLimit - howUpper,
        whatFloor + detections[whatChannel].balancedShare(
          detections[howChannel], spare),
      ),
    );
    candidates.push({what, how: confidenceHazardLimit - what});
  }

  let bestTargets: HiddenNeedTargets | null = null;
  let bestCost = Infinity;
  for (const targets of candidates) {
    if (targets.what < 0 || targets.how < 0) {
      continue;
    }
    const cost = effort(whatChannel, targets.what) +
      effort(howChannel, targets.how);
    if (cost < bestCost) {
      bestTargets = targets;
      bestCost = cost;
    }
  }
  return bestTargets;
}
interface DetectionCost {
  channel: Channel;
  totalCost: number;
}

// Retain the existing one-pass order search. Its target is the actual combined
// confidence requirement in each pair; subsequent decay is included in the
// predicted targets. Replan after discoveries rather than committing to a plan.
export function acceptancePlan(
  detections: Readonly<ChannelValues<DetectionProjection>>,
  hiddenNeeds: Readonly<ChannelValues<number>>,
  confidence: number,
): DetectionCost[] | null {
  const conditions: ReleaseConditions = {
    detections,
    hiddenNeeds,
    confidenceHazardLimit: -Math.log(confidence),
  };
  let bestPlan: DetectionCost[] | null = null;
  let bestCost = Infinity;
  for (const order of orders) {
    const times = planOrder(conditions, order);
    if (!times || sum(times) >= bestCost) {
      continue;
    }
    if (meetsReleaseConfidence(conditions, order, times)) {
      bestCost = sum(times);
      bestPlan = order.map((channel, i) => ({channel, totalCost: times[i]}))
        .filter(detection => detection.totalCost > 0);
    }
  }
  return bestPlan;
}

function planOrder(
  conditions: ReleaseConditions,
  order: Channel[]
): number[] | null {
  const {detections, hiddenNeeds} = conditions;
  const times = order.map(() => 0);
  for (let iter = 0; iter < 20; iter++) {
    const prev = times.slice();
    const before = channelRecord(() => 0);
    const after = channelRecord(() => 0);
    const targets = channelRecord(() => 0);
    let elapsed = 0;
    for (let i = 0; i < order.length; i++) {
      const channel = order[i];
      before[channel] = elapsed;
      elapsed += prev[i];
      after[channel] = sum(prev.slice(i + 1));
    }
    for (const {whatChannel, howChannel} of confidenceChannelPairs) {
      const pairTarget = pairTargets(conditions, {before, after},
        whatChannel, howChannel);
      if (!pairTarget) {
        return null;
      }
      targets[whatChannel] = pairTarget.what;
      targets[howChannel] = pairTarget.how;
    }
    elapsed = 0;
    for (let i = 0; i < order.length; i++) {
      const channel = order[i];
      const detection = detections[channel];
      times[i] = detection.effortToReach(
        detection.hiddenNeedsAfterWaiting(hiddenNeeds[channel], elapsed),
        targets[channel] - detection.hiddenNeedsAfterWaiting(0, after[channel]),
      );
      if (!Number.isFinite(times[i])) {
        return null;
      }
      elapsed += times[i];
    }
    if (Math.max(...times.map((t, i) => Math.abs(t - prev[i]))) < 1e-8) {
      break;
    }
  }
  return times;
}

function meetsReleaseConfidence(
  conditions: ReleaseConditions, order: Channel[], times: number[]
): boolean {
  const {
    detections,
    hiddenNeeds,
    confidenceHazardLimit
  } = conditions;
  const projectedHiddenNeeds = {...hiddenNeeds};
  for (let i = 0; i < order.length; i++) {
    const channel = order[i];
    const effort = times[i];
    if (effort === 0) {
      continue;
    }
    const setupCost = detections[channel].setupCost;
    for (const projectedChannel of detectionChannels) {
      const hidden = projectedHiddenNeeds[projectedChannel];
      const detection = detections[projectedChannel];
      projectedHiddenNeeds[projectedChannel] = projectedChannel === channel
        ? detection.project(
          detection.hiddenNeedsAfterWaiting(hidden, setupCost), effort - setupCost,
        ).remainingHiddenNeeds
        : detection.hiddenNeedsAfterWaiting(hidden, effort);
    }
  }
  return Math.max(
    projectedHiddenNeeds[Channel.ExistingWhat]
      + projectedHiddenNeeds[Channel.ExistingHow],
    projectedHiddenNeeds[Channel.FutureWhat]
      + projectedHiddenNeeds[Channel.FutureHow]
  ) <= confidenceHazardLimit + 1e-10;
}
/** If no one-pass plan meets the target, choose a useful incremental detection
 * from the actual confidence deficits, including decay during its setup/work. */
function acceptanceIncrement(
  detections: Readonly<ChannelValues<DetectionProjection>>,
  hiddenNeeds: Readonly<ChannelValues<number>>,
  confidence: number,
): ReleaseDetection {
  const confidenceHazardLimit = -Math.log(confidence);
  const deficit = (h: Readonly<ChannelValues<number>>) => Math.max(
    0, h[Channel.ExistingWhat] + h[Channel.ExistingHow] - confidenceHazardLimit,
  ) + Math.max(
    0, h[Channel.FutureWhat] + h[Channel.FutureHow] - confidenceHazardLimit,
  );
  const initial = deficit(hiddenNeeds);
  let best: ReleaseDetection = {channel: Channel.ExistingWhat, activeEffort: 0};
  let score = -Infinity;
  for (const channel of detectionChannels) {
    const pairedChannel = pairs[channel];
    const detection = detections[channel];
    const setupCost = detection.setupCost;
    if (!detection.possible) {
      continue;
    }
    const activeEffort = detection.incrementalEffort(
      hiddenNeeds[channel], confidenceHazardLimit - hiddenNeeds[pairedChannel]);
    const next = channelRecord(projectedChannel => {
      const hidden = hiddenNeeds[projectedChannel];
      const projected = detections[projectedChannel];
      if (projectedChannel !== channel) {
        return projected.hiddenNeedsAfterWaiting(hidden, setupCost + activeEffort);
      }
      return projected.project(
        projected.hiddenNeedsAfterWaiting(hidden, setupCost), activeEffort).remainingHiddenNeeds;
    });
    const value = (initial - deficit(next)) / (setupCost + activeEffort);
    if (value > score) {
      best = {channel, activeEffort};
      score = value;
    }
  }
  if (!Number.isFinite(score)) {
    throw Error('resource limit');
  }
  return best;
}

/** Select detection effort against the current state of the channels. */
export function planReleaseDetection(
  scopedChannels: Readonly<ChannelValues<{channel: DetectionChannel; scope: number}>>,
  confidence: number,
): ReleaseDetection[] {
  const projections = channelRecord(id => {
    const {channel, scope} = scopedChannels[id];
    return channel.projection(scope);
  });
  const hiddenNeeds = channelRecord(id => scopedChannels[id].channel.expectedHiddenNeeds);
  const plan = acceptancePlan(projections, hiddenNeeds, confidence);
  return plan?.length
      ? plan.map(({channel, totalCost}) => ({
        channel,
        activeEffort: totalCost - projections[channel].setupCost,
      }))
      : [acceptanceIncrement(projections, hiddenNeeds, confidence)];
}
