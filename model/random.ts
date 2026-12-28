import {Channel, channelRecord} from './types.js';
import type {ChannelValues} from './types.js';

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
interface DiscoveryStream {
  readonly clock: Random;
  readonly mark: Random;
  remaining: number;
}

/** Independent streams, retaining the original seeded draws for each channel. */
export class DiscoveryStreams {
  readonly feedback: Random;
  private readonly streams: ChannelValues<DiscoveryStream>;

  constructor(seed: number) {
    // These offsets identify independent random streams, not channel indices.
    const offsets = {
      [Channel.ExistingWhat]: {clock: 2, mark: 4},
      [Channel.FutureWhat]: {clock: 3, mark: 5},
      [Channel.CodeReview]: {clock: 6, mark: 7},
      [Channel.ExistingHow]: {clock: 8, mark: 10},
      [Channel.FutureHow]: {clock: 9, mark: 11},
    };
    this.feedback = new Random(seedOf(seed, 16, 1));
    this.streams = channelRecord(channel => {
      const {clock, mark} = offsets[channel];
      const clockStream = new Random(seedOf(seed, 16, clock));
      return {
        clock: clockStream,
        mark: new Random(seedOf(seed, 16, mark)),
        remaining: clockStream.exp(),
      };
    });
  }

  poisson(channel: Channel, expectedCount: number): number {
    const stream = this.streams[channel];
    let count = 0;
    while (expectedCount >= stream.remaining) {
      expectedCount -= stream.remaining;
      count++;
      stream.remaining = stream.clock.exp();
    }
    stream.remaining -= expectedCount;
    return count;
  }

  mark(channel: Channel): Random {
    return this.streams[channel].mark;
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
