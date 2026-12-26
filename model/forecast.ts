import type {Config,Mark} from './config.js';
import type {Options,Result,Snapshot,Forecast} from './types.js';
import type {Candidate} from './timing.js';
import {sum} from './common.js';
import {boundedScopeCorrection,confidence} from './economics.js';
import {Random,Streams,seedOf,scopeDistribution,draw} from './random.js';
import {IMPLEMENTATION_NEED_MEAN} from './build-queue.js';
type Simulate=(p:Config,seed:number,o:Options)=>Result;

export function chooseTiming(p:Config,settings:NonNullable<Options["timingLookahead"]>,review:Candidate,W:number,decision:number,snapshot:Snapshot,q:number[],simulate:Simulate,log:(action:string,kw:Record<string,number>)=>void):number{
 const {T,H,E,known}=snapshot;
        const delays=[...new Set([...Array.from({length:settings.maxStories},(_,i)=>Math.min(W,IMPLEMENTATION_NEED_MEAN*(i+1))),W])].filter(x=>x>1e-9);
        const alternatives=[0,...delays];
        const costs=alternatives.map(()=>0);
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
            const branchSnapshot:Snapshot={...snapshot,known:marks};
            for(let k=0;k<alternatives.length;k++){
                const delay=alternatives[k];
                try{
                    const r=simulate(fp,ss,{snapshot:branchSnapshot,budget:cap,timingFirstAction:delay===0?{review:{j:review.j,x:review.x}}:{deferBuild:delay}});
                    costs[k]+=Number(r.delivery_plus_remaining_build_effort)-E;
                }catch(e){if(!(e instanceof Error)||!['resource limit','step limit'].includes(e.message))throw e;costs[k]+=cap-E;}
            }
        }
        let bestIndex=0;for(let k=1;k<costs.length;k++)if(costs[k]<costs[bestIndex])bestIndex=k;
        const delay=alternatives[bestIndex];
        log('timing_decision',{review_channel:review.j,delay_build_units:delay,immediate_estimated_cost:costs[0]/settings.samples,selected_estimated_cost:costs[bestIndex]/settings.samples});
        return delay;
    }
export function captureForecast(p:Config,seed:number,o:Options,nxt:number,snapshot:Snapshot,budget:number,branches:number,fixedScope:boolean,gated:boolean,pendingInvestment:number,simulate:Simulate):Forecast {
 const {I,T,H,E,known,elapsed=E/p.R}=snapshot; const fr = new Random(seedOf(seed, 7919, Math.trunc(nxt * 1000))), vals: number[] = [], dayVals:number[]=[]; for (let i = 0; i < branches; i++) {
        const ss = fr.below48(), stream = new Streams(ss + 1); let gap=p.T0-T; const marks = known.map(([j, c]) => { const a = draw(p, j, stream.q); const n=fixedScope?boundedScopeCorrection(j,a[2],gap):a[2]; gap-=n; return [j, c, n, a[3]] as Mark; });
        try {
            const result=simulate(p, ss, { snapshot: {...snapshot, known: marks}, budget, timingAnalytic:o.timingAnalytic }); vals.push(result.effort); dayVals.push(result.days);
        }
        catch (e) {
            if (!(e instanceof Error) || !['resource limit', 'step limit'].includes(e.message))
                throw e;
            vals.push(Infinity); dayVals.push(Infinity);
        }
    } dayVals.sort((a,b)=>a-b); vals.sort((a, b) => a - b); o.onForecastSamples?.(nxt,E,vals.slice(),elapsed,dayVals.slice()); return { checkpoint: nxt, investment: I, expenditure: E, CI: confidence(H,0), CF: confidence(H,1), CIwhat:Math.exp(-H[0]), CIhow:Math.exp(-H[3]), CFwhat:Math.exp(-H[1]), CFhow:Math.exp(-H[4]), mean: sum(vals.map(v => Math.min(budget, v))) / branches, lo: vals[Math.max(0, Math.ceil(.1 * branches) - 1)], hi: vals[Math.ceil(.9 * branches) - 1], completion: vals.filter(Number.isFinite).length / branches, ...(gated?{pending:pendingInvestment,mean_days:dayVals.every(Number.isFinite)?sum(dayVals)/branches:Infinity,lo_days:dayVals[Math.max(0,Math.ceil(.1*branches)-1)],hi_days:dayVals[Math.ceil(.9*branches)-1]}:{ }) }; }
