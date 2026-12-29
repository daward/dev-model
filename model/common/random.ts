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
  /** Sample an independent Poisson count. */
  poisson(expectedCount: number): number {
    let count = 0;
    while (expectedCount > 0) {
      const a = Math.min(expectedCount, 20);
      const z = Math.exp(-a);
      let k = 0;
      let v = 1;
      while (v > z) {
        v *= this.random();
        k++;
      }
      count += k - 1;
      expectedCount -= a;
    }
    return count;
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
export const seedOf = (seed: number | bigint, multiplier: number, offset: number) =>
  BigInt(seed) * BigInt(multiplier) + BigInt(offset);

/** Sample a Poisson process while retaining the unconsumed expected count. */
export class PoissonProcess {
  private remainingExpectedCount: number;

  constructor(private readonly random: Random) {
    this.remainingExpectedCount = random.exp();
  }

  count(expectedCount: number): number {
    let count = 0;
    while (expectedCount >= this.remainingExpectedCount) {
      expectedCount -= this.remainingExpectedCount;
      count++;
      this.remainingExpectedCount = this.random.exp();
    }
    this.remainingExpectedCount -= expectedCount;
    return count;
  }
}
