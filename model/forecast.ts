import type {Config} from './config.js';
import type {Options,Result,Snapshot,Forecast} from './types.js';
import type {Candidate} from './timing.js';
import {sum} from './common.js';
import {confidence,detectionSensitivity,detectionRate,examinationSize,questionComplexity,detectionDurations,ids,isExisting} from './economics.js';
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

/** Evaluate the legal next actions by actually simulating them from the
 * observed state. All branches use the same engine, including acquisition,
 * resolution, reviews, confidence decay, and release. No second cost model.
 * Branches continue with the existing neutral decision policy, without nesting
 * further forecasts. The sampled comparison is not a global optimization. */
export function chooseEconomicReview(p:Config,snapshot:Snapshot,simulate:Simulate,decision:number,samples=4):{review?:Candidate;wait:number;immediateCost?:number;selectedCost?:number} {
    const {T,I,H,E,queue}=snapshot;
    const A=I+(snapshot.openPending??0)+sum((snapshot.pending??[]).map(b=>b.amount));
    if(!queue?.items.length)return {wait:0};
    const build=queue.items[0].remaining;
    const actions=ids.flatMap(j=>{
        const scope=isExisting(j)?A:T-A;
        const rate=detectionRate(p,j)/examinationSize(scope,questionComplexity(p,j));
        if(scope<=1e-9||rate<=0||(H[j]<=1e-12&&(j!==1||queue.unidentified<=1e-9)))return [];
        // Coarser numerical search: small, medium, and large sessions.
        return detectionDurations(rate).filter((_,i)=>i%2===1).map(x=>({j,x}));
    });
    if(!actions.length)return {wait:queue.identified};
    const fp:Config={...forecastConfig(p,snapshot),thetaI:1,thetaF:1,thetaR:p.thetaR,
        thetaIW:1,thetaFW:1,thetaIH:1,thetaFH:1};
    const cap=E+10*Math.max(1,fp.T0)/p.kB;
    const costs=Array(actions.length+1).fill(0);
    let nextReview=queue.identified;
    for(let i=0;i<samples;i++){
        const ss=1000003+104729*i+7919*decision;
        for(let k=0;k<costs.length;k++){
            const action=k?actions[k-1]:undefined;
            let firstCost=0,firstReview=false;
            try{
                const result=simulate(fp,ss,{snapshot,budget:cap,timingAnalytic:false,
                    timingFirstAction:action?{review:action}:{deferBuild:build},
                    onEvent:e=>{
                        if(e.action!=='review'||firstReview)return;
                        firstReview=true;firstCost=Number(e.cost);
                        if(!action)nextReview=Math.min(nextReview,Math.max(build,e.I+Number(e.P??0)-A));
                    }});
                costs[k]+=Number(result.delivery_plus_remaining_build_effort)-E+(action?(detectionSensitivity(p,action.j)-1)*firstCost:0);
            }catch(e){if(!(e instanceof Error)||!['resource limit','step limit'].includes(e.message))throw e;costs[k]+=cap-E;}
        }
    }
    let best=0;for(let k=1;k<costs.length;k++)if(costs[k]<costs[best]-1e-9)best=k;
    const immediateCost=Math.min(...costs.slice(1))/samples,selectedCost=costs[best]/samples;
    return best?{wait:0,immediateCost,selectedCost,review:{kind:'review',...actions[best-1],net:(costs[0]-costs[best])/samples,benefit:costs[0]/samples,cost:costs[best]/samples}}:{wait:nextReview,immediateCost,selectedCost};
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
