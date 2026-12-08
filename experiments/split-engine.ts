/** Continuous Alignment v0.14; pooled-resource engine, no runtime dependencies. */
export type Policy = 'legacy' | 'efficiency' | 'net_value' | 'exposure' | 'resolution_first' | 'consequence_first';
export type Mark = [
    channel: number,
    cost: number,
    scope: number,
    invalidation: number
];
export interface Config {
    T0: number;
    R: number;
    tG: number | null;
    I0: number;
    CI0: number | null;
    CF0: number | null;
    CG: number;
    kB: number;
    kD: number;
    kR: number;
    betaB: number;
    fD: number;
    fR: number;
    decay_external_I: number;
    decay_internal_I: number;
    decay_external_F: number;
    decay_internal_F: number;
    thetaI: number;
    thetaF: number;
    thetaR: number;
    density: number;
    nI: number[][];
    nF: number[][];
    rI: number[];
    rF: number[];
    c_range: number[];
    decision_policy: Policy;
    valuation_basis: 'W' | 'T';
    release_rule: 'strict' | 'permissive';
    story_size: number;
    build_variability: number;
}
export const defaults: Config = { T0: 200, R: 10, tG: 30, I0: 0, CI0: null, CF0: null, CG: .9, kB: 1, kD: 50, kR: 1, betaB: .05, fD: 4, fR: .25, decay_external_I: .015, decay_internal_I: .001, decay_external_F: .015, decay_internal_F: .001, thetaI: 1, thetaF: 1, thetaR: .25, density: .025, nI: [[.75, 0], [.05, -2], [.15, 2], [.04, 10], [.01, 40]], nF: [[.35, 0], [.10, -2], [.40, 2], [.12, 10], [.03, 40]], rI: [.65, 0, .10], rF: [.25, 0, .10], c_range: [.5, 1.5], decision_policy: 'legacy', valuation_basis: 'T', release_rule: 'permissive', story_size: 10, build_variability: 0 };
export const config = (overrides: Partial<Config> = {}): Config => ({ ...defaults, ...overrides });
const check = (condition: boolean, msg = 'invariant failed') => { if (!condition)
    throw Error(msg); };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const decay = (p: Config) => [p.decay_external_I + p.decay_internal_I * p.R, p.decay_external_F + p.decay_internal_F * p.R];
// CPython Random integer seeding and MT19937 double generation. BigInt keeps
// stream seeds exact even for 48-bit forecast seeds multiplied by constants.
class Random {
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
const seedOf = (s: number, m: number, a: number) => BigInt(s) * BigInt(m) + BigInt(a);
class Streams {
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
export function prior(p: Config, j: number) { const nd = j === 0 ? p.nI : p.nF, rd = j === 0 ? p.rI : p.rF; const pr = rd[2] > 0 ? rd[0] : 0, pn = sum(nd.filter(x => x[1] !== 0).map(x => x[0])); return [1 - (1 - pn) * (1 - pr), sum(nd.map(x => x[0] * Math.abs(x[1]))), pr * (rd[1] + rd[2]) / 2]; }
function draw(p: Config, j: number, rng: Random): Mark { const nd = j === 0 ? p.nI : p.nF, rd = j === 0 ? p.rI : p.rF; let v = rng.random() * sum(nd.map(x => x[0])), n = nd[nd.length - 1][1]; for (const [w, x] of nd) {
    v -= w;
    if (v < 0) {
        n = x;
        break;
    }
} const r = rng.random() < rd[0] ? rng.uniform(rd[1], rd[2]) : 0; return [j, rng.uniform(p.c_range[0], p.c_range[1]), n, r]; }
class DiscoveryStreams {
    b: Random;
    clocks: Random[];
    marks: Random[];
    left: number[];
    constructor(seed: number) { this.b = new Random(seedOf(seed, 16, 1)); this.clocks = [0, 1].map(j => new Random(seedOf(seed, 16, 2 + j))); this.marks = [0, 1].map(j => new Random(seedOf(seed, 16, 4 + j))); this.left = this.clocks.map(r => r.exp()); }
    poisson(j: number, m: number) { let n = 0; while (m >= this.left[j]) {
        m -= this.left[j];
        n++;
        this.left[j] = this.clocks[j].exp();
    } this.left[j] -= m; return n; }
    mark(p: Config, j: number) { return draw(p, j, this.marks[j]); }
}
export interface BuildingUncertainty {
    remaining: number;
    initial: number;
    built: number;
    spent: number;
}
export interface StoryResolution {
    initial: number;
    built: number;
    effort: number;
}
export class BuildQueue {
    items: BuildingUncertainty[] = [];
    completed = 0;
    cancelled = 0;
    added = 0;
    resolved: StoryResolution[] = [];
    constructor(public size: number, amount: number) { this.resize(amount); }
    get remaining() { return sum(this.items.map(x => x.remaining)); }
    resize(target: number) { let delta = target - this.remaining; while (delta > 1e-9) {
        const x = Math.min(this.size, delta);
        this.items.push({ remaining: x, initial: x, built: 0, spent: 0 });
        this.added++;
        delta -= x;
    } while (delta < -1e-9) {
        const x = this.items[this.items.length - 1], cut = Math.min(x.remaining, -delta);
        x.remaining -= cut;
        delta += cut;
        if (x.remaining <= 1e-9) {
            this.items.pop();
            this.cancelled++;
        }
    } }
    consume(amount: number, effort: number) { const rate = amount ? effort / amount : 0; while (amount > 1e-9) {
        const x = this.items[0], take = Math.min(amount, x.remaining);
        x.remaining -= take;
        amount -= take;
        x.built += take;
        x.spent += rate * take;
        if (x.remaining <= 1e-9) {
            this.items.shift();
            this.completed++;
            this.resolved.push({ initial: x.initial, built: x.built, effort: x.spent });
        }
    } }
    copy() { const q = new BuildQueue(this.size, 0); q.items = this.items.map(x => ({ ...x })); q.completed = this.completed; q.cancelled = this.cancelled; q.added = this.added; q.resolved = this.resolved.map(x => ({ ...x })); return q; }
}
export function buildMultiplier(seed: number, index: number, v: number) { return v ? 1 + v * (2 * new Random(seedOf(seed, 1000003, index * 104729 + 901)).random() - 1) : 1; }
export function flow(H: number, a: number, b: number, x: number): [
    number,
    number
] { if (b === 0)
    return [H + a * x, 0]; const f = -Math.expm1(-b * x), after = H * (1 - f) + a / b * f; return [after, Math.max(0, H + a * x - after)]; }
function accept(p: Config, S: number, H: number, j: number, goal = -Math.log(p.CG)) { if (H <= goal + 1e-12)
    return 0; if (S <= 0 || p.kD <= 0)
    return Infinity; const b = p.kD / S, eq = decay(p)[j] / p.R / b; if (eq >= goal)
    return Infinity; return p.fD + Math.log((H + decay(p)[j] * p.fD / p.R - eq) / (goal - eq)) / b + 1e-8; }
function acceptancePlan(p: Config, T: number, H: number[]) { const g = -Math.log(p.CG), b = p.kD / T, a = decay(p).map(d => d / p.R); let best: number[] | null = null; for (const j of [0, 1]) {
    const k = 1 - j;
    for (const x of [0, ...range(-20, 25).map(i => 2 ** (i / 4) / b)]) {
        const t = x ? x + p.fD : 0, h = flow(H[j] + a[j] * (x ? p.fD : 0), a[j], b, x)[0], y = accept(p, T, H[k] + a[k] * t, k);
        if (Number.isFinite(y) && h + a[j] * y <= g + 1e-10) {
            const opt = [t + y, j, t, k, y];
            if (!best || compare(opt, best) < 0)
                best = opt;
        }
    }
} return best; }
function acceptanceIncrement(p: Config, T: number, H: number[]) { const b = p.kD / T, a = Math.max(...decay(p)) / p.R, j = H[0] >= H[1] ? 0 : 1, k = 1 - j; const peak = (x: number) => a / b + a * (x + 2 * p.fD) / Math.expm1(b * x) + a * (x + p.fD); let x = range(-24, 13).map(i => 2 ** (i / 4) / b).reduce((best, v) => peak(v) < peak(best) ? v : best); const target = accept(p, T, H[j], j); if (Number.isFinite(target) && target > 0 && H[k] + decay(p)[k] / p.R * target <= -Math.log(p.CG) + 1e-10)
    x = Math.min(x, target - p.fD); return [j, Math.max(x, 1e-8)]; }
function compare(a: number[], b: number[]) { for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i])
        return a[i] - b[i];
} return 0; }
function best<T>(items: T[], rank: (x: T) => number[]) { let b: T | undefined; for (const x of items)
    if (b === undefined || compare(rank(x), rank(b)) > 0)
        b = x; return b; }
export function deliveryQuality(p: Config, I: number, T: number, H: number[], known: Mark[], seed: number) { const q = [0, 1].map(j => prior(p, j)[0]), audit = new Streams(seedOf(seed, 104729, 987654321)), latent: Mark[] = []; for (const j of [0, 1])
    for (let k = audit.poisson(H[j] / q[j]); k > 0; k--)
        latent.push(draw(p, j, audit.q)); function evaluate(items: Mark[]) { let valid = I, scope = T, missing = 0, removed = 0, bugs = 0, changes = 0; for (const [, , n, r] of items) {
    const loss = r * valid;
    valid -= loss;
    scope += Math.max(-scope, n);
    missing += Math.max(0, n);
    removed += Math.max(0, -n);
    bugs += Number(n > 0 || loss > 0);
    changes += Number(n !== 0 || loss > 0);
} return { bugs, changes, invalidated: I - valid, scope_added: missing, scope_removed: removed, repair: Math.max(0, scope - valid), surplus: Math.max(0, valid - scope) }; } const out: Record<string, number> = { open_questions: known.length, known_U: 1 - known.reduce((v, m) => v * (1 - q[m[0]]), 1), latent_questions: latent.length }; for (const [name, items] of [['known', known], ['latent', latent], ['qa', [...known, ...latent]]] as [
    string,
    Mark[]
][])
    for (const [k, v] of Object.entries(evaluate(items)))
        out[name + '_' + k] = v; out.qa_build_effort = out.qa_repair / p.kB; return out; }
export interface Snapshot {
    I: number;
    T: number;
    H: number[];
    E: number;
    known: Mark[];
    gross: number;
    trial: number;
    queue?: BuildQueue;
    carried_rate?: number | null;
}
export interface Forecast {
    checkpoint: number;
    investment: number;
    expenditure: number;
    CI: number;
    CF: number;
    mean: number;
    lo: number;
    hi: number;
    completion: number;
}
export interface Event {
    action: string;
    E: number;
    I: number;
    T: number;
    CI: number;
    CF: number;
    [key: string]: number | string;
}
export interface Result {
    effort: number;
    days: number;
    rework: number;
    newwork: number;
    build: number;
    detect_I: number;
    detect_F: number;
    resolution: number;
    first_build: number;
    first_CF: number;
    questions_I: number;
    questions_F: number;
    CI: number;
    CF: number;
    mean_CI: number;
    mean_CF: number;
    gap_I: number;
    gap_F: number;
    forecasts: Forecast[];
    events?: Event[];
    story_resolutions?: StoryResolution[];
    stories_completed: number;
    stories_cancelled: number;
    stories_added: number;
    building_units: number;
    [key: string]: number | Forecast[] | Event[] | StoryResolution[] | undefined;
}
export interface Options {
    trace?: boolean;
    splitPools?: boolean;
    onEvent?: (event: Event) => void;
    snapshot?: Snapshot;
    budget?: number;
    checkpoints?: number[];
    branches?: number;
}
type Candidate = {
    kind: 'review' | 'resolve';
    j: number;
    x: number;
    item?: Mark;
    net: number;
    benefit: number;
    cost: number;
};
export function simulate(p: Config, seed: number, o: Options = {}): Result {
    const s = new DiscoveryStreams(seed), m = [prior(p, 0), prior(p, 1)], q = m.map(x => x[0]), d = decay(p);
    check(p.R > 0 && p.kB > 0 && p.kD > 0 && p.kR > 0 && Math.min(...q) > 0 && p.thetaI > 0 && p.thetaF > 0 && p.CG > 0 && p.CG < 1 && p.story_size > 0 && p.build_variability >= 0 && p.build_variability < 1, 'invalid configuration');
    let I = o.snapshot?.I ?? p.I0, T = o.snapshot?.T ?? p.T0, H = o.snapshot?.H.slice() ?? [p.CI0, p.CF0].map((c, j) => c === null ? q[j] * p.density * T : -Math.log(c)), E = o.snapshot?.E ?? 0, known = o.snapshot?.known.map(x => [...x] as Mark) ?? [], gross = o.snapshot?.gross ?? 0, trial = o.snapshot?.trial ?? 1;
    const split = o.splitPools ?? false;
    const sizes = () => split ? [Math.max(0,I),Math.max(0,T-I)] : [T,T];
    const rate = (k:number) => split && sizes()[k] <= 1e-9 ? 0 : d[k]/p.R;
    if(split && !o.snapshot) H = [p.CI0,p.CF0].map((c,k)=>sizes()[k]<=1e-9?0:c===null?q[k]*p.density*sizes()[k]:-Math.log(c));
    const queue = o.snapshot?.queue?.copy() ?? new BuildQueue(p.story_size, Math.max(0, T - I)), startE = E, startI = I, startT = T, budget = o.budget ?? 10 * p.T0 / p.kB;
    let carriedRate = o.snapshot?.carried_rate ?? null;
    const currentMultiplier = () => carriedRate ?? buildMultiplier(seed, Math.trunc(trial), p.build_variability);
    let B = 0, D = 0, F = 0, Z = 0, L = 0, N = 0, builtUnits = 0, firstBuild: number | undefined, firstCF: number | undefined;
    const events: Event[] = [], areas = [0, 0], gaps = [0, 0], counts = [0, 0], forecasts: Forecast[] = [], cp = o.checkpoints ?? [];
    let ci = 0;
    const branches = o.branches ?? 0;
    const log = (action: string, kw: Record<string, number> = {}) => { if (o.trace || o.onEvent) {
        const event = { action, E, I, T, CI: Math.exp(-H[0]), CF: Math.exp(-H[1]), ...kw };
        if (o.trace) events.push(event);
        o.onEvent?.(event);
    } };
    function spend(x: number, j = -1, built = 0) { if (E + x > budget + 1e-8)
        throw Error('resource limit'); const old = H.slice(); let removed = 0; for (const k of [0, 1]) {
        const [h, v] = flow(H[k], rate(k), k === j && sizes()[k] > 1e-9 ? p.kD / sizes()[k] : 0, x);
        H[k] = h;
        if (k === j)
            removed = v / q[k];
    } if(split && built>0){const w=sizes()[1];const moved=w>1e-9?H[1]*Math.min(1,built/w):0;H[1]-=moved;H[0]+=moved;} I += built; for (const k of [0, 1]) {
        const c = (Math.exp(-old[k]) + Math.exp(-H[k])) / 2;
        areas[k] += x / p.R * c;
        gaps[k] += x / p.R * T * (1 - c);
    } E += x; return removed; }
    function discover(j: number, v: number) { const n = s.poisson(j, Math.max(0, v)); counts[j] += n; for (let i = 0; i < n; i++)
        known.push(s.mark(p, j)); return n; }
    function examine(j: number, x: number, incidental = false) { if (incidental) {
        if (sizes()[j]<=1e-9)
            return;
        const removed = H[j] * (-Math.expm1(-p.kD * x / sizes()[j]));
        H[j] -= removed;
        log('incidental', { channel: j, found: discover(j, removed / q[j]) });
        return;
    } spend(p.fD); const n = discover(j, spend(x, j)); if (j === 0)
        D += x + p.fD;
    else
        F += x + p.fD; log('review', { channel: j, found: n, cost: x + p.fD }); }
    const value = (j: number, W: number) => (m[j][2] * (p.valuation_basis === 'T' ? T : W) + m[j][1]) / p.kB;
    const reviewCandidates = () => { const actions: Candidate[] = []; for (const j of [0, 1]) {
        if (sizes()[j] <= 1e-9 || H[j] <= 0)
            continue;
        const v = value(j, Math.max(0, T - I)), theta = j === 0 ? p.thetaI : p.thetaF, b = p.kD / sizes()[j], a = rate(j);
        for (const factor of [.125, .25, .5, 1, 2, 4]) {
            const x = factor / b, cost = p.fD + x, after = flow(H[j] + a * p.fD, a, b, x)[0], benefit = Math.max(0, H[j] - after) / q[j] * v, net = benefit - theta * cost;
            if (net > 0)
                actions.push({ kind: 'review', j, x, net, benefit, cost });
        }
    } return actions; };
    function selectAction(W: number) { const actions = reviewCandidates(); for (const item of known) {
        const [j, c] = item, cost = p.fR + c / p.kR, benefit = value(j, W), net = benefit - p.thetaR * cost;
        if (net > 0)
            actions.push({ kind: 'resolve', j, x: 0, item, net, benefit, cost });
    } return best(actions, a => { const { kind, j, net, benefit, cost } = a; switch (p.decision_policy) {
        case 'efficiency': return [net / cost];
        case 'net_value': return [net];
        case 'exposure': return [kind === 'review' ? T * (-Math.expm1(-H[j])) : 0, net];
        case 'resolution_first': return [Number(kind === 'resolve'), net / cost];
        case 'consequence_first': return [Number(kind === 'resolve'), benefit, net / cost];
        default: throw Error('unknown policy');
    } }); }
    function capture(nxt: number) { const fr = new Random(seedOf(seed, 7919, Math.trunc(nxt * 1000))), vals: number[] = []; for (let i = 0; i < branches; i++) {
        const ss = fr.below48(), stream = new Streams(ss + 1), marks = known.map(([j, c]) => { const a = draw(p, j, stream.q); return [j, c, a[2], a[3]] as Mark; });
        try {
            vals.push(simulate(p, ss, { snapshot: { I, T, H, E, known: marks, gross, trial, queue, carried_rate: gross > trial - 1 + 1e-9 ? currentMultiplier() : null }, budget, splitPools:split }).effort);
        }
        catch (e) {
            if (!(e instanceof Error) || !['resource limit', 'step limit'].includes(e.message))
                throw e;
            vals.push(Infinity);
        }
    } vals.sort((a, b) => a - b); forecasts.push({ checkpoint: nxt, investment: I, expenditure: E, CI: Math.exp(-H[0]), CF: Math.exp(-H[1]), mean: sum(vals.map(v => Math.min(budget, v))) / branches, lo: vals[Math.max(0, Math.ceil(.1 * branches) - 1)], hi: vals[Math.ceil(.9 * branches) - 1], completion: vals.filter(Number.isFinite).length / branches }); }
    for (let step = 0; step < 100000; step++) {
        const W = queue.remaining;
        check(Math.abs(W - Math.max(0, T - I)) < 1e-6, 'queue balance');
        while (ci < cp.length && E >= cp[ci] - 1e-9) {
            if (branches)
                capture(cp[ci]);
            ci++;
        }
        const atRelease = W <= 1e-9, action = !atRelease && p.decision_policy !== 'legacy' ? selectAction(W) : undefined, eligible = atRelease ? known.filter(([j, c]) => p.release_rule === 'strict' || value(j, W) > p.thetaR * (p.fR + c / p.kR)) : [];
        if (known.length) {
            let item: Mark;
            if (atRelease && eligible.length) {
                item = best(eligible, ([j, c]) => { const cost = p.fR + c / p.kR, v = value(j, W), net = v - p.thetaR * cost; switch (p.decision_policy) {
                    case 'legacy': return [-cost];
                    case 'efficiency':
                    case 'resolution_first': return [net / cost];
                    case 'consequence_first': return [v, net / cost];
                    default: return [net];
                } })!;
            }
            else
                item = action?.kind === 'resolve' ? action.item! : best(known, v => [-v[1]])!;
            const [j, c, n, r] = item, cost = p.fR + c / p.kR;
            if ((atRelease && eligible.length > 0) || (!atRelease && ((p.decision_policy === 'legacy' && value(j, W) > p.thetaR * cost) || action?.kind === 'resolve'))) {
                spend(cost);
                Z += cost;
                known.splice(known.indexOf(item), 1);
                const loss = r * I;
                if(split && I>1e-9){const moved=H[0]*loss/I;H[0]-=moved;H[1]+=moved;}
                I -= loss;
                const actual = Math.max(-T, n);
                T += actual;
                L += loss;
                N += actual;
                queue.resize(Math.max(0, T - I));
                if(split){if(actual>0)H[1]+=q[1]*p.density*actual;else if(actual<0){const oldW=Math.max(0,T-actual-I);H[1]*=oldW>1e-9?Math.max(0,T-I)/oldW:0;}if(sizes()[0]<=1e-9)H[0]=0;if(sizes()[1]<=1e-9)H[1]=0;}else if (actual > 0)
                    for (const k of [0, 1])
                        H[k] += q[k] * p.density * actual;
                log('resolve', { channel: j, n: actual, rework: loss });
                continue;
            }
        }
        if (atRelease) {
            if (Math.max(...H) <= -Math.log(p.CG) + 1e-10 && !eligible.length) {
                check(Math.abs(E - startE - B - D - F - Z) < 1e-6 && Math.abs(I - startI - builtUnits + L) < 1e-6 && Math.abs(T - startT - N) < 1e-6, 'accounting');
                const out: Result = { effort: E, days: E / p.R, rework: L, newwork: N, build: B, detect_I: D, detect_F: F, resolution: Z, first_build: firstBuild ?? 0, first_CF: firstCF ?? Math.exp(-H[1]), questions_I: counts[0], questions_F: counts[1], CI: Math.exp(-H[0]), CF: Math.exp(-H[1]), mean_CI: E > startE ? areas[0] / ((E - startE) / p.R) : 1, mean_CF: E > startE ? areas[1] / ((E - startE) / p.R) : 1, gap_I: gaps[0], gap_F: gaps[1], forecasts, ...deliveryQuality(p, I, T, H, known, seed), stories_completed: queue.completed, stories_cancelled: queue.cancelled, stories_added: queue.added, building_units: builtUnits };
                if (o.trace) {
                    out.events = events;
                    out.story_resolutions = queue.resolved;
                }
                return out;
            }
            if(split){const x=accept(p,I,H[0],0);if(Number.isFinite(x)&&x>0){examine(0,x-p.fD);continue;}if(!Number.isFinite(x)){throw Error('release confidence unreachable in existing pool');}}
            const opt = acceptancePlan(p, T, H);
            if (opt) {
                const [, j, x, k, y] = opt, count = known.length;
                if (x > 0)
                    examine(j, x - p.fD);
                if (y > 0 && known.length === count)
                    examine(k, y - p.fD);
                continue;
            }
            const [j, x] = acceptanceIncrement(p, T, H);
            examine(j, x);
            continue;
        }
        const review = p.decision_policy === 'legacy' ? best(reviewCandidates(), a => [a.net]) : action?.kind === 'review' ? action : undefined;
        if (review) {
            examine(review.j, review.x);
            continue;
        }
        if (firstBuild === undefined) {
            firstBuild = E;
            firstCF = Math.exp(-H[1]);
        }
        const b = Math.min(W, trial - gross), cost = b / p.kB * currentMultiplier();
        spend(cost, -1, b);
        B += cost;
        builtUnits += b;
        queue.consume(b, cost);
        gross += b;
        log('build');
        if (gross >= trial - 1e-9) {
            trial++;
            carriedRate = null;
            if (s.b.random() < p.betaB) {
                const j = H[0] >= H[1] ? 0 : 1;
                examine(j, 1 / p.kB, true);
            }
        }
    }
    throw Error('step limit');
}
