import {sum} from './common.js';
import {Channel, ids} from './channels.js';
import type {Examination} from './detection/examination.js';

const confidenceChannelPairs = [
  {whatChannel: Channel.ExistingWhat, howChannel: Channel.ExistingHow},
  {whatChannel: Channel.FutureWhat, howChannel: Channel.FutureHow},
];
const permutations = (channels: number[]): number[][] => channels.length
  ? channels.flatMap(channel => permutations(channels.filter(k => k !== channel)).map(t => [channel, ...t]))
  : [[]];
const orders = permutations(ids);
const pairs: Record<number, number> = {
  [Channel.ExistingWhat]: Channel.ExistingHow,
  [Channel.ExistingHow]: Channel.ExistingWhat,
  [Channel.FutureWhat]: Channel.FutureHow,
  [Channel.FutureHow]: Channel.FutureWhat,
};

interface ReleaseConditions {
  examinations: readonly Examination[];
  hiddenNeeds: number[];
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
    examinations, hiddenNeeds, confidenceHazardLimit,
  } = conditions;
  const {before, after} = timing;
  const upper = (channel: number) => examinations[channel].afterWaiting(
    hiddenNeeds[channel], before[channel] + after[channel]);
  const floor = (channel: number) => examinations[channel].afterWaiting(
    examinations[channel].minimumRemaining(), after[channel]);
  const whatUpper = upper(whatChannel);
  const howUpper = upper(howChannel);
  if (whatUpper + howUpper <= confidenceHazardLimit) {
    return {what: whatUpper, how: howUpper};
  }

  const effort = (channel: number, target: number) =>
    examinations[channel].effortToReach(
      examinations[channel].afterWaiting(hiddenNeeds[channel], before[channel]),
      target - examinations[channel].afterWaiting(0, after[channel]),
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
        whatFloor + examinations[whatChannel].balancedShare(
          examinations[howChannel], spare),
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
  examinations: readonly Examination[],
  hiddenNeeds: number[],
  confidence: number,
): ReleaseDetection[] | null {
  const conditions: ReleaseConditions = {
    examinations,
    hiddenNeeds,
    confidenceHazardLimit: -Math.log(confidence),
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
  const {examinations, hiddenNeeds} = conditions;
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
      const examination = examinations[channel];
      times[i] = examination.effortToReach(
        examination.afterWaiting(hiddenNeeds[channel], elapsed),
        targets[channel] - examination.afterWaiting(0, after[channel]),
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
    examinations,
    hiddenNeeds,
    confidenceHazardLimit
  } = conditions;
  const projectedHiddenNeeds = hiddenNeeds.slice();
  for (let i = 0; i < order.length; i++) {
    const channel = order[i];
    const effort = times[i];
    if (effort === 0) {
      continue;
    }
    const setupCost = examinations[channel].setupCost;
    for (const projectedChannel of ids) {
      const hidden = projectedHiddenNeeds[projectedChannel];
      const examination = examinations[projectedChannel];
      projectedHiddenNeeds[projectedChannel] = projectedChannel === channel
        ? examination.project(
          examination.afterWaiting(hidden, setupCost), effort - setupCost,
        ).remaining
        : examination.afterWaiting(hidden, effort);
    }
  }
  return Math.max(
    projectedHiddenNeeds[Channel.ExistingWhat]
      + projectedHiddenNeeds[Channel.ExistingHow],
    projectedHiddenNeeds[Channel.FutureWhat]
      + projectedHiddenNeeds[Channel.FutureHow]
  ) <= confidenceHazardLimit + 1e-10;
}
/** If no one-pass plan meets the target, choose a useful incremental examination
 * from the actual confidence deficits, including decay during its setup/work. */
export function acceptanceIncrement(
  examinations: readonly Examination[],
  hiddenNeeds: number[],
  confidence: number,
): {channel: number; activeEffort: number} {
  const confidenceHazardLimit = -Math.log(confidence);
  const deficit = (h: number[]) => Math.max(
    0, h[Channel.ExistingWhat] + h[Channel.ExistingHow] - confidenceHazardLimit,
  ) + Math.max(
    0, h[Channel.FutureWhat] + h[Channel.FutureHow] - confidenceHazardLimit,
  );
  const initial = deficit(hiddenNeeds);
  let best = {channel: ids[0], activeEffort: 0};
  let score = -Infinity;
  for (const channel of ids) {
    const pairedChannel = pairs[channel];
    const examination = examinations[channel];
    const setupCost = examination.setupCost;
    if (!examination.possible) {
      continue;
    }
    const activeEffort = examination.incrementalEffort(
      hiddenNeeds[channel], confidenceHazardLimit - hiddenNeeds[pairedChannel]);
    const next = hiddenNeeds.map((hidden, projectedChannel) => {
      const projected = examinations[projectedChannel];
      if (projectedChannel !== channel) {
        return projected.afterWaiting(hidden, setupCost + activeEffort);
      }
      return projected.project(
        projected.afterWaiting(hidden, setupCost), activeEffort).remaining;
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
