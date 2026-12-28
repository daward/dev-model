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
/** Preserve the old existing/future average (45%) without changing a
 * problem's severity when implementation transfers its risk. The v0.13
 * probabilities were illustrative, not calibrated. Incidental code review
 * (channel 2) is a separate discovery mechanism and retains its own prior. */
export const consequenceProbability=(j:number)=>j===2?.25:.45;
export function invalidatedWork(p:Config,j:number,size:number,severity:number):number {
    return Math.min(Math.max(0,size),affectedWork(size,questionComplexity(p,j))*severity);
}
/** Resolution work is determined at discovery, before team effectiveness and fixed overhead. */
export function resolutionWork(p:Config,j:number,size:number):number {
    return affectedWork(Math.max(0,size),questionComplexity(p,j));
}
/** The same resolution expense is used for decisions and execution. */
export const resolutionExpense=(p:Config,item:Mark)=>p.fR+item[1]/p.kR;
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
/** Shared feedback equation: completed implementation supplies review opportunities. */
export const reviewDiscoveryFraction=(p:Config,exposed:number,opportunities:number)=>
    -Math.expm1(-(p.kDB??5)*(opportunities/p.kB)/examinationSize(exposed,p.code_complexity));

/** Savings from finding a problem now rather than through later feedback or detection. */
export function detectionValue(p:Config,j:number,A:number,T:number,severity:number):number {
    const now:Mark=[j,resolutionWork(p,j,isExisting(j)?A:T-A),0,severity];
    const later:Mark=[j,resolutionWork(p,j,isExisting(j)||p.risk_transfer_on_build?T:0),0,severity];
    const early=knownResolutionEconomics(p,now,A,T);
    let waiting=knownResolutionEconomics(p,later,A,T).later;
    if(p.reviewRequired&&(j===3||(j===4&&p.risk_transfer_on_build))&&T>A){
        // Approximate feedback at the midpoint of its available exposure.
        // Future risk transfers during building, so on average it sees half
        // of the remaining review opportunities. Existing risk sees all.
        const available=(T-A)*(j===4?.5:1),at=T-available/2;
        const found=reviewDiscoveryFraction(p,at,p.betaB*available);
        const item:Mark=[2,resolutionWork(p,2,at),0,consequenceProbability(2)/2];
        const review=knownResolutionEconomics(p,item,at,T);
        const feedbackCost=(at-A)/p.kB+Math.min(review.now,review.later);
        // Mandatory code review is paid in either alternative.
        waiting+=found*(feedbackCost-waiting);
    }
    return Math.max(0,waiting-Math.min(early.now,early.later));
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
