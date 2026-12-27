import type {Config,Mark} from './config.js';
import {check} from './common.js';

export const ids=[0,1,3,4];
export const isExisting=(j:number)=>j===0||j===3||j===2;
const channel=(p:Config,j:number)=>p.channels?.[ids.indexOf(j)];
/** Inverse detection priority: lower sensitivity means greater willingness to spend. */
export function detectionSensitivity(p:Config,j:number):number {
    const value=j===0?p.thetaIW:j===1?p.thetaFW:j===3?p.thetaIH:j===4?p.thetaFH:undefined;
    return value ?? (isExisting(j)?p.thetaI:p.thetaF);
}
export const uncertaintyShare=.5;
/** A revelation can correct an estimate, never create or destroy true scope. */
export function boundedScopeCorrection(j:number,magnitude:number,gap:number):number{
    return (j===0||j===1)?Math.sign(gap)*Math.min(Math.abs(gap),Math.abs(magnitude)):0;
}
export const combined=(H:number[],j:number)=>H[j]+H[j+3];
export const confidence=(H:number[],j:number)=>Math.exp(-combined(H,j));
export const detectionCost = (p: Config, j: number) => channel(p,j)?.cost ?? (isExisting(j) ? p.fDI : p.fDF) ?? p.fD;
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
export const consequenceProbability=(j:number)=>j===0||j===3?.65:.25;
export function invalidatedWork(p:Config,j:number,size:number,severity:number):number {
    return Math.min(Math.max(0,size),affectedWork(size,questionComplexity(p,j))*severity);
}
/** Resolution work is determined at discovery, before team effectiveness and fixed overhead. */
export function resolutionWork(p:Config,j:number,size:number):number {
    return affectedWork(Math.max(0,size),questionComplexity(p,j));
}
/** Actual needs represent one resolution; expected forecast needs may represent
 * a fractional number, with their work and consequences already aggregated. */
export const resolutionExpense=(p:Config,item:Mark)=>(item[4]??1)*p.fR+item[1]/p.kR;
/** Value of a specific known consequence at delivery, not the prior mean of a channel. */
export function knownConsequenceValue(p:Config,item:Mark,exposed:number):number{
    const [j,,n,r]=item;
    return (invalidatedWork(p,j,exposed,r)+Math.abs(n))/p.kB;
}
export function resolveAtRelease(p:Config,item:Mark,exposed:number):boolean{
    return p.release_rule==='strict'||knownConsequenceValue(p,item,exposed)>p.thetaR*resolutionExpense(p,item);
}
/** Compare remaining expenditure if this known need is resolved now or at delivery.
 * Resolution work is already determined at discovery. A scope correction changes
 * the quantity still to build in both alternatives; it is not itself a saving.
 * Priority weights voluntary spending now; mandatory future expense is unweighted.
 * For permissive release, the omitted resolution retains corrective-build liability.
 */
export function knownResolutionEconomics(p:Config,item:Mark,A:number,T:number){
    const [j,c,n,r]=item, cost=resolutionExpense(p,item), corrected=Math.max(0,T+n), end=Math.max(A,T);
    const finish=(at:number)=>Math.max(0,corrected-at+invalidatedWork(p,j,at,r))/p.kB;
    const release=resolveAtRelease(p,item,end);
    const now=cost+finish(A), later=(release?cost:0)+(end-A)/p.kB+finish(end);
    const net=later-now+(1-p.thetaR)*cost;
    return {cost,now,later,net,benefit:net+p.thetaR*cost,release};
}
/** Expected incremental expense of discovering a question at A.
 * The fixed-scope timing model does not predict scope-estimate corrections.
 * Severity has a point mass at zero and a conditional uniform distribution.
 * Integrate exactly over the intervals on which the resolution choice and
 * cost are linear in severity, using the same known-question comparison.
 */
export function expectedResolutionExpense(p:Config,j:number,A:number,T:number):number{
    const c=resolutionWork(p,j,isExisting(j)?A:Math.max(0,T-A)),cost=p.fR+c/p.kR,
        early=affectedWork(A,questionComplexity(p,j)),late=affectedWork(Math.max(A,T),questionComplexity(p,j)),delta=late-early;
    const expense=(r:number)=>{
        const item:Mark=[j,c,0,r],choice=knownResolutionEconomics(p,item,A,T);
        if(A<T&&choice.net>1e-9)return cost+early*r/p.kB;
        return (choice.release?cost:0)+late*r/p.kB;
    };
    const breaks=[0,1];
    if(late>0)breaks.push(p.thetaR*cost*p.kB/late);
    if(delta>0)breaks.push((p.thetaR-1)*cost*p.kB/delta,p.thetaR*cost*p.kB/delta);
    const bounds=breaks.filter(x=>x>=0&&x<=1).sort((a,b)=>a-b);
    let integral=0;
    for(let i=1;i<bounds.length;i++)integral+=(bounds[i]-bounds[i-1])*expense((bounds[i]+bounds[i-1])/2);
    const prob=consequenceProbability(j);
    return (1-prob)*expense(0)+prob*integral;
}
/** Observed team-61 gross review-session P90/P10 = 147.2/6; rounded to 24.5. */
export const REVIEW_EFFORT_MAX_MULTIPLIER=24.5;
export interface NeedComplexity { requirements_complexity:number; code_complexity:number }
export function implementationComplexity(p:Config,amount:number,scope:number):NeedComplexity {
    const share=scope>0?Math.min(1,Math.max(0,amount/scope)):0;
    return {requirements_complexity:p.requirements_complexity*share,code_complexity:p.code_complexity*share};
}
/** Review cost depends on the completed need's own complexity, not the whole project's. */
export function reviewCost(p:Config,amount:number,complexity:NeedComplexity=implementationComplexity(p,amount,p.T0)):number {
    const minimum=p.fDB??.25;
    const multiplier=1+Math.max(0,amount)/p.kB*(1+complexity.requirements_complexity+complexity.code_complexity);
    return minimum*Math.min(REVIEW_EFFORT_MAX_MULTIPLIER,multiplier);
}
/** Reference: 200 units of relevant work, complexity 0.5, one active person-day. */
const DETECTION_REFERENCE_SIZE=Math.sqrt(200);
export const detectionEffectiveness = (p: Config, j: number) => channel(p,j)?.rate ?? (isExisting(j) ? p.kDI : p.kDF) ?? p.kD;
/** Convert a bounded fraction to the exponential rate used in confidence flow. */
export const detectionRate = (p: Config, j: number) => -Math.log1p(-Math.min(1-Number.EPSILON,detectionEffectiveness(p,j)))*DETECTION_REFERENCE_SIZE;
/** Translate old saved links without changing their original detection rates. */
export const legacyDetectionEffectiveness = (rate:number) => -Math.expm1(-rate/DETECTION_REFERENCE_SIZE);
// The configured decay rate is referenced to a ten-person team. Keep one environmental parameter.
export const effectiveConfidenceDecay=(p:Pick<Config,'confidence_decay'|'R'>)=>p.confidence_decay*p.R/10;
export const decay = (p:Config)=>Array.from({length:5},(_,j)=>j===2?0:uncertaintyShare*effectiveConfidenceDecay(p));
export function flow(H: number, a: number, b: number, x: number): [
    number,
    number
] { if (b === 0)
    return [H + a * x, 0]; const f = -Math.expm1(-b * x), after = H * (1 - f) + a / b * f; return [after, Math.max(0, H + a * x - after)]; }

/** Shared numerical search grid for active detection durations. */
export const detectionDurations=(rate:number)=>[.125,.25,.5,1,2,4].map(factor=>factor/rate);
/** Active detection duration with the lowest expenditure per expected fraction discovered. */
export function efficientDetectionEffort(rate:number,setup:number):number {
    let best=Infinity,effort=Infinity;
    for(const x of detectionDurations(rate)){
        const cost=(setup+x)/(-Math.expm1(-rate*x));
        if(cost<best){best=cost;effort=x;}
    }
    return effort;
}
