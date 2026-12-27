import type {Config, Mark} from './config.js';
import {sum} from './common.js';
import {isExisting, consequenceProbability} from './economics.js';

// CPython Random integer seeding and MT19937 double generation. BigInt keeps
// stream seeds exact even for 48-bit forecast seeds multiplied by constants.
export class Random {
    private mt = new Uint32Array(624);
    private index = 624;
    constructor(seed: number | bigint) {
        let n = BigInt(seed);
        if (n < 0n)
            n = -n;
        const key: number[] = [];
        do {
            key.push(Number(n & 0xffffffffn));
            n >>= 32n;
        } while (n);
        this.mt[0] = 19650218;
        for (let i = 1; i < 624; i++)
            this.mt[i] = (Math.imul(1812433253, this.mt[i - 1] ^ (this.mt[i - 1] >>> 30)) + i) >>> 0;
        let i = 1, j = 0;
        for (let k = Math.max(624, key.length); k; k--) {
            this.mt[i] = ((this.mt[i] ^ Math.imul(this.mt[i - 1] ^ (this.mt[i - 1] >>> 30), 1664525)) + key[j] + j) >>> 0;
            i++;
            j++;
            if (i >= 624) {
                this.mt[0] = this.mt[623];
                i = 1;
            }
            if (j >= key.length)
                j = 0;
        }
        for (let k = 623; k; k--) {
            this.mt[i] = ((this.mt[i] ^ Math.imul(this.mt[i - 1] ^ (this.mt[i - 1] >>> 30), 1566083941)) - i) >>> 0;
            i++;
            if (i >= 624) {
                this.mt[0] = this.mt[623];
                i = 1;
            }
        }
        this.mt[0] = 0x80000000;
    }
    uint() { if (this.index >= 624) {
        for (let i = 0; i < 624; i++) {
            const y = (this.mt[i] & 0x80000000) | (this.mt[(i + 1) % 624] & 0x7fffffff);
            this.mt[i] = (this.mt[(i + 397) % 624] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0)) >>> 0;
        }
        this.index = 0;
    } let y = this.mt[this.index++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18; return y >>> 0; }
    random() { return ((this.uint() >>> 5) * 67108864 + (this.uint() >>> 6)) / 9007199254740992; }
    uniform(a: number, b: number) { return a + (b - a) * this.random(); }
    exp() { return -Math.log(1 - this.random()); }
    below48() { while (true) {
        const low = this.uint(), high = this.uint() >>> 15;
        const v = high * 4294967296 + low;
        if (v < 2 ** 48)
            return v;
    } }
}
export const seedOf = (s: number, m: number, a: number) => BigInt(s) * BigInt(m) + BigInt(a);
export class Streams {
    b: Random;
    d: Random;
    q: Random;
    constructor(seed: number | bigint) { const n = BigInt(seed); this.b = new Random(n * 4n + 1n); this.d = new Random(n * 4n + 2n); this.q = new Random(n * 4n + 3n); }
    poisson(m: number) { let n = 0; while (m > 0) {
        const a = Math.min(m, 20), z = Math.exp(-a);
        let k = 0, v = 1;
        while (v > z) {
            v *= this.d.random();
            k++;
        }
        n += k - 1;
        m -= a;
    } return n; }
}
// Fixed stochastic shape; a single environmental multiplier scales the size of scope changes.
// Preserve the baseline event probabilities and asymmetry between discovery mechanisms.
export function scopeDistribution(p:Config,j:number):number[][] {
 const baseline=j===2?[[.98,0],[.02,1]]:isExisting(j)?[[.75,0],[.05,-2],[.15,2],[.04,10],[.01,40]]:[[.35,0],[.10,-2],[.40,2],[.12,10],[.03,40]];
 return baseline.map(([probability,change])=>[probability,change*p.scope_change_magnitude]);
}
export function prior(p: Config, j: number) { const nd = scopeDistribution(p,j), pr = consequenceProbability(j); const pn = sum(nd.filter(x => x[1] !== 0).map(x => x[0])); return [1 - (1 - pn) * (1 - pr), sum(nd.map(x => x[0] * Math.abs(x[1]))), pr / 2]; }
export function draw(p: Config, j: number, rng: Random): Mark { const nd = scopeDistribution(p,j), pr = consequenceProbability(j); let v = rng.random() * sum(nd.map(x => x[0])), n = nd[nd.length - 1][1]; for (const [w, x] of nd) {
    v -= w;
    if (v < 0) {
        n = x;
        break;
    }
} const r = rng.random() < pr ? rng.uniform(0, 1) : 0; rng.random(); // preserve the random stream previously consumed by resolution difficulty
 return [j, 0, n, r]; }
/** First moments of the same consequence distributions used by draw(). */
export function expectedMark(p:Config,j:number,count:number):Mark {
    const scope=sum(scopeDistribution(p,j).map(([pr,n])=>pr*(p.world_model==='fixed_scope'?Math.abs(n):n)));
    return [j,0,scope*count,consequenceProbability(j)/2*count,count];
}
export class DiscoveryStreams {
    b: Random;
    clocks: Random[];
    marks: Random[];
    left: number[];
    constructor(seed: number) { this.b = new Random(seedOf(seed, 16, 1)); this.clocks = [2, 3, 6, 8, 9].map(j => new Random(seedOf(seed, 16, j))); this.marks = [4, 5, 7, 10, 11].map(j => new Random(seedOf(seed, 16, j))); this.left = this.clocks.map(r => r.exp()); }
    poisson(j: number, m: number) { let n = 0; while (m >= this.left[j]) {
        m -= this.left[j];
        n++;
        this.left[j] = this.clocks[j].exp();
    } this.left[j] -= m; return n; }
    mark(p: Config, j: number) { return draw(p, j, this.marks[j]); }
}
export function buildMultiplier(seed: number, index: number, v: number) { return v ? 1 + v * (2 * new Random(seedOf(seed, 1000003, index * 104729 + 901)).random() - 1) : 1; }
