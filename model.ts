/** Continuous Alignment v0.26; pooled-resource engine, no runtime dependencies. */
export type EconomicTiming = 'repeated' | 'myopic';
export type ExaminationTrigger = 'economic' | 'progress' | 'time';
export interface ExaminationPolicyState { next: number; active: boolean; reviewed?: boolean; }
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
    /** Optional starting team estimate; T0 is the fixed true scope in fixed_scope mode. */
    initial_understood_scope?: number;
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
    /** Named timing method for fixed-scope economic legacy decisions. */
    economic_timing?: EconomicTiming;
    /** Percent of current known scope (progress) or elapsed days (time). */
    examination_interval?: number;
    /** Experimental scalar realized scope accounting; no pre-generated questions. */
    world_model?: 'legacy' | 'actual_scope' | 'fixed_scope';
    /** Experimental: extra existing-what confidence decay during building and resolution. */
    action_dependent_decay?: boolean;
    /** Experimental: transfer undiscovered-problem risk as remaining work is built. */
    risk_transfer_on_build?: boolean;
    release_rule: 'strict' | 'permissive';
    story_size: number;
    build_variability: number;
    /** 0 is fully local; 1 can affect the whole relevant work. */
    requirements_complexity: number;
    code_complexity: number;
}
export const defaults: Config = { T0: 200, R: 10, tG: 30, I0: 0, CI0: null, CF0: null, CG: .9, kB: 1, kD: 50, kR: 1, betaB: .05, fD: 4, fR: .25, confidence_decay: .025, thetaI: 1, thetaF: 1, thetaR: .25, density: .025, scope_change_magnitude: 1, decision_policy: 'legacy', economic_timing:'repeated', world_model: 'fixed_scope', action_dependent_decay: true, risk_transfer_on_build: true, release_rule: 'strict', story_size: 10, build_variability: 0, requirements_complexity: .5, code_complexity: .5 };
export const config = (overrides: Partial<Config> = {}): Config => ({ ...defaults, ...overrides });
const check = (condition: boolean, msg = 'invariant failed') => { if (!condition)
    throw Error(msg); };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const ids=[0,1,3,4];
const isExisting=(j:number)=>j===0||j===3||j===2;
const channel=(p:Config,j:number)=>p.channels?.[ids.indexOf(j)];
const uncertaintyShare=.5;
/** A revelation can correct an estimate, never create or destroy true scope. */
export function boundedScopeCorrection(j:number,magnitude:number,gap:number):number{
    return (j===2||ids.includes(j))?Math.sign(gap)*Math.min(Math.abs(gap),Math.abs(magnitude)):0;
}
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
// Cost-aware hazard allocation: the release target is a sum of what/how
// hazards, not two independent half-targets. At zero decay the interior
// optimum for two exponential acquisitions has inverse-rate-weighted hazards.
function hazardSplit(p:Config,S:number[],j:number,g:number):number {
 const b0=detectionRate(p,j)/S[j],b1=detectionRate(p,j+3)/S[j+3];
 const e0=decay(p)[j]/p.R/b0,e1=decay(p)[j+3]/p.R/b1;
 return Math.max(0,Math.min(g,e0+Math.max(0,g-e0-e1)*b1/(b0+b1)));
}
const orders=(xs:number[]):number[][]=>xs.length?xs.flatMap(j=>orders(xs.filter(k=>k!==j)).map(t=>[j,...t])):[[]];
const acceptanceOrders=orders(ids);
export function acceptancePlan(p:Config,S:number[],H:number[],quick=false):number[][]|null {
 const g=-Math.log(p.CG),a=decay(p).map(d=>d/p.R),noDrift=a.every(x=>x===0);
 if(Math.max(combined(H,0),combined(H,1))<=g+1e-12)return [];
 const clamp=(x:number)=>Math.max(0,Math.min(g,x));
 const candidates=(j:number)=>[...new Set([0,g,clamp(H[j]),clamp(g-H[j+3]),hazardSplit(p,S,j,g),...(noDrift?[]:[g*.2,g*.5,g*.8])])];
 let bestPlan:number[][]|null=null,bestCost=Infinity,bestSplit=[0,0],bestOrder=ids;
 const rate=ids.reduce((v,j)=>(v[j]=detectionRate(p,j)/S[j],v),Array(5).fill(0) as number[]);
 const fixed=ids.reduce((v,j)=>(v[j]=detectionCost(p,j),v),Array(5).fill(0) as number[]);
 const eq=rate.map((r,j)=>r>0?a[j]/r:Infinity);
 const overheadDrift=decay(p).map((d,j)=>d*fixed[j]/p.R);
 const timeTo=(h:number,j:number,goal:number)=>{
  if(h<=goal+1e-12)return 0;
  if(S[j]<=0||!(rate[j]>0)||eq[j]>=goal)return Infinity;
  return fixed[j]+Math.log((h+overheadDrift[j]-eq[j])/(goal-eq[j]))/rate[j]+1e-8;
 };
 function tryPlan(order:number[],split:number[]){
  const goals=[split[0],split[1],0,g-split[0],g-split[1]];
  let times=order.map(()=>0),feasible=true;
  for(let iter=0;iter<(noDrift?1:30);iter++){
   const prev=times.slice();let before=0;
   for(let i=0;i<order.length;i++){
    const j=order[i],after=sum(prev.slice(i+1)),target=goals[j]-a[j]*after;
    if(target< -1e-12){feasible=false;break;}
    times[i]=timeTo(H[j]+a[j]*before,j,Math.max(0,target));if(!Number.isFinite(times[i])){feasible=false;break;}before+=times[i];
   }
   if(!feasible||Math.max(...times.map((t,i)=>Math.abs(t-prev[i])))<1e-9)break;
  }
  if(!feasible||sum(times)>=bestCost)return;
  const hs=H.slice();for(let i=0;i<order.length;i++){const j=order[i],t=times[i];if(t===0)continue;const f=detectionCost(p,j);for(const k of ids)hs[k]=k===j?flow(hs[k]+a[k]*f,a[k],detectionRate(p,k)/S[k],t-f)[0]:hs[k]+a[k]*t;}
  if(Math.max(combined(hs,0),combined(hs,1))<=g+1e-9){bestCost=sum(times);bestPlan=order.map((j,i)=>[j,times[i]]).filter(x=>x[1]>0);bestSplit=split.slice();bestOrder=order;}
 }
 // With zero decay the feasible allocation candidates include each no-review
 // boundary and the analytic interior optimum, so order is immaterial.
 const xs=candidates(0),ys=candidates(1);
 for(const order of noDrift?[ids]:quick?[ids,[...ids].reverse(),[0,3,1,4],[3,0,4,1]]:acceptanceOrders)for(const x of xs)for(const y of ys)tryPlan(order,[x,y]);
 // With drift, refine the best feasible allocation and allow order changes.
 if(!quick&&!noDrift&&bestPlan!==null)for(const step of [g*.1,g*.025,g*.00625,g*.0015625]){
  const center=bestSplit.slice(),order=bestOrder;
  for(const dx of [-step,0,step])for(const dy of [-step,0,step])tryPlan(order,[clamp(center[0]+dx),clamp(center[1]+dy)]);
 }
 return bestPlan;
}
function acceptanceIncrement(p:Config,S:number[],H:number[]){
 const g=-Math.log(p.CG),a=decay(p).map(d=>d/p.R);
 const deficit=(h:number[])=>Math.max(0,combined(h,0)-g)+Math.max(0,combined(h,1)-g);
 const current=deficit(H);
 let chosen:[number,number]=[0,1/detectionRate(p,0)],score=-Infinity;
 // Only target pairs that are currently violating release. Include overhead and
 // collateral drift when picking the best feasible incremental acquisition.
 for(const j of ids){const pair=isExisting(j)?0:1;if(combined(H,pair)<=g+1e-12)continue;
  const b=detectionRate(p,j)/S[j],f=detectionCost(p,j),other=j<3?j+3:j-3;
  const remaining=Math.max(0,g-H[other]);const target=accept(p,S[j],H[j],j,remaining);
  const amounts=[.125/b,.5/b,1/b,2/b,4/b,...(Number.isFinite(target)&&target>f?[target-f]:[])];
  for(const x of amounts){const t=f+x,hs=H.map((h,k)=>k===j?flow(h+a[k]*f,a[k],b,x)[0]:h+a[k]*t);const net=(current-deficit(hs))/t;if(net>score){score=net;chosen=[j,x];}}
 }
 return chosen;
}
function compare(a: number[], b: number[]) { for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i])
        return a[i] - b[i];
} return 0; }
function best<T>(items: T[], rank: (x: T) => number[]) { let b: T | undefined; for (const x of items)
    if (b === undefined || compare(rank(x), rank(b)) > 0)
        b = x; return b; }
export function deliveryQuality(p: Config, I: number, T: number, H: number[], known: Mark[], seed: number) { const q = Array.from({length:5},(_,j)=>prior(p,j)[0]), audit = new Streams(seedOf(seed, 104729, 987654321)), latent: Mark[] = []; for (const j of ids)
    for (let k = audit.poisson(H[j] / q[j]); k > 0; k--)
        latent.push(draw(p, j, audit.q)); function evaluate(items: Mark[]) { let valid = I, scope = p.world_model==='fixed_scope'?p.T0:T, missing = 0, removed = 0, bugs = 0, changes = 0; for (const [j, , n, r] of items) {
    const loss = invalidatedWork(p,j,valid,r);
    valid -= loss;
    if(p.world_model!=='fixed_scope'){scope += Math.max(-scope, n);
    missing += Math.max(0, n);
    removed += Math.max(0, -n);}
    bugs += Number((p.world_model!=='fixed_scope'&&n > 0) || loss > 0);
    changes += Number((p.world_model!=='fixed_scope'&&n !== 0) || loss > 0);
} return { bugs, changes, invalidated: I - valid, scope_added: missing, scope_removed: removed, repair: Math.max(0, scope - valid), surplus: Math.max(0, valid - scope) }; } const out: Record<string, number> = { open_questions: known.length, known_U: 1 - known.reduce((v, m) => v * (1 - prior(p,m[0])[0]), 1), latent_questions: latent.length }; for (const [name, items] of [['known', known], ['latent', latent], ['qa', [...known, ...latent]]] as [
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
    /** Research-only: compare analytic cost of examining now or after building. */
    timingAnalytic?: boolean | 'resolution-aware' | 'repeated';
    /** Research-only: compare immediate review to postponing by one or more stories. */
    timingLookahead?: {samples:number; maxStories:number};
    /** Internal counterfactual first action, not a production timing policy. */
    timingFirstAction?: { review?: {j:number;x:number}; deferBuild?:number };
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
// Repeated-examination deterministic dynamic program. A numerical state grid
// approximates expected remaining expense for each what/how confidence pair.
// The live simulation never changes its discovery or cost mechanics.
type RepeatedTimingPlan={value:(A:number,h0:number,h1:number)=>number;actions:(A:number,W:number,step:number)=>{j:number,x:number}[]; evaluate:(A:number,W:number,h0:number,h1:number,step:number,action?:{j:number,x:number})=>number};
const repeatedPlanCache=new Map<string,RepeatedTimingPlan>();
function repeatedTimingPlan(p:Config,total:number,j0:number,goals:number[]):RepeatedTimingPlan{
    const key=JSON.stringify([p,total,j0,goals]);
    const cached=repeatedPlanCache.get(key);if(cached)return cached;
    const j1=j0+1, N=64, M=32, stride=M+1, cells=stride*stride;
    const a=decay(p)[j0]/p.R, goal=-Math.log(p.CG)*uncertaintyShare;
    const maxH=Math.max(4,p.density*total+4*a*total/p.kB);
    const floor=goal/4, logStep=Math.log1p(maxH/floor)/M;
    const H=Array.from({length:stride},(_,i)=>floor*Math.expm1(i*logStep));
    const V=new Float64Array((N+1)*cells);
    const m=Array.from({length:5},(_,j)=>prior(p,j));
    const factors=[.125,.25,.5,1,2,4];
    const sensitivity=(j:number)=>isExisting(j)?p.thetaI:p.thetaF;
    const relevant=(j:number,A:number)=>isExisting(j)?A:Math.max(0,total-A);
    const qsize=(j:number,A:number)=>examinationSize(relevant(j,A),questionComplexity(p,j));
    const response=(j:number,A:number)=>{
        const resolve=p.fR+resolutionWork(p,j,relevant(j,A))/p.kR;
        const c=questionComplexity(p,j), severity=m[j][2];
        const need=(p.thetaR*resolve*p.kB-m[j][1])/Math.max(1e-12,severity);
        let at=A;
        if(need>affectedWork(relevant(j,A),c)){
            if(isExisting(j)){const crossing=need<=1?need:c>0?Math.pow(need,1/c):Infinity;at=Math.min(total,Math.max(A,crossing));}
            else at=total;
        }
        // In permissive delivery, a known question may remain unresolved
        // if the same resolution eligibility rule never makes it worthwhile.
        // Its estimated corrective building, not its unspent resolution
        // expense, then contributes to the adjusted delivery objective.
        if(p.release_rule==='permissive'&&at===total&&
            (invalidatedWork(p,j,isExisting(j)?total:0,severity)+m[j][1])/p.kB<=p.thetaR*resolve)
            return invalidatedWork(p,j,total,severity)/p.kB;
        return resolve+invalidatedWork(p,j,at,severity)/p.kB;
    };
    function interp(t:number,x:number,y:number):number{
        const u=Math.max(0,Math.log1p(Math.max(0,x)/floor)/logStep),v=Math.max(0,Math.log1p(Math.max(0,y)/floor)/logStep);
        const i=Math.min(M-1,Math.floor(u)),j=Math.min(M-1,Math.floor(v)),f=u-i,g=v-j,k=t*cells+i*stride+j;
        return (1-f)*((1-g)*V[k]+g*V[k+1])+f*((1-g)*V[k+stride]+g*V[k+stride+1]);
    }
    function atProgress(A:number,x:number,y:number):number{
        const z=Math.max(0,Math.min(N,A/total*N)),i=Math.min(N-1,Math.floor(z)),f=z-i;
        return (1-f)*interp(i,x,y)+f*interp(i+1,x,y);
    }
    // The terminal calculation uses mandatory, unweighted examination expense and
    // expected corrective building remaining below the confidence threshold.
    const terminal=(j:number,h:number)=>{
        const s=qsize(j,total),effort=accept(p,s,h,j,goals[j]);
        if(!Number.isFinite(effort))return 50*total/p.kB;
        const f=detectionCost(p,j),b=detectionRate(p,j)/s;
        const [left,removed]=effort>0?flow(h+a*f,a,b,Math.max(0,effort-f)):[h,0];
        return effort+removed/m[j][0]*response(j,total)+left/m[j][0]*invalidatedWork(p,j,total,m[j][2])/p.kB;
    };
    for(let i=0;i<=M;i++)for(let k=0;k<=M;k++)V[N*cells+i*stride+k]=terminal(j0,H[i])+terminal(j1,H[k]);
    function transitions(A:number,b:number){
        const end=Math.min(total,A+b), spend=b/p.kB+(p.reviewRequired?reviewCost(p,p.story_size)*b/p.story_size:0);
        const drift=a*spend, transfer=p.risk_transfer_on_build?Math.min(1,b/Math.max(1e-9,total-A)):0;
        const codeRate=p.reviewRequired?(p.kDB??5):(p.kDB??detectionRate(p,3)*(p.incidentalScale??1));
        const incidental=j0===3?(-Math.expm1(b*Math.log1p(-p.betaB*(-Math.expm1(-codeRate/p.kB/qsize(3,end)))))):0;
        const incidentalCost=j0===3?response(2,end)/m[2][0]:0;
        const rr=[response(j0,A)/m[j0][0],response(j1,A)/m[j1][0]], beta=[detectionRate(p,j0)/qsize(j0,A),detectionRate(p,j1)/qsize(j1,A)];
        const choices=[{j:-1,x:0,expense:0,f:0,beta:0,drift:0,rr:0}];
        for(const [k,j] of [j0,j1].entries())for(const factor of factors){
            const x=factor/beta[k],f=detectionCost(p,j);
            choices.push({j,x,expense:sensitivity(j)*(f+x),f,beta:beta[k],drift:a*(f+x),rr:rr[k]});
        }
        return {choices,advance:(h0:number,h1:number,c:typeof choices[number]):[number,number,number]=>{
            let x=h0,y=h1,cost=c.expense;
            if(c.j>=0){
                const h=c.j===j0?x:y, [after,removed]=flow(h+a*c.f,a,c.beta,c.x);
                if(c.j===j0){x=after;y+=c.drift;}else{x+=A>0||p.CI0!==null?c.drift:0;y=after;}
                cost+=removed*c.rr;
            }
            x+=drift;
            if(j0===0&&p.action_dependent_decay)x+=Math.max(0,drift+Math.exp(-y)*Math.expm1(-drift));
            y+=drift;const moved=y*transfer;x+=moved;y-=moved;
            const removed=x*incidental;x-=removed;cost+=removed*incidentalCost;
            return [x,y,cost];
        }};
    }
    const step=total/N;
    for(let t=N-1;t>=0;t--){
        const tr=transitions(t*step,step);
        for(let i=0;i<=M;i++)for(let k=0;k<=M;k++){
            let best=Infinity;
            for(const c of tr.choices){const [x,y,cost]=tr.advance(H[i],H[k],c);const val=cost+interp(t+1,x,y);if(val<best)best=val;}
            V[t*cells+i*stride+k]=best;
        }
    }
    let lastLive:ReturnType<typeof transitions>|undefined,lastA=NaN,lastB=NaN;
    const live=(A:number,W:number,b:number)=>{
        A=Math.max(0,Math.min(total-1e-9,A));b=Math.min(W,b,total-A);
        if(!lastLive||lastA!==A||lastB!==b){lastA=A;lastB=b;lastLive=transitions(A,b);}
        return {A,b,tr:lastLive};
    };
    const result:RepeatedTimingPlan={value:atProgress,
        actions:(A,W,b)=>live(A,W,b).tr.choices.slice(1).map(c=>({j:c.j,x:c.x})),
        evaluate:(A,W,h0,h1,b,action)=>{
            const l=live(A,W,b),tr=l.tr;
            const c=action&&tr.choices.find(c=>c.j===action.j&&Math.abs(c.x-action.x)<1e-9);
            // A review in the other pair still consumes elapsed time and causes
            // collateral drift before building. Charge its cost only in its own pair.
            if(action&&!c){
                const d=a*(detectionCost(p,action.j)+action.x);
                if(A>0||p.CI0!==null)h0+=d;
                h1+=d;
            }
            const [x,y,cost]=tr.advance(h0,h1,c||tr.choices[0]);
            return cost+atProgress(l.A+l.b,x,y);
        }
    };
    if(repeatedPlanCache.size>=112)repeatedPlanCache.delete(repeatedPlanCache.keys().next().value!);
    repeatedPlanCache.set(key,result);return result;
}
export function simulate(p: Config, seed: number, o: Options = {}): Result {
    // v0.24: economic timing minimizes expected expenditure across repeated
    // examination opportunities. Scheduled timing is a separate mandatory cadence.
    if(o.timingAnalytic===undefined&&!o.timingLookahead&&!o.timingFirstAction&&p.world_model==='fixed_scope'&&
        (p.examination_trigger??'economic')==='economic'&&p.decision_policy==='legacy'&&(p.economic_timing??defaults.economic_timing)==='repeated')
        o={...o,timingAnalytic:'repeated'};
    check(p.economic_timing===undefined||p.economic_timing==='repeated'||p.economic_timing==='myopic','invalid economic timing policy');
    const trigger=p.examination_trigger??'economic', interval=p.examination_interval;
    const scheduled=trigger!=='economic', fixedScope=p.world_model==='fixed_scope', trackActual=fixedScope||p.world_model==='actual_scope';
    check(p.world_model===undefined||p.world_model==='legacy'||trackActual,'invalid world model');
    check(['economic','progress','time'].includes(trigger) &&
        (scheduled ? Number.isFinite(interval)&&interval!>=.01&&(trigger!=='progress'||interval!<=100) : interval===undefined), 'invalid examination policy');
    const restored=o.snapshot?.examination_policy_state;
    check(!scheduled||!o.snapshot||!!restored,'scheduled examination snapshot requires policy state');
    check(!restored||(scheduled&&Number.isSafeInteger(restored.next)&&restored.next>=0&&typeof restored.active==='boolean'&&(!restored.active||restored.next>0)),'invalid examination policy state');
    let nextExamination=restored?.next??0, examinationActive=restored?.active??false, examinationPeriods=0, periodReviewed=restored?.reviewed??false;
    const s = new DiscoveryStreams(seed), m = Array.from({length:5},(_,j)=>prior(p,j)), q = m.map(x => x[0]), d = decay(p);
    check(Number.isFinite(p.T0)&&p.T0>=0&&Number.isFinite(p.density)&&p.density>=0,'invalid size or density');
    check(Number.isFinite(p.betaB)&&p.betaB>=0&&p.betaB<=1,'invalid building confidence probability');
    check(Number.isFinite(p.scope_change_magnitude) && p.scope_change_magnitude >= 0 && Number.isFinite(p.confidence_decay) && p.confidence_decay >= 0 && p.R > 0 && p.kB > 0 && ids.every(j => detectionRate(p,j) > 0 && detectionCost(p,j) >= 0) && p.kR > 0 && Math.min(...q, m[2][0]) > 0 && p.thetaI > 0 && p.thetaF > 0 && p.CG > 0 && p.CG < 1 && p.story_size > 0 && p.build_variability >= 0 && p.build_variability < 1, 'invalid configuration');
    let I = o.snapshot?.I ?? p.I0, T = o.snapshot?.T ?? p.T0, H = o.snapshot?.H.slice() ?? Array.from({length:5},(_,j)=>{if(j===2)return 0;const c=isExisting(j)?p.CI0:p.CF0;return uncertaintyShare*(c===null?q[j]*p.density*(fixedScope?(isExisting(j)?I:Math.max(0,p.T0-I)):T):-Math.log(c));}), E = o.snapshot?.E ?? 0, known = o.snapshot?.known.map(x => [...x] as Mark) ?? [], gross = o.snapshot?.gross ?? 0, trial = o.snapshot?.trial ?? 1;
    if(fixedScope&&!o.snapshot){
        // The initial understood estimate uses the existing scope-change prior,
        // not a second random world or pre-generated list of uncertainties.
        const expectedCorrection=sum(scopeDistribution(p,1).map(([probability,change])=>probability*change));
        T=p.initial_understood_scope??Math.max(I,p.T0-H[1]/q[1]*expectedCorrection);
        check(Number.isFinite(T)&&T>=I,'invalid initial understood scope');
        if(H[0]+H[1]<=1e-12)check(Math.abs(T-p.T0)<1e-8,'perfect understanding requires the true scope estimate');
    }
    if(fixedScope&&o.snapshot){
        let gap=p.T0-T;
        for(const [j,,n] of known){check(Math.abs(n-boundedScopeCorrection(j,n,gap))<1e-8,'snapshot scope correction exceeds fixed target');gap-=n;}
    }
    const gated = p.reviewRequired ?? false, latency = p.tDB ?? 0, reviewerCost = p.fDB ?? .25, reviewRate = p.kDB ?? 5;
    check(!gated || (p.R >= 2 && Number.isFinite(latency) && latency >= 0 && Number.isFinite(reviewerCost) && reviewerCost > 0 && Number.isFinite(reviewRate) && reviewRate >= 0), 'invalid review configuration');
    let elapsed = o.snapshot?.elapsed ?? E/p.R, openPending = o.snapshot?.openPending ?? 0, openOpportunities = o.snapshot?.openOpportunities ?? 0;
    const pending = o.snapshot?.pending?.map(x=>({...x})) ?? [];
    const P = () => openPending + sum(pending.map(x=>x.amount));
    const exposed = () => I + P();
    examinationSize(1,p.requirements_complexity); examinationSize(1,p.code_complexity);
    // Only already-realized discoveries are counted. Undiscovered consequences are
    // still drawn by the existing stochastic examination mechanism, not seeded.
    let actualScope=fixedScope?p.T0:T+sum(known.map(item=>item[2]));
    const actualRemaining=()=>{
        // Existing unresolved consequences may require rebuilding. Reuse the
        // same invalidation formula as the audit, without generating any marks.
        let valid=exposed();
        for(const [j,,,r] of known)valid-=invalidatedWork(p,j,valid,r);
        return Math.max(0,Math.max(0,actualScope)-valid);
    };
    const actualState=()=>({actual_scope:Math.max(0,actualScope),actual_remaining_work:actualRemaining(),...(fixedScope?{actual_useful_work:Math.max(0,p.T0-actualRemaining()),actual_unnecessary_work:Math.max(0,exposed()-(p.T0-actualRemaining()))}:{})});
    const initialActual=trackActual?actualState():undefined;
    const detectionSize = (j:number) => examinationSize(isExisting(j) ? exposed() : T-exposed(),questionComplexity(p,j));
    const physicalSize = (j:number) => trackActual&&!isExisting(j)?examinationSize(actualRemaining(),questionComplexity(p,j)):detectionSize(j);
    const submit = () => { if(openPending > 1e-9) {pending.push({amount:openPending,ready:elapsed+latency,opportunities:openOpportunities});openPending=0;openOpportunities=0;} };
    const queue = o.snapshot?.queue?.copy() ?? new BuildQueue(p.story_size, Math.max(0, T - exposed())), startE = E, startI = exposed(), startT = T, budget = o.budget ?? 10 * p.T0 / p.kB;
    let carriedRate = o.snapshot?.carried_rate ?? null;
    const currentMultiplier = () => carriedRate ?? buildMultiplier(seed, Math.trunc(trial), p.build_variability);
    const startElapsed=elapsed; let reviewEffort=0, idleDays=0, reviewedBatches=0, peakPending=P(), pendingArea=0;
    const examination = [0,0,0,0,0];
    let B = 0, D = 0, F = 0, Z = 0, L = 0, N = 0, builtUnits = 0, firstBuild: number | undefined, firstCF: number | undefined;
    let timingDecisions=0, timingDeferrals=0, deferUntil=o.timingFirstAction?.deferBuild??0, forcedReview=o.timingFirstAction?.review, timingCommit=false;
    if(o.timingAnalytic)check(fixedScope&&!scheduled&&p.decision_policy==='legacy'&&(p.release_rule==='strict'||o.timingAnalytic==='repeated')&&!o.timingLookahead,'unsupported analytic timing configuration');
    if(o.timingLookahead)check(fixedScope&&!scheduled&&p.decision_policy==='legacy'&&p.release_rule==='strict'&&Number.isInteger(o.timingLookahead.samples)&&o.timingLookahead.samples>0&&Number.isInteger(o.timingLookahead.maxStories)&&o.timingLookahead.maxStories>0,'unsupported lookahead configuration');

    let firstImplementationEffort:number|undefined, firstImplementationDay:number|undefined, firstImplementationCI:number|undefined, firstImplementationCF:number|undefined;
    const events: Event[] = [], areas = [0, 0], gaps = [0, 0], counts = [0, 0, 0, 0, 0], forecasts: Forecast[] = [], cp = o.checkpoints ?? [];
    const checkpoints: ResearchCheckpoint[] = [];
    let ci = 0;
    const branches = o.branches ?? 0;
    const log = (action: string, kw: Record<string, number> = {}) => { if (o.trace || o.onEvent) {
        const event = { action, E, I, T, ...(gated?{P:P(), day:elapsed}:{}), CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), ...(trackActual?actualState():{}), ...kw };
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
    function spend(x: number, j = -1, built = 0, resolving = false) { if (E + x > budget + 1e-8)
        throw Error('resource limit'); const old = H.slice(); let removed = 0; for (const k of ids) {
        const [h, v] = flow(H[k], fixedScope&&isExisting(k)&&p.CI0===null&&exposed()<=1e-9&&built===0?0:d[k] / p.R, k === j && physicalSize(k) > 0 ? detectionRate(p,k) / physicalSize(k) : 0, x);
        H[k] = h;
        if (k === j)
            removed = v / q[k];
    }
    // During building or resolution only, add existing-what hazard at the
    // ordinary channel decay rate times (1 - future-what confidence).
    // Integrate over the action since future-what confidence itself decays.
    if(p.action_dependent_decay && (built>0 || resolving) && (!fixedScope||p.CI0!==null||exposed()>1e-9||built>0)){
        const a=d[1]*x/p.R;
        H[0]+=Math.max(0,a+Math.exp(-old[1])*Math.expm1(-a));
    }
    // Building moves exposure, not known questions. Conserve total hazard for
    // each what/how pair; use actual remaining work in the actual-scope world.
    if(p.risk_transfer_on_build && built>0){
        const remaining=trackActual?actualRemaining():Math.max(0,T-exposed());
        const fraction=remaining>0?Math.min(1,built/remaining):1;
        for(const j of [1,4]){
            const moved=H[j]*fraction;
            H[j]-=moved; H[j-1]+=moved;
        }
    }
    pendingArea += P()*x/p.R; if(gated) openPending += built; else I += built; peakPending=Math.max(peakPending,P()); for (const k of [0,1]) {
        const c = (confidence(old,k) + confidence(H,k)) / 2;
        areas[k] += x / p.R * c;
        gaps[k] += x / p.R * T * (1 - c);
    } E += x; elapsed += x/p.R; return removed; }
    function idleUntil(day:number) {
        const dt=Math.max(0,day-elapsed); check(dt>0,'nonpositive idle');
        pendingArea+=P()*dt;
        const old=H.slice();for(const k of ids)if(!fixedScope||!isExisting(k)||p.CI0!==null||exposed()>1e-9)H[k]+=d[k]*dt;for(const k of [0,1]){const c=(confidence(old,k)+confidence(H,k))/2;areas[k]+=dt*c;gaps[k]+=dt*T*(1-c);}
        elapsed+=dt; idleDays+=dt; log('wait_review',{duration:dt});
    }
    function completeReview() {
        const batch=pending[0]; check(batch.ready<=elapsed+1e-9,'review not ready');
        const cost=reviewCost(p,batch.amount); spend(cost); reviewEffort+=cost;
        // Feedback applies only after reviewer effort has been spent; confidence gain is independent of deliberate examination.
        const removed=H[3]*(-Math.expm1(-reviewRate*(batch.opportunities/p.kB)/detectionSize(3)));
        H[3]-=removed; const found=discover(2,removed/m[2][0]);
        pending.shift(); I+=batch.amount; reviewedBatches++; log('code_review',{accepted:batch.amount,found,cost});
    }
    function discover(j: number, v: number) { const n = s.poisson(j, Math.max(0, v)); counts[j] += n; for (let i = 0; i < n; i++)
        {
            const item=s.mark(p,j);
            if(trackActual){
                if(fixedScope){
                    // Revealed scope corrects a scalar estimate of the fixed target.
                    // Already discovered corrections are reserved until resolution.
                    const gap=p.T0-T-sum(known.map(item=>item[2]));
                    item[2]=boundedScopeCorrection(j,item[2],gap);
                }else actualScope+=item[2]; // historical realization mode
                known.push(item);
                item[1]=resolutionWork(p,j,isExisting(j)?exposed():actualRemaining());
            }else{
                item[1]=resolutionWork(p,j,isExisting(j)?exposed():T-exposed());known.push(item);
            }
        } return n; }
    function examine(j: number, x: number, incidental = false, physical = false) { if (incidental) {
        if (!T)
            return;
        const removed = H[j] * (-Math.expm1(-(p.kDB ?? (detectionRate(p,j) * (p.incidentalScale ?? 1))) * x / detectionSize(j)));
        H[j] -= removed;
        log('incidental', { channel: j, found: discover(2, removed / m[2][0]) });
        return;
    } const overhead=detectionCost(p,j); spend(overhead); examination[j]+=overhead; if(isExisting(j)) D+=overhead; else F+=overhead;
    const scale=trackActual&&!isExisting(j)?physicalSize(j)/detectionSize(j):1;
    const estimated=physical?x/scale:x;
    if(!physical)x*=scale;
    const removed=spend(x,j); examination[j]+=x; if(isExisting(j)) D+=x; else F+=x;
    const n=discover(j,removed);
        if(fixedScope&&(j===0||j===1)&&H[0]+H[1]<=1e-10){
            const correction=p.T0-T-sum(known.map(item=>item[2]));
            if(Math.abs(correction)>1e-9){T+=correction;N+=correction;queue.resize(Math.max(0,T-exposed()));}
        }
        log('review' , { channel: j, found: n, cost: x + overhead, ...(trackActual?{estimated_cost:estimated+overhead}:{}) }); }
    const value = (j: number, W: number) => (invalidatedWork(p,j,isExisting(j) ? exposed() : W,m[j][2]) + m[j][1]) / p.kB;
    const reviewCandidates = (mandatory=false) => { const actions: Candidate[] = []; if(scheduled&&(!mandatory||!examinationActive||periodReviewed))return actions; for (const j of ids) {
        if (T <= 1e-10 || (mandatory ? (isExisting(j)?exposed():T-exposed())<=1e-9 : H[j]<=0))
            continue;
        const v = value(j, Math.max(0, T - exposed())), theta = mandatory ? 1 : isExisting(j) ? p.thetaI : p.thetaF, b = detectionRate(p,j) / detectionSize(j), a = d[j] / p.R;
        for (const factor of [.125, .25, .5, 1, 2, 4]) {
            const x = factor / b, cost = detectionCost(p,j) + x, after = flow(H[j] + a * detectionCost(p,j), a, b, x)[0], benefit = Math.max(0, H[j] - after) / q[j] * v, net = benefit - theta * cost;
            if (net > 0 || mandatory)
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
    // Deterministic expected-cost comparison. No sampled futures, hidden
    // target, or changes to the simulated cost/decay/discovery mechanisms.
    // Approximate the cost of one intermediate examination and the same
    // remaining implementation/release with that examination later or omitted.
    function analyticReview(W:number):Candidate|undefined{
        if(W<=1e-9)return undefined;
        const A=exposed(), rate=d.map(v=>v/p.R);
        const theta=(j:number)=>isExisting(j)?p.thetaI:p.thetaF;
        const relevant=(j:number,a:number)=>isExisting(j)?a:Math.max(0,T-a);
        const size=(j:number,a:number)=>examinationSize(relevant(j,a),questionComplexity(p,j));
        const questionCost=(j:number,a:number)=>{
            const resolve=p.fR+resolutionWork(p,j,relevant(j,a))/p.kR;
            let at=a;
            if(o.timingAnalytic==='resolution-aware'){
                // Preserve the real resolution rule. A discovery does not
                // necessarily mean immediate resolution; its resolution
                // effort is fixed at discovery while affected work can grow.
                const need=(p.thetaR*resolve*p.kB-m[j][1])/m[j][2];
                const complexity=questionComplexity(p,j);
                if(need>affectedWork(relevant(j,a),complexity)){
                    if(isExisting(j)){
                        // Invert affectedWork(s,c)=min(s,s^c).
                        const crossing=need<=1?need:complexity>0?Math.pow(need,1/complexity):Infinity;
                        at=Math.min(T,Math.max(a,crossing));
                    }else at=T; // future-work value only falls as it is built
                }
            }
            return resolve+invalidatedWork(p,j,at,m[j][2])/p.kB;
        };
        function projectedBuild(h:number[],a:number,b:number):{h:number[];cost:number}{
            if(b<=0)return {h:h.slice(),cost:0};
            const cost=b/p.kB+(gated?reviewCost(p,p.story_size)*b/p.story_size:0);
            const next=h.map((v,j)=>v+rate[j]*cost);
            if(p.action_dependent_decay){const dt=rate[1]*cost;next[0]+=Math.max(0,dt+Math.exp(-h[1])*Math.expm1(-dt));}
            if(p.risk_transfer_on_build){const f=Math.min(1,b/Math.max(1e-9,T-a));for(const j of [1,4]){const moved=next[j]*f;next[j]-=moved;next[j-1]+=moved;}}
            // Expected incidental acquisition, aggregated at the end of this
            // projected build segment; its actual execution is unchanged.
            const r=gated?reviewRate:(p.kDB??detectionRate(p,3)*(p.incidentalScale??1));
            const found=next[3]*(-Math.expm1(b*Math.log1p(-p.betaB*(-Math.expm1(-r/p.kB/size(3,a+b))))));
            next[3]-=found;
            return {h:next,cost:found/q[2]*questionCost(2,a+b)};
        }
        function projectedExam(h:number[],a:number,j:number,x:number):{h:number[];cost:number}{
            const f=detectionCost(p,j),b=detectionRate(p,j)/size(j,a);
            const next=h.map((v,k)=>v+rate[k]*(f+x));
            const [after,removed]=flow(h[j]+rate[j]*f,rate[j],b,x);
            next[j]=after;
            // Every discovered question has resolution effort and expected
            // invalidation in the engine, including future-channel questions.
            // Actual required scope is fixed, so newly understood scope is
            // not counted as either new expenditure or an avoidable loss.
            return {h:next,cost:theta(j)*(f+x)+removed/q[j]*questionCost(j,a)};
        }
        function releaseCost(h:number[],a:number):number{
            const sizes=Array.from({length:5},(_,j)=>size(j,a));
            const plan=acceptancePlan(p,sizes,h,true);
            if(!plan)return Infinity;
            const next=h.slice();let result=0;
            for(const [j,effort] of plan){
                const f=detectionCost(p,j),b=detectionRate(p,j)/sizes[j];
                const [after,removed]=flow(next[j]+rate[j]*f,rate[j],b,Math.max(0,effort-f));
                for(const k of ids)next[k]=k===j?after:next[k]+rate[k]*effort;
                result+=effort+removed/q[j]*questionCost(j,a);
            }
            return result+sum(ids.map(j=>next[j]/q[j]*invalidatedWork(p,j,a,m[j][2])/p.kB));
        }
        const done=projectedBuild(H,A,W);
        const omit=done.cost+releaseCost(done.h,T);
        // Candidate timing grid is a numerical search, not a schedule.
        // A near-term step and progressively larger delays up to completion.
        const delays=[0,Math.min(W,1),...Array.from({length:7},(_,i)=>W*(i+1)/8)].filter(b=>b<W-1e-9);
        const states=delays.map(delay=>({delay,...projectedBuild(H,A,delay)}));
        let chosen:Candidate|undefined;
        for(const j of ids){
            let now=Infinity,bestLater=omit,nowX=0;
            for(const st of states){
                const a=A+st.delay, b=detectionRate(p,j)/size(j,a);
                if(st.h[j]<=1e-12)continue;
                for(const factor of [.125,.25,.5,1,2,4]){
                    const x=factor/b,exam=projectedExam(st.h,a,j,x),finish=projectedBuild(exam.h,a,W-st.delay);
                    const cost=st.cost+exam.cost+finish.cost+releaseCost(finish.h,T);
                    if(st.delay===0){if(cost<now){now=cost;nowX=x;}}
                    else bestLater=Math.min(bestLater,cost);
                }
            }
            const net=bestLater-now;
            if(net>1e-9&&nowX>0&&(!chosen||net>chosen.net))chosen={kind:'review',j,x:nowX,net,benefit:bestLater,cost:now};
        }
        return chosen;
    }
    function repeatedReview(W:number):Candidate|undefined{
        if(W<=1e-9)return undefined;
        // Scope is the observed estimate; round to a story for reusable numerical
        // tables, without changing the live understood or actual scope.
        const total=Math.max(p.story_size,Math.ceil(T/p.story_size)*p.story_size),A=exposed(),step=Math.min(W,trial-gross,gated?p.story_size-openPending:Infinity);
        const g=-Math.log(p.CG),S=ids.reduce((out,j)=>(out[j]=examinationSize(isExisting(j)?total:0,questionComplexity(p,j)),out),Array(5).fill(0) as number[]);
        const i=hazardSplit(p,S,0,g),f=hazardSplit(p,S,1,g);
        // Coordinate the two what/how dynamic programs through a small shared
        // allocation grid. Every allocation satisfies each combined target.
        // This is a value approximation, not a globally optimal joint DP.
        const allocations=[[i,f],[.95*g,.95*g],[.05*g,.05*g],[.95*g,.05*g],[.05*g,.95*g]];
        const plans=allocations.map(([x,y])=>[0,3].map(j=>repeatedTimingPlan(p,total,j,[x,y,0,g-x,g-y])));
        // Compare each immediate action against building using the same joint
        // continuation objective, with a fresh feasible allocation for each
        // resulting state. A review in either pair must pay for its drift in both.
        const continuation=(action?:{j:number,x:number})=>Math.min(...plans.map(pair=>pair.reduce((cost,plan,k)=>cost+plan.evaluate(A,W,H[k*3],H[k*3+1],step,action),0)));
        const wait=continuation();
        const choices=plans[0].flatMap(plan=>plan.actions(A,W,step)).map(action=>{
            const cost=continuation(action);
            return {...action,kind:'review' as const,cost,benefit:wait,net:wait-cost};
        }).filter(c=>c.net>1e-9);
        return best(choices,c=>[c.net]);
    }
    // Common-random-number counterfactuals, from observable project state.
    // The forecast uses the understood scope plus the prior expected as-yet
    // unrecognized correction, never actualScope, nor the actual future RNG.
    function chooseTiming(review:Candidate,W:number):number{
        const settings=o.timingLookahead!;
        const delays=[...new Set([...Array.from({length:settings.maxStories},(_,i)=>Math.min(W,p.story_size*(i+1))),W])].filter(x=>x>1e-9);
        const alternatives=[0,...delays];
        const costs=alternatives.map(()=>0);
        const decision=++timingDecisions;
        const expected=(j:number)=>sum(scopeDistribution(p,j).map(([pr,n])=>pr*n));
        const forecastScope=Math.max(1,T+sum([0,1].map(j=>(H[j]/q[j]+known.filter(m=>m[0]===j).length)*expected(j))));
        const fp:Config={...p,T0:forecastScope,initial_understood_scope:undefined};
        const cap=E+50*Math.max(1,forecastScope)/p.kB;
        for(let i=0;i<settings.samples;i++){
            // Choice-specific runs share seeds and a sampled observable-state
            // forecast. No actual latent marks are generated or stored here.
            const ss=1000003+7919*decision+104729*i, stream=new Streams(ss+1);
            let gap=forecastScope-T;
            const marks=known.map(([j,c])=>{const a=draw(fp,j,stream.q),n=boundedScopeCorrection(j,a[2],gap);gap-=n;return [j,c,n,a[3]] as Mark;});
            const snapshot:Snapshot={I,T,H,E,known:marks,gross,trial,queue,pending,openPending,openOpportunities,elapsed,carried_rate:gross>trial-1+1e-9?currentMultiplier():null};
            for(let k=0;k<alternatives.length;k++){
                const delay=alternatives[k];
                try{
                    const r=simulate(fp,ss,{snapshot,budget:cap,timingFirstAction:delay===0?{review:{j:review.j,x:review.x}}:{deferBuild:delay}});
                    costs[k]+=Number(r.delivery_plus_remaining_build_effort)-E;
                }catch(e){if(!(e instanceof Error)||!['resource limit','step limit'].includes(e.message))throw e;costs[k]+=cap-E;}
            }
        }
        let bestIndex=0;for(let k=1;k<costs.length;k++)if(costs[k]<costs[bestIndex])bestIndex=k;
        const delay=alternatives[bestIndex];
        log('timing_decision',{review_channel:review.j,delay_build_units:delay,immediate_estimated_cost:costs[0]/settings.samples,selected_estimated_cost:costs[bestIndex]/settings.samples});
        if(delay>0)timingDeferrals++;
        return delay;
    }
    function capture(nxt: number) { const fr = new Random(seedOf(seed, 7919, Math.trunc(nxt * 1000))), vals: number[] = [], dayVals:number[]=[]; for (let i = 0; i < branches; i++) {
        const ss = fr.below48(), stream = new Streams(ss + 1); let gap=p.T0-T; const marks = known.map(([j, c]) => { const a = draw(p, j, stream.q); const n=fixedScope?boundedScopeCorrection(j,a[2],gap):a[2]; gap-=n; return [j, c, n, a[3]] as Mark; });
        try {
            const result=simulate(p, ss, { snapshot: { I, T, H, E, known: marks, gross, trial, queue, pending, openPending, openOpportunities, elapsed, carried_rate: gross > trial - 1 + 1e-9 ? currentMultiplier() : null, ...(scheduled?{examination_policy_state:{next:nextExamination,active:examinationActive,reviewed:periodReviewed}}:{}) }, budget, timingAnalytic:o.timingAnalytic }); vals.push(result.effort); dayVals.push(result.days);
        }
        catch (e) {
            if (!(e instanceof Error) || !['resource limit', 'step limit'].includes(e.message))
                throw e;
            vals.push(Infinity); dayVals.push(Infinity);
        }
    } dayVals.sort((a,b)=>a-b); vals.sort((a, b) => a - b); o.onForecastSamples?.(nxt,E,vals.slice(),elapsed,dayVals.slice()); forecasts.push({ checkpoint: nxt, investment: I, expenditure: E, CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), mean: sum(vals.map(v => Math.min(budget, v))) / branches, lo: vals[Math.max(0, Math.ceil(.1 * branches) - 1)], hi: vals[Math.ceil(.9 * branches) - 1], completion: vals.filter(Number.isFinite).length / branches, ...(gated?{pending:P(),mean_days:dayVals.every(Number.isFinite)?sum(dayVals)/branches:Infinity,lo_days:dayVals[Math.max(0,Math.ceil(.1*branches)-1)],hi_days:dayVals[Math.ceil(.9*branches)-1]}:{}) }); }
    function result(complete: boolean): Result {
                const out: Result = { investment: I, scope: T, expenditure_limit: budget, examination_existing_what: examination[0], examination_future_what: examination[1], examination_existing_how: examination[3], examination_future_how: examination[4], discoveries_existing_what: counts[0], discoveries_future_what: counts[1], discoveries_existing_how: counts[3], discoveries_future_how: counts[4], effort: E, days: gated?elapsed:E/p.R, ...(gated?{review_effort:reviewEffort,idle_days:idleDays,reviewed_batches:reviewedBatches,peak_pending:peakPending,mean_pending:pendingArea/Math.max(1e-12,elapsed-startElapsed),pending_investment:P()}:{}), rework: L, newwork: N, build: B, detect_I: D, detect_F: F, resolution: Z, first_build: firstBuild ?? 0, first_CF: firstCF ?? confidence(H,1), questions_I: counts[0]+counts[2]+counts[3], questions_B: counts[2], questions_F: counts[1]+counts[4], CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), mean_CI: elapsed > startElapsed ? areas[0] / (gated?elapsed-startElapsed:(E-startE)/p.R) : 1, mean_CF: elapsed > startElapsed ? areas[1] / (gated?elapsed-startElapsed:(E-startE)/p.R) : 1, gap_I: gaps[0], gap_F: gaps[1], forecasts, ...(complete ? deliveryQuality(p, I, T, H, known, seed) : {open_questions:known.length}), stories_completed: queue.completed, stories_cancelled: queue.cancelled, stories_added: queue.added, building_units: builtUnits, ...(firstImplementationEffort===undefined?{}:{first_implementation_effort:firstImplementationEffort,first_implementation_day:firstImplementationDay,first_implementation_CI:firstImplementationCI,first_implementation_CF:firstImplementationCF,release_panic_effort:E-firstImplementationEffort,release_panic_pct:100*(E-firstImplementationEffort)/(p.T0/p.kB),release_panic_days:elapsed-firstImplementationDay!}) };
                if(scheduled)out.examination_periods=examinationPeriods;
                if(o.timingLookahead){out.timing_decisions=timingDecisions;out.timing_deferrals=timingDeferrals;}
                if(trackActual)Object.assign(out,actualState(),{initial_actual_scope:initialActual!.actual_scope,initial_actual_remaining_work:initialActual!.actual_remaining_work});
                if(fixedScope){
                    out.initial_understood_scope=startT;
                    // Audit estimates latent incorrect work once; there is no latent scope to add.
                    if(complete){
                        const remaining=Number(out.qa_repair);
                        out.actual_remaining_work=remaining;
                        out.actual_useful_work=p.T0-remaining;
                        out.actual_unnecessary_work=Math.max(0,I-Number(out.actual_useful_work));
                        out.total_building_waste_units=L+Number(out.actual_unnecessary_work);
                        out.actual_completion_fraction=p.T0>0?Number(out.actual_useful_work)/p.T0:1;
                        out.delivery_plus_remaining_build_effort=E+Number(out.qa_build_effort);
                    }
                }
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
            checkpoints.push({checkpoint:cp[ci], expenditure:E, build:B, detect_I:D, detect_F:F, resolution:Z, review_effort:reviewEffort, investment:I, scope:T, pending:P(),...(trackActual?actualState():{})});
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
                consumeDue();examinationActive=true;examinationPeriods++;periodReviewed=false;
                log('examination_period_start',{milestone,position:schedulePosition()});
            }
        }
        const action = !atRelease && p.decision_policy !== 'legacy' ? selectAction(W) : undefined, eligible = atRelease ? known.filter(([j, c]) => p.release_rule === 'strict' || value(j, W) > p.thetaR * (p.fR + c / p.kR)) : [];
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
                spend(cost,-1,0,true);
                Z += cost;
                known.splice(known.indexOf(item), 1);
                const loss = invalidatedWork(p,j,exposed(),r), fraction=exposed()>0?loss/exposed():0;
                I -= fraction*I;
                if(gated) {openPending*=1-fraction; for(const b of pending)b.amount*=1-fraction;}
                const actual = Math.max(-T, n);
                T += actual;
                // Normally resolution transfers an already-realized change into T.
                // If clipping prevents removing nonexistent scope, reconcile the
                // excess with the scalar so it cannot create phantom work.
                if(trackActual&&!fixedScope)actualScope+=actual-n;
                L += loss;
                N += actual;
                queue.resize(Math.max(0, T - exposed()));
                if (actual > 0 && !fixedScope)
                    for (const k of ids)
                        H[k] += uncertaintyShare*q[k] * p.density * actual;
                log('resolve', { channel: j, n: actual, rework: loss, ...(trackActual?{cost}:{}) });
                continue;
            }
        }
        if (atRelease) {
            if (Math.max(combined(H,0),combined(H,1)) <= -Math.log(p.CG) + 1e-10 && !eligible.length) {
                check(Math.abs(E - startE - B - D - F - Z - reviewEffort) < 1e-6 && Math.abs(I - startI - builtUnits + L) < 1e-6 && Math.abs(T - startT - N) < 1e-6, 'accounting');
                return result(true);
            }
            const sizes=Array.from({length:5},(_,j)=>physicalSize(j));
            const opt=acceptancePlan(p,sizes,H);
            if(opt?.length){const count=known.length;for(const [j,t] of opt){examine(j,t-detectionCost(p,j),false,true);if(known.length!==count)break;}continue;}
            const [j,x]=acceptanceIncrement(p,sizes,H);examine(j,x,false,true);
            continue;
        }
        if(forcedReview){const r=forcedReview;forcedReview=undefined;examine(r.j,r.x);if(scheduled)periodReviewed=true;continue;}
        // A scheduled checkpoint always executes one examination, independent of
        // the economic trigger or examination priorities. The neutral score only
        // allocates that examination to a channel and amount of investigation.
        const review = scheduled ? best(reviewCandidates(true),a=>[a.net]) : builtUnits+1e-9<deferUntil ? undefined : o.timingAnalytic==='repeated' ? repeatedReview(W) : o.timingAnalytic ? analyticReview(W) : p.decision_policy === 'legacy' ? best(reviewCandidates(), a => [a.net]) : action?.kind === 'review' ? action : undefined;
        if (review) {
            const delay=o.timingLookahead&&!timingCommit&&W>1e-9?chooseTiming(review,W):0;
            if(delay>0){deferUntil=builtUnits+delay;timingCommit=true;}
            else {timingCommit=false;examine(review.j, review.x);periodReviewed=true;continue;}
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
