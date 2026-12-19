/** Continuous Alignment v0.17; pooled-resource engine, no runtime dependencies. */
export type ExaminationTrigger = 'economic' | 'progress' | 'time';
export interface ExaminationPolicyState { next: number; active: boolean; }
export type Policy = 'legacy' | 'efficiency' | 'net_value' | 'exposure' | 'resolution_first' | 'consequence_first';
export type Mark = [
    channel: number,
    cost: number, // complexity-scaled resolution work at discovery, not expenditure
    scope: number,
    invalidation: number
];
export interface Config {
    /** Order: existing what, future what, existing how, future how. */
    channels?: { cost?:number; rate?:number }[];
    T0: number;
    R: number;
    tG: number | null;
    I0: number;
    CI0: number | null;
    CF0: number | null;
    CG: number;
    kB: number;
    kD: number;
    kDI?: number;
    kDF?: number;
    kR: number;
    betaB: number;
    incidentalMode?: "either" | "existing";
    incidentalScale?: number;
    /** Enable mandatory review before crediting built investment. */
    reviewRequired?: boolean;
    /** Minimum elapsed days from submission to reviewer availability. */
    tDB?: number;
    /** Minimum reviewer effort per submitted batch (person-days). */
    fDB?: number;
    /** Independent confidence acquisition effectiveness for learning by doing. */
    kDB?: number;
    fD: number;
    fDI?: number;
    fDF?: number;
    fR: number;
    confidence_decay: number;
    thetaI: number;
    thetaF: number;
    thetaR: number;
    density: number;
    scope_change_magnitude: number;
    decision_policy: Policy;
    /** Experimental scheduling of deliberate examination only. */
    examination_trigger?: ExaminationTrigger;
    /** Percent of current known scope (progress) or elapsed days (time). */
    examination_interval?: number;
    /** Opt-in persistent, hidden marked uncertainty population. */
    world_model?: 'legacy' | 'latent_scope';
    release_rule: 'strict' | 'permissive';
    story_size: number;
    build_variability: number;
    /** 0 is fully local; 1 can affect the whole relevant work. */
    requirements_complexity: number;
    code_complexity: number;
}
export const defaults: Config = { T0: 200, R: 10, tG: 30, I0: 0, CI0: null, CF0: null, CG: .9, kB: 1, kD: 50, kR: 1, betaB: .05, fD: 4, fR: .25, confidence_decay: .025, thetaI: 1, thetaF: 1, thetaR: .25, density: .025, scope_change_magnitude: 1, decision_policy: 'legacy', release_rule: 'permissive', story_size: 10, build_variability: 0, requirements_complexity: .5, code_complexity: .5 };
export const config = (overrides: Partial<Config> = {}): Config => ({ ...defaults, ...overrides });
const check = (condition: boolean, msg = 'invariant failed') => { if (!condition)
    throw Error(msg); };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const ids=[0,1,3,4];
const isExisting=(j:number)=>j===0||j===3||j===2;
const channel=(p:Config,j:number)=>p.channels?.[ids.indexOf(j)];
const uncertaintyShare=.5;
const combined=(H:number[],j:number)=>H[j]+H[j+3];
const confidence=(H:number[],j:number)=>Math.exp(-combined(H,j));
const detectionCost = (p: Config, j: number) => channel(p,j)?.cost ?? (isExisting(j) ? p.fDI : p.fDF) ?? p.fD;
/** Sublinear examination scaling, without an arbitrary reference project size. */
export function examinationSize(size:number, complexity=1):number {
    check(Number.isFinite(complexity)&&complexity>=0&&complexity<=1,'invalid complexity');
    return Math.pow(Math.max(1e-8,size),complexity);
}
/** Code-review and incidental questions are how questions. */
export const questionComplexity=(p:Config,j:number)=>j===0||j===1?p.requirements_complexity:p.code_complexity;
/** A wrong decision can affect at most one unit locally or all available work globally. */
export function affectedWork(size:number,complexity:number):number {
    return Math.min(Math.max(0,size),examinationSize(size,complexity));
}
/** Fixed question occurrence convention inherited from v0.16; not configurable. */
const consequenceProbability=(j:number)=>j===0||j===3?.65:.25;
export function invalidatedWork(p:Config,j:number,size:number,severity:number):number {
    return affectedWork(size,questionComplexity(p,j))*severity;
}
/** Resolution work is determined at discovery, before team effectiveness and fixed overhead. */
export function resolutionWork(p:Config,j:number,size:number):number {
    return affectedWork(Math.max(0,size),questionComplexity(p,j));
}
/** Observed team-61 gross review-session P90/P10 = 147.2/6; rounded to 24.5. */
export const REVIEW_EFFORT_MAX_MULTIPLIER=24.5;
/** Nominal build days normalize the work unit; both complexities increase review effort. */
export function reviewCost(p:Config,amount:number):number {
    const minimum=p.fDB??.25;
    const multiplier=1+Math.max(0,amount)/p.kB*(1+p.requirements_complexity+p.code_complexity);
    return minimum*Math.min(REVIEW_EFFORT_MAX_MULTIPLIER,multiplier);
}
const detectionRate = (p: Config, j: number) => channel(p,j)?.rate ?? (isExisting(j) ? p.kDI : p.kDF) ?? p.kD;
// The configured decay rate is referenced to a ten-person team. Keep one environmental parameter.
export const effectiveConfidenceDecay=(p:Pick<Config,'confidence_decay'|'R'>)=>p.confidence_decay*p.R/10;
const decay = (p:Config)=>Array.from({length:5},(_,j)=>j===2?0:uncertaintyShare*effectiveConfidenceDecay(p));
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
// Fixed stochastic shape; a single environmental multiplier scales the size of scope changes.
// Preserve the baseline event probabilities and asymmetry between discovery mechanisms.
function scopeDistribution(p:Config,j:number):number[][] {
 const baseline=j===2?[[.98,0],[.02,1]]:isExisting(j)?[[.75,0],[.05,-2],[.15,2],[.04,10],[.01,40]]:[[.35,0],[.10,-2],[.40,2],[.12,10],[.03,40]];
 return baseline.map(([probability,change])=>[probability,change*p.scope_change_magnitude]);
}
export function prior(p: Config, j: number) { const nd = scopeDistribution(p,j), pr = consequenceProbability(j); const pn = sum(nd.filter(x => x[1] !== 0).map(x => x[0])); return [1 - (1 - pn) * (1 - pr), sum(nd.map(x => x[0] * Math.abs(x[1]))), pr / 2]; }
function draw(p: Config, j: number, rng: Random): Mark { const nd = scopeDistribution(p,j), pr = consequenceProbability(j); let v = rng.random() * sum(nd.map(x => x[0])), n = nd[nd.length - 1][1]; for (const [w, x] of nd) {
    v -= w;
    if (v < 0) {
        n = x;
        break;
    }
} const r = rng.random() < pr ? rng.uniform(0, 1) : 0; rng.random(); // preserve the random stream previously consumed by resolution difficulty
 return [j, 0, n, r]; }
class DiscoveryStreams {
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
type LatentQuestion = { mark: Mark; searchLeft: number };
/** Persistent marked Poisson population. Birth clocks are independent of examination. */
class LatentWorld {
    private pools: LatentQuestion[][]=Array.from({length:5},()=>[]);
    private clocks: Random[];
    private marks: Random[];
    private searches: Random[];
    private left: number[];
    constructor(private p:Config, seed:number, H:number[], q:number[]) {
        this.clocks=range(0,5).map(j=>new Random(seedOf(seed,1000033,101+j)));
        this.marks=range(0,5).map(j=>new Random(seedOf(seed,1000033,201+j)));
        this.searches=range(0,5).map(j=>new Random(seedOf(seed,1000033,301+j)));
        this.left=this.clocks.map(r=>r.exp());
        for(const j of ids)this.advance(j,H[j]/q[j],0);
    }
    outstanding():Mark[]{return this.pools.flatMap(pool=>pool.map(x=>x.mark));}
    /** arrivals is integrated Poisson birth intensity; search is integrated detection hazard. */
    advance(j:number,arrivals:number,search:number):Mark[]{
        const found:Mark[]=[],pool=this.pools[j];
        if(search>0){
            const keep:LatentQuestion[]=[];
            for(const item of pool){item.searchLeft-=search;if(item.searchLeft<=0)found.push(item.mark);else keep.push(item);}
            this.pools[j]=keep;
        }
        let remaining=arrivals;
        while(remaining>=this.left[j]){
            remaining-=this.left[j];this.left[j]=this.clocks[j].exp();
            const mark=draw(this.p,j,this.marks[j]), searchLeft=this.searches[j].exp()-(arrivals>0?search*remaining/arrivals:0);
            if(searchLeft<=0)found.push(mark);else this.pools[j].push({mark,searchLeft});
        }
        this.left[j]-=remaining;
        return found;
    }
}
// Stable order makes moving marks from hidden to known irrelevant to the physical audit.
const truthOrder=(xs:Mark[])=>xs.slice().sort((a,b)=>a[0]-b[0]||a[2]-b[2]||a[3]-b[3]);
function actualInvestment(p:Config,I:number,items:Mark[]):number{
    let valid=I;for(const [j,,,r] of truthOrder(items))valid-=invalidatedWork(p,j,valid,r);return valid;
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
    return 0; if (S <= 0 || detectionRate(p,j) <= 0)
    return Infinity; const b = detectionRate(p,j) / S, eq = decay(p)[j] / p.R / b; if (eq >= goal)
    return Infinity; return detectionCost(p,j) + Math.log((H + decay(p)[j] * detectionCost(p,j) / p.R - eq) / (goal - eq)) / b + 1e-8; }
// Release planner: search one-pass orders, solving for each channel's final target
// with decay during subsequent examinations. Falls back to incremental review.
function acceptancePlan(p:Config,S:number[],H:number[]):number[][]|null {
 const g=-Math.log(p.CG), a=decay(p).map(d=>d/p.R);
 const perms=(xs:number[]):number[][]=>xs.length?xs.flatMap(j=>perms(xs.filter(k=>k!==j)).map(t=>[j,...t])):[[]];
 let bestPlan:number[][]|null=null,bestCost=Infinity;
 for(const order of perms(ids)){
  let times=order.map(()=>0), feasible=true;
  for(let iter=0;iter<20;iter++){
   const prev=times.slice();let before=0;
   for(let i=0;i<order.length;i++){
    const j=order[i],after=sum(prev.slice(i+1)),target=g*uncertaintyShare-a[j]*after;
    if(target<=0){feasible=false;break;}
    times[i]=accept(p,S[j],H[j]+a[j]*before,j,target);if(!Number.isFinite(times[i])){feasible=false;break;}before+=times[i];
   }
   if(!feasible||Math.max(...times.map((t,i)=>Math.abs(t-prev[i])))<1e-8)break;
  }
  if(!feasible||sum(times)>=bestCost)continue;
  const hs=H.slice();for(let i=0;i<order.length;i++){const j=order[i],t=times[i];if(t===0)continue;const f=detectionCost(p,j);for(const k of ids)hs[k]=k===j?flow(hs[k]+a[k]*f,a[k],detectionRate(p,k)/S[k],t-f)[0]:hs[k]+a[k]*t;}
  if(Math.max(combined(hs,0),combined(hs,1))<=g+1e-9){bestCost=sum(times);bestPlan=order.map((j,i)=>[j,times[i]]).filter(x=>x[1]>0);}
 }
 return bestPlan;
}
function acceptanceIncrement(p:Config,S:number[],H:number[]){const g=-Math.log(p.CG),a=decay(p).map(d=>d/p.R);const j=ids.reduce((b,k)=>H[k]-g*uncertaintyShare>H[b]-g*uncertaintyShare?k:b);const b=detectionRate(p,j)/S[j];const target=accept(p,S[j],H[j],j,g*uncertaintyShare*.75);return [j,Number.isFinite(target)&&target>detectionCost(p,j)?target-detectionCost(p,j):1/b];}
function compare(a: number[], b: number[]) { for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i])
        return a[i] - b[i];
} return 0; }
function best<T>(items: T[], rank: (x: T) => number[]) { let b: T | undefined; for (const x of items)
    if (b === undefined || compare(rank(x), rank(b)) > 0)
        b = x; return b; }
export function deliveryQuality(p: Config, I: number, T: number, H: number[], known: Mark[], seed: number, realized?:{latent:Mark[];understoodRaw:number}) { const q = Array.from({length:5},(_,j)=>prior(p,j)[0]), audit = new Streams(seedOf(seed, 104729, 987654321)), latent: Mark[] = realized?.latent.slice()??[]; if(!realized)for (const j of ids)
    for (let k = audit.poisson(H[j] / q[j]); k > 0; k--)
        latent.push(draw(p, j, audit.q)); function evaluate(items: Mark[]) { let valid = I, scope = T, missing = 0, removed = 0, bugs = 0, changes = 0; for (const [j, , n, r] of realized?truthOrder(items):items) {
    const loss = invalidatedWork(p,j,valid,r);
    valid -= loss;
    scope += Math.max(-scope, n);
    missing += Math.max(0, n);
    removed += Math.max(0, -n);
    bugs += Number(n > 0 || loss > 0);
    changes += Number(n !== 0 || loss > 0);
} if(realized)scope=Math.max(0,realized.understoodRaw+sum(items.map(x=>x[2]))); return { bugs, changes, invalidated: I - valid, scope_added: missing, scope_removed: removed, repair: Math.max(0, scope - valid), surplus: Math.max(0, valid - scope) }; } const out: Record<string, number> = { open_questions: known.length, known_U: 1 - known.reduce((v, m) => v * (1 - prior(p,m[0])[0]), 1), latent_questions: latent.length }; for (const [name, items] of [['known', known], ['latent', latent], ['qa', [...known, ...latent]]] as [
    string,
    Mark[]
][])
    for (const [k, v] of Object.entries(evaluate(items)))
        out[name + '_' + k] = v; out.qa_build_effort = out.qa_repair / p.kB; return out; }
export interface PendingReview { amount: number; ready: number; opportunities: number; }
export interface Snapshot {
    pending?: PendingReview[];
    openPending?: number;
    openOpportunities?: number;
    elapsed?: number;
    I: number;
    T: number;
    H: number[];
    E: number;
    known: Mark[];
    gross: number;
    trial: number;
    queue?: BuildQueue;
    carried_rate?: number | null;
    examination_policy_state?: ExaminationPolicyState;
}
export interface ResearchCheckpoint {
    checkpoint: number;
    expenditure: number;
    build: number;
    detect_I: number;
    detect_F: number;
    resolution: number;
    review_effort: number;
    investment: number;
    scope: number;
    pending: number;
    actual_scope?:number;
    actual_valid_investment?:number;
    actual_remaining_work?:number;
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
    mean_days?: number;
    lo_days?: number;
    hi_days?: number;
    pending?: number;
    CIwhat?:number; CIhow?:number; CFwhat?:number; CFhow?:number;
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
    checkpoints?: ResearchCheckpoint[];
    events?: Event[];
    story_resolutions?: StoryResolution[];
    stories_completed: number;
    stories_cancelled: number;
    stories_added: number;
    building_units: number;
    [key: string]: number | Forecast[] | ResearchCheckpoint[] | Event[] | StoryResolution[] | undefined;
}
export interface Options {
    trace?: boolean;
    onEvent?: (event: Event) => void;
    snapshot?: Snapshot;
    budget?: number;
    onPartial?: (result: Result, reason: string) => void;
    checkpoints?: number[];
    branches?: number;
    onForecastSamples?: (checkpoint: number, expenditure: number, samples: number[], elapsed?: number, daySamples?: number[]) => void;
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
    const trigger=p.examination_trigger??'economic', interval=p.examination_interval;
    const scheduled=trigger!=='economic', hidden=p.world_model==='latent_scope';
    check(p.world_model===undefined||p.world_model==='legacy'||hidden,'invalid world model');
    check(['economic','progress','time'].includes(trigger) &&
        (scheduled ? Number.isFinite(interval)&&interval!>=.01&&(trigger!=='progress'||interval!<=100) : interval===undefined), 'invalid examination policy');
    const restored=o.snapshot?.examination_policy_state;
    check(!scheduled||!o.snapshot||!!restored,'scheduled examination snapshot requires policy state');
    check(!restored||(scheduled&&Number.isSafeInteger(restored.next)&&restored.next>=0&&typeof restored.active==='boolean'&&(!restored.active||restored.next>0)),'invalid examination policy state');
    let nextExamination=restored?.next??0, examinationActive=restored?.active??false, examinationPeriods=0;
    const s = new DiscoveryStreams(seed), m = Array.from({length:5},(_,j)=>prior(p,j)), q = m.map(x => x[0]), d = decay(p);
    check(Number.isFinite(p.scope_change_magnitude) && p.scope_change_magnitude >= 0 && Number.isFinite(p.confidence_decay) && p.confidence_decay >= 0 && p.R > 0 && p.kB > 0 && ids.every(j => detectionRate(p,j) > 0 && detectionCost(p,j) >= 0) && p.kR > 0 && Math.min(...q, m[2][0]) > 0 && p.thetaI > 0 && p.thetaF > 0 && p.CG > 0 && p.CG < 1 && p.story_size > 0 && p.build_variability >= 0 && p.build_variability < 1, 'invalid configuration');
    let I = o.snapshot?.I ?? p.I0, T = o.snapshot?.T ?? p.T0, H = o.snapshot?.H.slice() ?? Array.from({length:5},(_,j)=>{if(j===2)return 0;const c=isExisting(j)?p.CI0:p.CF0;return uncertaintyShare*(c===null?q[j]*p.density*T:-Math.log(c));}), E = o.snapshot?.E ?? 0, known = o.snapshot?.known.map(x => [...x] as Mark) ?? [], gross = o.snapshot?.gross ?? 0, trial = o.snapshot?.trial ?? 1;
    const gated = p.reviewRequired ?? false, latency = p.tDB ?? 0, reviewerCost = p.fDB ?? .25, reviewRate = p.kDB ?? 5;
    check(!gated || (p.R >= 2 && Number.isFinite(latency) && latency >= 0 && Number.isFinite(reviewerCost) && reviewerCost > 0 && Number.isFinite(reviewRate) && reviewRate >= 0), 'invalid review configuration');
    let elapsed = o.snapshot?.elapsed ?? E/p.R, openPending = o.snapshot?.openPending ?? 0, openOpportunities = o.snapshot?.openOpportunities ?? 0;
    const pending = o.snapshot?.pending?.map(x=>({...x})) ?? [];
    const P = () => openPending + sum(pending.map(x=>x.amount));
    const exposed = () => I + P();
    examinationSize(1,p.requirements_complexity); examinationSize(1,p.code_complexity);
    const world=hidden?new LatentWorld(p,seed,H,q):undefined;
    let understoodRaw=T;
    const estimatedCosts=new Map<Mark,number>(known.map(x=>[x,x[1]]));
    const truth=()=>{
        const items=[...known,...(world?.outstanding()??[])], actual_scope=Math.max(0,understoodRaw+sum(items.map(x=>x[2]))), actual_valid_investment=actualInvestment(p,exposed(),items);
        return {actual_scope,actual_valid_investment,actual_remaining_work:Math.max(0,actual_scope-actual_valid_investment)};
    };
    const initialTruth=world?truth():undefined;
    const detectionSize = (j:number) => examinationSize(isExisting(j) ? exposed() : T-exposed(),questionComplexity(p,j));
    const physicalSize = (j:number) => world&&!isExisting(j)?examinationSize(truth().actual_remaining_work,questionComplexity(p,j)):detectionSize(j);
    const estimatedCost=(item:Mark)=>p.fR+(world?(estimatedCosts.get(item)??item[1]):item[1])/p.kR;
    function registerFound(items:Mark[],source:number):number{
        if(!items.length)return 0;
        known.push(...items); // transfer before sizing: discovery by itself cannot change reality
        const real=truth();
        for(const item of items){
            const j=item[0], estimatedSize=isExisting(j)?exposed():T-exposed();
            estimatedCosts.set(item,resolutionWork(p,j,estimatedSize));
            item[1]=resolutionWork(p,j,isExisting(j)?exposed():real.actual_remaining_work);
        }
        counts[source]+=items.length;
        return items.length;
    }
    const submit = () => { if(openPending > 1e-9) {pending.push({amount:openPending,ready:elapsed+latency,opportunities:openOpportunities});openPending=0;openOpportunities=0;} };
    const queue = o.snapshot?.queue?.copy() ?? new BuildQueue(p.story_size, Math.max(0, T - exposed())), startE = E, startI = exposed(), startT = T, budget = o.budget ?? 10 * p.T0 / p.kB;
    let carriedRate = o.snapshot?.carried_rate ?? null;
    const currentMultiplier = () => carriedRate ?? buildMultiplier(seed, Math.trunc(trial), p.build_variability);
    const startElapsed=elapsed; let reviewEffort=0, idleDays=0, reviewedBatches=0, peakPending=P(), pendingArea=0;
    const examination = [0,0,0,0,0];
    let B = 0, D = 0, F = 0, Z = 0, L = 0, N = 0, builtUnits = 0, firstBuild: number | undefined, firstCF: number | undefined;
    let firstImplementationEffort:number|undefined, firstImplementationDay:number|undefined, firstImplementationCI:number|undefined, firstImplementationCF:number|undefined;
    const events: Event[] = [], areas = [0, 0], gaps = [0, 0], counts = [0, 0, 0, 0, 0], forecasts: Forecast[] = [], cp = o.checkpoints ?? [];
    const checkpoints: ResearchCheckpoint[] = [];
    let ci = 0;
    const branches = o.branches ?? 0;
    const log = (action: string, kw: Record<string, number> = {}) => { if (o.trace || o.onEvent) {
        const event = { action, E, I, T, ...(gated?{P:P(), day:elapsed}:{}), CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), ...(world?truth():{}), ...kw };
        if (o.trace) events.push(event);
        o.onEvent?.(event);
    } };
    const schedulePosition=()=>trigger==='time'?elapsed:T>1e-9?100*exposed()/T:100;
    const due=()=>scheduled&&(trigger!=='progress'||nextExamination*interval!<100-1e-9)&&schedulePosition()+1e-9>=nextExamination*interval!;
    function consumeDue() {
        nextExamination=Math.max(nextExamination,Math.floor((schedulePosition()+1e-9)/interval!)+1);
    }
    function closeExamination() {
        if(!scheduled||!examinationActive)return;
        consumeDue();examinationActive=false;
        log('examination_period_end',{position:schedulePosition(),next_trigger:nextExamination*interval!});
    }
    function spend(x: number, j = -1, built = 0) { if (E + x > budget + 1e-8)
        throw Error('resource limit'); const old = H.slice(); let removed = 0; const found:Mark[]=[];
        const b=j>=0?detectionRate(p,j)/physicalSize(j):0;
        for (const k of ids) {
        const rate=k===j?b:0;
        const [h, v] = flow(H[k], d[k] / p.R, rate, x);
        if(world)found.push(...world.advance(k,d[k]/p.R*x/q[k],rate*x));
        H[k] = h;
        if (k === j)
            removed = v / q[k];
    } pendingArea += P()*x/p.R; if(gated) openPending += built; else I += built; peakPending=Math.max(peakPending,P()); for (const k of [0,1]) {
        const c = (confidence(old,k) + confidence(H,k)) / 2;
        areas[k] += x / p.R * c;
        gaps[k] += x / p.R * T * (1 - c);
    } E += x; elapsed += x/p.R; return world?registerFound(found,j):removed; }
    function idleUntil(day:number) {
        const dt=Math.max(0,day-elapsed); check(dt>0,'nonpositive idle');
        pendingArea+=P()*dt;
        const old=H.slice();for(const k of ids){H[k]+=d[k]*dt;if(world)world.advance(k,d[k]*dt/q[k],0);}for(const k of [0,1]){const c=(confidence(old,k)+confidence(H,k))/2;areas[k]+=dt*c;gaps[k]+=dt*T*(1-c);}
        elapsed+=dt; idleDays+=dt; log('wait_review',{duration:dt});
    }
    function completeReview() {
        const batch=pending[0]; check(batch.ready<=elapsed+1e-9,'review not ready');
        const cost=reviewCost(p,batch.amount); spend(cost); reviewEffort+=cost;
        // Feedback applies only after reviewer effort has been spent; confidence gain is independent of deliberate examination.
        const depth=reviewRate*(batch.opportunities/p.kB)/detectionSize(3),removed=H[3]*(-Math.expm1(-depth));
        H[3]-=removed; const found=world?registerFound(world.advance(3,0,depth),2):discover(2,removed/m[2][0]);
        pending.shift(); I+=batch.amount; reviewedBatches++; log('code_review',{accepted:batch.amount,found,cost});
    }
    function discover(j: number, v: number) { const n = s.poisson(j, Math.max(0, v)); counts[j] += n; for (let i = 0; i < n; i++)
        { const item=s.mark(p,j); item[1]=resolutionWork(p,j,isExisting(j)?exposed():T-exposed()); known.push(item); } return n; }
    function examine(j: number, x: number, incidental = false) { if (incidental) {
        if (!T)
            return;
        const depth=(p.kDB ?? (detectionRate(p,j) * (p.incidentalScale ?? 1))) * x / detectionSize(j), removed=H[j]*(-Math.expm1(-depth));
        H[j] -= removed;
        log('incidental', { channel: j, found: world?registerFound(world.advance(j,0,depth),2):discover(2, removed / m[2][0]) });
        return;
    } const overhead=detectionCost(p,j); spend(overhead); examination[j]+=overhead; if(isExisting(j)) D+=overhead; else F+=overhead;
    const quoted=x;
    if(world)x*=physicalSize(j)/detectionSize(j); // same chosen depth, actual physical effort
    const removed=spend(x,j); examination[j]+=x; if(isExisting(j)) D+=x; else F+=x;
    const n=world?removed:discover(j,removed); log('review', { channel: j, found: n, cost: x + overhead, ...(world?{estimated_cost:quoted+overhead}:{}) }); }
    const value = (j: number, W: number) => (invalidatedWork(p,j,isExisting(j) ? exposed() : W,m[j][2]) + m[j][1]) / p.kB;
    const reviewCandidates = () => { const actions: Candidate[] = []; if(scheduled&&!examinationActive)return actions; for (const j of ids) {
        if (T <= 1e-10 || H[j] <= 0)
            continue;
        const v = value(j, Math.max(0, T - exposed())), theta = isExisting(j) ? p.thetaI : p.thetaF, b = detectionRate(p,j) / detectionSize(j), a = d[j] / p.R;
        for (const factor of [.125, .25, .5, 1, 2, 4]) {
            const x = factor / b, cost = detectionCost(p,j) + x, after = flow(H[j] + a * detectionCost(p,j), a, b, x)[0], benefit = Math.max(0, H[j] - after) / q[j] * v, net = benefit - theta * cost;
            if (net > 0)
                actions.push({ kind: 'review', j, x, net, benefit, cost });
        }
    } return actions; };
    function selectAction(W: number) { const actions = reviewCandidates(); for (const item of known) {
        const [j] = item, cost = estimatedCost(item), benefit = value(j, W), net = benefit - p.thetaR * cost;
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
    function capture(nxt: number) { const fr = new Random(seedOf(seed, 7919, Math.trunc(nxt * 1000))), vals: number[] = [], dayVals:number[]=[]; for (let i = 0; i < branches; i++) {
        const ss = fr.below48(), stream = new Streams(ss + 1), marks = known.map(item => {const [j,c]=item; const a = draw(p, j, stream.q); return [j, world?(estimatedCosts.get(item)??c):c, a[2], a[3]] as Mark; });
        try {
            const result=simulate(p, ss, { snapshot: { I, T, H, E, known: marks, gross, trial, queue, pending, openPending, openOpportunities, elapsed, carried_rate: gross > trial - 1 + 1e-9 ? currentMultiplier() : null, ...(scheduled?{examination_policy_state:{next:nextExamination,active:examinationActive}}:{}) }, budget }); vals.push(result.effort); dayVals.push(result.days);
        }
        catch (e) {
            if (!(e instanceof Error) || !['resource limit', 'step limit'].includes(e.message))
                throw e;
            vals.push(Infinity); dayVals.push(Infinity);
        }
    } dayVals.sort((a,b)=>a-b); vals.sort((a, b) => a - b); o.onForecastSamples?.(nxt,E,vals.slice(),elapsed,dayVals.slice()); forecasts.push({ checkpoint: nxt, investment: I, expenditure: E, CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), mean: sum(vals.map(v => Math.min(budget, v))) / branches, lo: vals[Math.max(0, Math.ceil(.1 * branches) - 1)], hi: vals[Math.ceil(.9 * branches) - 1], completion: vals.filter(Number.isFinite).length / branches, ...(gated?{pending:P(),mean_days:dayVals.every(Number.isFinite)?sum(dayVals)/branches:Infinity,lo_days:dayVals[Math.max(0,Math.ceil(.1*branches)-1)],hi_days:dayVals[Math.ceil(.9*branches)-1]}:{}) }); }
    function result(complete: boolean): Result {
                const out: Result = { investment: I, scope: T, expenditure_limit: budget, examination_existing_what: examination[0], examination_future_what: examination[1], examination_existing_how: examination[3], examination_future_how: examination[4], discoveries_existing_what: counts[0], discoveries_future_what: counts[1], discoveries_existing_how: counts[3], discoveries_future_how: counts[4], effort: E, days: gated?elapsed:E/p.R, ...(gated?{review_effort:reviewEffort,idle_days:idleDays,reviewed_batches:reviewedBatches,peak_pending:peakPending,mean_pending:pendingArea/Math.max(1e-12,elapsed-startElapsed),pending_investment:P()}:{}), rework: L, newwork: N, build: B, detect_I: D, detect_F: F, resolution: Z, first_build: firstBuild ?? 0, first_CF: firstCF ?? confidence(H,1), questions_I: counts[0]+counts[2]+counts[3], questions_B: counts[2], questions_F: counts[1]+counts[4], CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), mean_CI: elapsed > startElapsed ? areas[0] / (gated?elapsed-startElapsed:(E-startE)/p.R) : 1, mean_CF: elapsed > startElapsed ? areas[1] / (gated?elapsed-startElapsed:(E-startE)/p.R) : 1, gap_I: gaps[0], gap_F: gaps[1], forecasts, ...(complete ? deliveryQuality(p, I, T, H, known, seed,world?{latent:world.outstanding(),understoodRaw}:undefined) : {open_questions:known.length}), stories_completed: queue.completed, stories_cancelled: queue.cancelled, stories_added: queue.added, building_units: builtUnits, ...(firstImplementationEffort===undefined?{}:{first_implementation_effort:firstImplementationEffort,first_implementation_day:firstImplementationDay,first_implementation_CI:firstImplementationCI,first_implementation_CF:firstImplementationCF,release_panic_effort:E-firstImplementationEffort,release_panic_pct:100*(E-firstImplementationEffort)/(p.T0/p.kB),release_panic_days:elapsed-firstImplementationDay!}) };
                if(scheduled)out.examination_periods=examinationPeriods;
                if(world)Object.assign(out,truth(),{initial_actual_scope:initialTruth!.actual_scope,initial_actual_valid_investment:initialTruth!.actual_valid_investment,initial_actual_remaining_work:initialTruth!.actual_remaining_work,actual_latent_questions:world.outstanding().length});
                if (cp.length) out.checkpoints = checkpoints.slice();
                if (o.trace) {
                    out.events = events;
                    out.story_resolutions = queue.resolved;
                }
                return out;
    }
    try {
    for (let step = 0; step < 100000; step++) {
        const W = queue.remaining;
        if(W<=1e-9&&firstImplementationEffort===undefined){
            firstImplementationEffort=E;firstImplementationDay=elapsed;firstImplementationCI=confidence(H,0);firstImplementationCF=confidence(H,1);
        }
        check(Math.abs(W - Math.max(0, T - exposed())) < 1e-6, 'queue balance');
        while (ci < cp.length && E >= cp[ci] - 1e-9) {
            checkpoints.push({checkpoint:cp[ci], expenditure:E, build:B, detect_I:D, detect_F:F, resolution:Z, review_effort:reviewEffort, investment:I, scope:T, pending:P(),...(world?truth():{})});
            if (branches)
                capture(cp[ci]);
            ci++;
        }
        if(gated && W<=1e-9) submit();
        if(gated && pending.length && pending[0].ready<=elapsed+1e-9) {completeReview();continue;}
        const atRelease = W <= 1e-9 && P() <= 1e-9;
        if(scheduled){
            if(atRelease){closeExamination();if(due())consumeDue();}
            else if(!examinationActive&&due()){
                const milestone=nextExamination*interval!;
                consumeDue();examinationActive=true;examinationPeriods++;
                log('examination_period_start',{milestone,position:schedulePosition()});
            }
        }
        const action = !atRelease && p.decision_policy !== 'legacy' ? selectAction(W) : undefined, eligible = atRelease ? known.filter(knownItem => p.release_rule === 'strict' || value(knownItem[0], W) > p.thetaR * estimatedCost(knownItem)) : [];
        if (known.length) {
            let item: Mark;
            if (atRelease && eligible.length) {
                item = best(eligible, candidate => { const j=candidate[0],cost=estimatedCost(candidate), v = value(j, W), net = v - p.thetaR * cost; switch (p.decision_policy) {
                    case 'legacy': return [-cost];
                    case 'efficiency':
                    case 'resolution_first': return [net / cost];
                    case 'consequence_first': return [v, net / cost];
                    default: return [net];
                } })!;
            }
            else
                item = action?.kind === 'resolve' ? action.item! : best(known, v => [world?-estimatedCost(v):-v[1]])!;
            const [j, c, n, r] = item, cost = p.fR + c / p.kR, quotedCost=estimatedCost(item);
            if ((atRelease && eligible.length > 0) || (!atRelease && ((p.decision_policy === 'legacy' && value(j, W) > p.thetaR * estimatedCost(item)) || action?.kind === 'resolve'))) {
                spend(cost);
                Z += cost;
                known.splice(known.indexOf(item), 1);
                estimatedCosts.delete(item);
                const loss = invalidatedWork(p,j,exposed(),r), fraction=exposed()>0?loss/exposed():0;
                I -= fraction*I;
                if(gated) {openPending*=1-fraction; for(const b of pending)b.amount*=1-fraction;}
                const actual = world?Math.max(0,understoodRaw+=n)-T:Math.max(-T,n);
                T += actual;
                L += loss;
                N += actual;
                queue.resize(Math.max(0, T - exposed()));
                if (actual > 0)
                    for (const k of ids)
                        {const increase=uncertaintyShare*q[k]*p.density*actual;H[k]+=increase;if(world)world.advance(k,increase/q[k],0);}
                log('resolve', { channel: j, n: actual, rework: loss, ...(world?{cost,estimated_cost:quotedCost}:{}) });
                continue;
            }
        }
        if (atRelease) {
            if (Math.max(combined(H,0),combined(H,1)) <= -Math.log(p.CG) + 1e-10 && !eligible.length) {
                check(Math.abs(E - startE - B - D - F - Z - reviewEffort) < 1e-6 && Math.abs(I - startI - builtUnits + L) < 1e-6 && Math.abs(T - startT - N) < 1e-6, 'accounting');
                return result(true);
            }
            const sizes=Array.from({length:5},(_,j)=>detectionSize(j));
            const opt=acceptancePlan(p,sizes,H);
            if(opt?.length){const count=known.length;for(const [j,t] of opt){examine(j,t-detectionCost(p,j));if(known.length!==count)break;}continue;}
            const [j,x]=acceptanceIncrement(p,sizes,H);examine(j,x);
            continue;
        }
        const review = p.decision_policy === 'legacy' ? best(reviewCandidates(), a => [a.net]) : action?.kind === 'review' ? action : undefined;
        if (review) {
            examine(review.j, review.x);
            continue;
        }
        closeExamination();
        if(gated && W<=1e-9) {
            check(pending.length>0,'missing pending review');
            const until=trigger==='time'?Math.min(pending[0].ready,nextExamination*interval!):pending[0].ready;
            idleUntil(until);continue;
        }
        if (firstBuild === undefined) {
            firstBuild = E;
            firstCF = confidence(H,1);
        }
        const b = Math.min(W, trial - gross, gated?p.story_size-openPending:Infinity), cost = b / p.kB * currentMultiplier();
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
                if(gated) openOpportunities++;
                else {const j = 3; examine(j, 1 / p.kB, true);}
            }
        }
        if(gated && (openPending>=p.story_size-1e-9 || queue.remaining<=1e-9)) submit();
    }
    throw Error('step limit');
    } catch (e) {
        if (o.onPartial && e instanceof Error && ['resource limit','step limit'].includes(e.message)) o.onPartial(result(false), e.message);
        throw e;
    }
}
