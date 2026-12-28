import type { Config, AlignmentNeed } from './config.js';
import { sum } from './common.js';
import { Channel, consequenceProbability } from './economics.js';
// CPython Random integer seeding and MT19937 double generation. BigInt keeps
// stream seeds exact even for 48-bit forecast seeds multiplied by constants.
export class Random {
  private mt = new Uint32Array(624);
  private index = 624;
  constructor(seed: number | bigint) {
    let n = BigInt(seed);
    if (n < 0n) {
      n = -n;
    }
    const key: number[] = [];
    do {
      key.push(Number(n & 0xffffffffn));
      n >>= 32n;
    } while (n);
    this.mt[0] = 19650218;
    for (let i = 1; i < 624; i++) {
      this.mt[i] = (Math.imul(
        1812433253,
        this.mt[i - 1] ^ (this.mt[i - 1] >>> 30)
      )
        + i) >>> 0;
    }
    let i = 1;
    let channel = 0;
    for (let k = Math.max(624, key.length); k; k--) {
      this.mt[i] = ((this.mt[i] ^ Math.imul(this.mt[i - 1] ^ (this.mt[i - 1] >>> 30), 1664525))
        + key[channel]
        + channel) >>> 0;
      i++;
      channel++;
      if (i >= 624) {
        this.mt[0] = this.mt[623];
        i = 1;
      }
      if (channel >= key.length) {
        channel = 0;
      }
    }
    for (let k = 623; k; k--) {
      this.mt[i] = ((this.mt[i] ^ Math.imul(
        this.mt[i - 1] ^ (this.mt[i - 1] >>> 30),
        1566083941
      ))
        - i) >>> 0;
      i++;
      if (i >= 624) {
        this.mt[0] = this.mt[623];
        i = 1;
      }
    }
    this.mt[0] = 0x80000000;
  }
  uint() {
    if (this.index >= 624) {
      for (let i = 0; i < 624; i++) {
        const y = (this.mt[i] & 0x80000000) | (this.mt[(i + 1) % 624] & 0x7fffffff);
        this.mt[i] = (this.mt[(i + 397) % 624] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0)) >>> 0;
      }
      this.index = 0;
    }
    let y = this.mt[this.index++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }
  random() {
    return ((this.uint() >>> 5) * 67108864 + (this.uint() >>> 6))
      / 9007199254740992;
  }
  uniform(a: number, b: number) {
    return a + (b - a) * this.random();
  }
  exp() {
    return -Math.log(1 - this.random());
  }
  below48() {
    while (true) {
      const low = this.uint();
      const high = this.uint() >>> 15;
      const v = high * 4294967296 + low;
      if (v < 2 ** 48) {
        return v;
      }
    }
  }
}
export const seedOf = (seed: number, multiplier: number, offset: number) => BigInt(seed) * BigInt(multiplier) + BigInt(offset);
export class Streams {
  b: Random;
  d: Random;
  q: Random;
  constructor(seed: number | bigint) {
    const n = BigInt(seed);
    this.b = new Random(n * 4n + 1n);
    this.d = new Random(n * 4n + 2n);
    this.q = new Random(n * 4n + 3n);
  }
  poisson(expectedCount: number) {
    let count = 0;
    while (expectedCount > 0) {
      const a = Math.min(expectedCount, 20);
      const z = Math.exp(-a);
      let k = 0;
      let v = 1;
      while (v > z) {
        v *= this.d.random();
        k++;
      }
      count += k - 1;
      expectedCount -= a;
    }
    return count;
  }
}
// Fixed stochastic shape; a single environmental multiplier scales the size of scope changes.
// Use the equal-weight mean of the old existing/future distributions: building
// transfers the same hidden problem, not a different distribution of scope changes.
// Code-review discoveries remain distinct.
interface ScopeChange {
  probability: number;
  scopeCorrection: number;
}

export function scopeDistribution(
  configuration: Config,
  channel: number,
): ScopeChange[] {
  const baseline = channel === Channel.CodeReview
    ? [
      {probability: .98, scopeCorrection: 0},
      {probability: .02, scopeCorrection: 1},
    ]
    : [
      {probability: .55, scopeCorrection: 0},
      {probability: .075, scopeCorrection: -2},
      {probability: .275, scopeCorrection: 2},
      {probability: .08, scopeCorrection: 10},
      {probability: .02, scopeCorrection: 40},
    ];
  return baseline.map(({probability, scopeCorrection}) => ({
    probability,
    scopeCorrection: scopeCorrection * configuration.scope_change_magnitude,
  }));
}
// Consequence probability describes marks, not the frequency of discovery.
export function prior(
  configuration: Config,
  channel: number,
): [consequenceProbability: number, meanAbsoluteScopeChange: number, meanSeverity: number] {
  const scopeChanges = scopeDistribution(configuration, channel);
  const invalidationProbability = consequenceProbability(channel);
  const scopeChangeProbability = sum(scopeChanges.filter(change => change.scopeCorrection !== 0)
    .map(change => change.probability));
  return [
    1 - (1 - scopeChangeProbability) * (1 - invalidationProbability),
    sum(scopeChanges.map(change => change.probability * Math.abs(change.scopeCorrection))),
    invalidationProbability / 2
  ];
}
export function draw(
  configuration: Config,
  channel: number,
  rng: Random
): AlignmentNeed {
  const scopeChanges = scopeDistribution(configuration, channel);
  const invalidationProbability = consequenceProbability(channel);
  let drawPosition = rng.random() * sum(scopeChanges.map(change => change.probability));
  let scopeCorrection = scopeChanges[scopeChanges.length - 1].scopeCorrection;
  for (const {probability, scopeCorrection: change} of scopeChanges) {
    drawPosition -= probability;
    if (drawPosition < 0) {
      scopeCorrection = change;
      break;
    }
  }
  const severity = rng.random() < invalidationProbability
    ? rng.uniform(0, 1)
    : 0;
  rng.random(); // preserve the random stream previously consumed by resolution difficulty
  return {channel, resolutionWork: 0, scopeCorrection, severity};
}
export class DiscoveryStreams {
  b: Random;
  clocks: Random[];
  marks: Random[];
  left: number[];
  constructor(seed: number) {
    this.b = new Random(seedOf(seed, 16, 1));
    this.clocks = [2, 3, 6, 8, 9].map(channel => new Random(seedOf(seed, 16, channel)));
    this.marks = [4, 5, 7, 10, 11].map(channel => new Random(seedOf(seed, 16, channel)));
    this.left = this.clocks.map(r => r.exp());
  }
  poisson(channel: number, expectedCount: number) {
    let count = 0;
    while (expectedCount >= this.left[channel]) {
      expectedCount -= this.left[channel];
      count++;
      this.left[channel] = this.clocks[channel].exp();
    }
    this.left[channel] -= expectedCount;
    return count;
  }
  mark(configuration: Config, channel: number) {
    return draw(configuration, channel, this.marks[channel]);
  }
}
export function buildMultiplier(seed: number, index: number, v: number) {
  return v
    ? 1
    + v
    * (2
      * new Random(seedOf(seed, 1000003, index * 104729 + 901)).random()
      - 1)
    : 1;
}
