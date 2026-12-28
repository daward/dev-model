import type { Config } from './config.js';
import { sum } from './common.js';
import {
  decay,
  detectionCost,
  detectionRate,
  flow,
  combined
} from './detection/index.js';
import {Channel, ids} from './channels.js';
export function accept(
  configuration: Config,
  detectionSize: number,
  hiddenNeeds: number,
  channel: number,
  goal = -Math.log(configuration.CG)
) {
  if (hiddenNeeds <= goal + 1e-12) {
    return 0;
  }
  if (detectionSize <= 0 || detectionRate(configuration, channel) <= 0) {
    return Infinity;
  }
  const rate = detectionRate(configuration, channel) / detectionSize;
  const decayFloor = decay(configuration)[channel] / configuration.R / rate;
  if (decayFloor >= goal) {
    return Infinity;
  }
  return detectionCost(configuration, channel)
    + Math.log((hiddenNeeds
      + decay(configuration)[channel]
      * detectionCost(configuration, channel)
      / configuration.R
      - decayFloor)
      / (goal - decayFloor))
    / rate
    + 1e-8;
}
const confidenceChannelPairs = [
  {whatChannel: Channel.ExistingWhat, howChannel: Channel.ExistingHow},
  {whatChannel: Channel.FutureWhat, howChannel: Channel.FutureHow},
];
const permutations = (channels: number[]): number[][] => channels.length
  ? channels.flatMap(channel => permutations(channels.filter(k => k !== channel)).map(t => [channel, ...t]))
  : [[]];
const orders = permutations(ids);
interface ReleaseConditions {
  configuration: Config;
  detectionSizes: number[];
  hiddenNeeds: number[];
  decayRates: number[];
  detectionRates: number[];
  confidenceHazardLimit: number;
}

interface DetectionTiming {
  before: number[];
  after: number[];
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
  whatChannel: number,
  howChannel: number,
): HiddenNeedTargets | null {
  const {
    configuration, detectionSizes, hiddenNeeds, decayRates,
    detectionRates, confidenceHazardLimit,
  } = conditions;
  const {before, after} = timing;
  const upper = (channel: number) =>
    hiddenNeeds[channel] + decayRates[channel] *
      (before[channel] + after[channel]);
  const floor = (channel: number) =>
    (detectionRates[channel] > 0
      ? decayRates[channel] / detectionRates[channel]
      : Infinity) + decayRates[channel] * after[channel];
  const whatUpper = upper(whatChannel);
  const howUpper = upper(howChannel);
  if (whatUpper + howUpper <= confidenceHazardLimit) {
    return {what: whatUpper, how: howUpper};
  }

  const effort = (channel: number, target: number) => accept(
    configuration,
    detectionSizes[channel],
    hiddenNeeds[channel] + decayRates[channel] * before[channel],
    channel,
    target - decayRates[channel] * after[channel],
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
        whatFloor + spare * detectionRates[howChannel] /
          (detectionRates[whatChannel] + detectionRates[howChannel]),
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
interface ReleaseDetection {
  channel: number;
  totalCost: number;
}

// Retain the existing one-pass order search. Its target is the actual combined
// confidence requirement in each pair; subsequent decay is included in the
// predicted targets. Replan after discoveries rather than committing to a plan.
export function acceptancePlan(
  configuration: Config,
  detectionSizes: number[],
  hiddenNeeds: number[]
): ReleaseDetection[] | null {
  const confidenceHazardLimit = -Math.log(configuration.CG);
  const decayRates = decay(configuration).map(d => d / configuration.R);
  const detectionRates = detectionSizes.map((s, channel) => detectionRate(configuration, channel) / s);
  const conditions = {
    configuration,
    detectionSizes,
    hiddenNeeds,
    decayRates,
    detectionRates,
    confidenceHazardLimit
  };
  let bestPlan: ReleaseDetection[] | null = null;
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
  order: number[]
): number[] | null {
  const { configuration, detectionSizes, hiddenNeeds, decayRates } = conditions;
  const times = order.map(() => 0);
  for (let iter = 0; iter < 20; iter++) {
    const prev = times.slice();
    const before = Array(5).fill(0);
    const after = Array(5).fill(0);
    const targets = Array(5).fill(0);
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
      times[i] = accept(
        configuration,
        detectionSizes[channel],
        hiddenNeeds[channel] + decayRates[channel] * elapsed,
        channel,
        targets[channel] - decayRates[channel] * after[channel]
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
  conditions: ReleaseConditions, order: number[], times: number[]
): boolean {
  const {
    configuration,
    hiddenNeeds,
    decayRates,
    detectionRates,
    confidenceHazardLimit
  } = conditions;
  const projectedHiddenNeeds = hiddenNeeds.slice();
  for (let i = 0; i < order.length; i++) {
    const channel = order[i];
    const effort = times[i];
    if (effort === 0) {
      continue;
    }
    const setupCost = detectionCost(configuration, channel);
    for (const projectedChannel of ids) {
      const hidden = projectedHiddenNeeds[projectedChannel];
      const decayRate = decayRates[projectedChannel];
      if (projectedChannel === channel) {
        const [remainingHiddenNeeds] = flow(
          hidden + decayRate * setupCost,
          decayRate,
          detectionRates[projectedChannel],
          effort - setupCost,
        );
        projectedHiddenNeeds[projectedChannel] = remainingHiddenNeeds;
      } else {
        projectedHiddenNeeds[projectedChannel] = hidden + decayRate * effort;
      }
    }
  }
  return Math.max(
    combined(projectedHiddenNeeds, 0),
    combined(projectedHiddenNeeds, 1)
  ) <= confidenceHazardLimit + 1e-10;
}
/** If no one-pass plan meets the target, choose a useful incremental examination
 * from the actual confidence deficits, including decay during its setup/work. */
export function acceptanceIncrement(
  configuration: Config,
  detectionSizes: number[],
  hiddenNeeds: number[]
) {
  const confidenceHazardLimit = -Math.log(configuration.CG);
  const decayRates = decay(configuration).map(d => d / configuration.R);
  const deficit = (h: number[]) => Math.max(0, combined(h, 0) - confidenceHazardLimit)
    + Math.max(0, combined(h, 1) - confidenceHazardLimit);
  const initial = deficit(hiddenNeeds);
  let best = {channel: ids[0], activeEffort: 0};
  let score = -Infinity;
  for (const channel of ids) {
    const pairedChannel = channel < 3 ? channel + 3 : channel - 3;
    const rate = detectionRate(configuration, channel) / detectionSizes[channel];
    const setupCost = detectionCost(configuration, channel);
    if (!(rate > 0)) {
      continue;
    }
    const target = accept(
      configuration,
      detectionSizes[channel],
      hiddenNeeds[channel],
      channel,
      confidenceHazardLimit - hiddenNeeds[pairedChannel]
    );
    const activeEffort = Number.isFinite(target) && target > setupCost
      ? target - setupCost
      : 1 / rate;
    const next = hiddenNeeds.map((hidden, projectedChannel) => {
      const decayRate = decayRates[projectedChannel];
      if (projectedChannel !== channel) {
        return hidden + decayRate * (setupCost + activeEffort);
      }
      const [remainingHiddenNeeds] = flow(
        hidden + decayRate * setupCost, decayRate, rate, activeEffort,
      );
      return remainingHiddenNeeds;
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
