import type {Config} from './config.js';
import type {Options,Result,Snapshot,Forecast} from './types.js';
import {sum} from './common.js';
import {confidence} from './economics.js';
import {Random,seedOf,scopeDistribution,prior} from './random.js';
type Simulate=(p:Config,seed:number,o:Options)=>Result;

/** A forecast starts with observed needs, not hidden actual scope or resampled
 * consequences that have already been discovered. */
function forecastConfig(p:Config,{T,H,known}:Snapshot):Config {
    if(p.world_model!=='fixed_scope')return p;
    const discovered=sum(known.map(m=>m[2]));
    const undiscovered=sum([0,1].map(j=>H[j]/prior(p,j)[0]*sum(scopeDistribution(p,j).map(([pr,n])=>pr*n))));
    const gap=discovered<0?Math.min(discovered,discovered+undiscovered):Math.max(discovered,discovered+undiscovered);
    return {...p,T0:Math.max(1e-8,T+gap),initial_understood_scope:undefined};
}

export function captureForecast(p:Config,seed:number,o:Options,nxt:number,snapshot:Snapshot,budget:number,branches:number,fixedScope:boolean,gated:boolean,pendingInvestment:number,simulate:Simulate):Forecast {
 const {I,T,H,E,elapsed=E/p.R}=snapshot; const fp=forecastConfig(p,snapshot),fr = new Random(seedOf(seed, 7919, Math.trunc(nxt * 1000))), vals: number[] = [], dayVals:number[]=[]; for (let i = 0; i < branches; i++) {
        const ss=fr.below48();
        try {
            const result=simulate(fp, ss, { snapshot, budget, timingAnalytic:o.timingAnalytic }); vals.push(result.effort); dayVals.push(result.days);
        }
        catch (e) {
            if (!(e instanceof Error) || !['resource limit', 'step limit'].includes(e.message))
                throw e;
            vals.push(Infinity); dayVals.push(Infinity);
        }
    } dayVals.sort((a,b)=>a-b); vals.sort((a, b) => a - b); o.onForecastSamples?.(nxt,E,vals.slice(),elapsed,dayVals.slice()); return { checkpoint: nxt, investment: I, expenditure: E, CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), mean: sum(vals.map(v => Math.min(budget, v))) / branches, lo: vals[Math.max(0, Math.ceil(.1 * branches) - 1)], hi: vals[Math.ceil(.9 * branches) - 1], completion: vals.filter(Number.isFinite).length / branches, ...(gated?{pending:pendingInvestment,mean_days:dayVals.every(Number.isFinite)?sum(dayVals)/branches:Infinity,lo_days:dayVals[Math.max(0,Math.ceil(.1*branches)-1)],hi_days:dayVals[Math.ceil(.9*branches)-1]}:{ }) }; }
