import type { Config } from './config.js';
import { sum } from './common.js';
import {
  Channel,
  decay,
  detectionCost,
  detectionRate,
  flow,
  ids,
  combined
} from './economics.js';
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
const pairs: [number, number][] = [
  [Channel.ExistingWhat, Channel.ExistingHow],
  [Channel.FutureWhat, Channel.FutureHow]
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

/** Allocate the residual hazard across a confidence pair, not a fixed half per channel.
 * For estimated before/after times, the variable investigation cost is logarithmic
 * in final hazard above its decay floor. Equal marginal investigation costs give
 * the interior allocation; either channel may instead be left untouched to avoid
 * its setup cost. Re-evaluate after the order's elapsed times change. */
function pairTargets(
  conditions: ReleaseConditions,
  timing: { before: number[]; after: number[] },
  [channel, otherChannel]: [number, number]
): number[] | null {
  const {
    configuration,
    detectionSizes,
    hiddenNeeds,
    decayRates,
    detectionRates,
    confidenceHazardLimit
  } = conditions;
  const { before, after } = timing;
  const upper = [channel, otherChannel].map(i => hiddenNeeds[i] + decayRates[i] * (before[i] + after[i]));
  const floor = [channel, otherChannel].map(i => (detectionRates[i] > 0
    ? decayRates[i] / detectionRates[i]
    : Infinity)
    + decayRates[i] * after[i]);
  if (upper[0] + upper[1] <= confidenceHazardLimit) {
    return upper;
  }
  const effort = (i: number, target: number) => accept(
    configuration,
    detectionSizes[i],
    hiddenNeeds[i] + decayRates[i] * before[i],
    i,
    target - decayRates[i] * after[i]
  );
  const spare = confidenceHazardLimit - floor[0] - floor[1];
  const candidates: number[][] = [
    [confidenceHazardLimit - upper[1], upper[1]],
    [upper[0], confidenceHazardLimit - upper[0]]
  ];
  if (spare > 0) {
    const target = Math.min(
      upper[0],
      Math.max(
        confidenceHazardLimit - upper[1],
        floor[0]
        + spare * detectionRates[otherChannel]
        / (detectionRates[channel] + detectionRates[otherChannel])
      )
    );
    candidates.push([target, confidenceHazardLimit - target]);
  }
  let best: number[] | null = null;
  let bestCost = Infinity;
  for (const targets of candidates) {
    if (targets.some(v => v < 0)) {
      continue;
    }
    const cost = effort(channel, targets[0]) + effort(otherChannel, targets[1]);
    if (cost < bestCost) {
      best = targets;
      bestCost = cost;
    }
  }
  return best;
}
// Retain the existing one-pass order search. Its target is the actual combined
// confidence requirement in each pair; subsequent decay is included in the
// predicted targets. Replan after discoveries rather than committing to a plan.
export function acceptancePlan(
  configuration: Config,
  detectionSizes: number[],
  hiddenNeeds: number[]
): number[][] | null {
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
  let bestPlan: number[][] | null = null;
  let bestCost = Infinity;
  for (const order of orders) {
    const times = planOrder(conditions, order);
    if (!times || sum(times) >= bestCost) {
      continue;
    }
    if (meetsReleaseConfidence(conditions, order, times)) {
      bestCost = sum(times);
      bestPlan = order.map((channel, i) => [channel, times[i]]).filter(x => x[1] > 0);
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
    for (const [channel, otherChannel] of pairs) {
      const effort = pairTargets(
        conditions,
        { before, after },
        [channel, otherChannel]
      );
      if (!effort) {
        return null;
      }
      targets[channel] = effort[0];
      targets[otherChannel] = effort[1];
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
    for (const otherChannel of ids) {
      projectedHiddenNeeds[otherChannel] = otherChannel === channel ? flow(
        projectedHiddenNeeds[otherChannel]
        + decayRates[otherChannel] * setupCost,
        decayRates[otherChannel],
        detectionRates[otherChannel],
        effort - setupCost
      )[0] : projectedHiddenNeeds[otherChannel]
      + decayRates[otherChannel] * effort;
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
  let best = [ids[0], 0];
  let score = -Infinity;
  for (const channel of ids) {
    const otherChannel = channel < 3 ? channel + 3 : channel - 3;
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
      confidenceHazardLimit - hiddenNeeds[otherChannel]
    );
    const activeEffort = Number.isFinite(target) && target > setupCost
      ? target - setupCost
      : 1 / rate;
    const next = hiddenNeeds.map((h, i) => i === channel
      ? flow(
        h + decayRates[i] * setupCost,
        decayRates[i],
        rate,
        activeEffort
      )[0]
      : h + decayRates[i] * (setupCost + activeEffort));
    const value = (initial - deficit(next)) / (setupCost + activeEffort);
    if (value > score) {
      best = [channel, activeEffort];
      score = value;
    }
  }
  if (!Number.isFinite(score)) {
    throw Error('resource limit');
  }
  return best;
}
