import type {Config} from './config.js';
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
    return affectedWork(size,questionComplexity(p,j))*severity;
}
/** Resolution work is determined at discovery, before team effectiveness and fixed overhead. */
export function resolutionWork(p:Config,j:number,size:number):number {
    return affectedWork(Math.max(0,size),questionComplexity(p,j));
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
export const detectionRate = (p: Config, j: number) => channel(p,j)?.rate ?? (isExisting(j) ? p.kDI : p.kDF) ?? p.kD;
// The configured decay rate is referenced to a ten-person team. Keep one environmental parameter.
export const effectiveConfidenceDecay=(p:Pick<Config,'confidence_decay'|'R'>)=>p.confidence_decay*p.R/10;
export const decay = (p:Config)=>Array.from({length:5},(_,j)=>j===2?0:uncertaintyShare*effectiveConfidenceDecay(p));
export function flow(H: number, a: number, b: number, x: number): [
    number,
    number
] { if (b === 0)
    return [H + a * x, 0]; const f = -Math.expm1(-b * x), after = H * (1 - f) + a / b * f; return [after, Math.max(0, H + a * x - after)]; }
