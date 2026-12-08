import { simulate, type Event } from '../model.js';
import { scenarioConfig, type Job } from './configuration.js';
export type Run = { scenario: number; seed: number; complete: boolean; effort?: number; days?: number; rework?: number; qa?: number; open?: number; questions?: number; reviews?: number; build?: number; detection?: number; resolution?: number; other?: number; error?: number; width?: number; coverage?: number; branchCompletion?: number; events?: Event[]; comparison?: Event[]; forecastSamples?: number[]; forecastAt?: number; reason?: string };
self.onmessage = (message: MessageEvent<Job>) => {
 const j=message.data;
 for(let s=0;s<j.scenarios.length;s++){
   const p=scenarioConfig(j,j.scenarios[s]);
   let traced=false;
   for(let i=0;i<j.runs;i++){
     const seed=j.seed+i; let row:Run={scenario:s,seed,complete:false};
     const comparison:Event[]=[];let forecastSamples:number[]|undefined,forecastAt:number|undefined;
     if(i===0)comparison.push({action:'initial',E:0,I:p.I0,T:p.T0,CI:p.CI0??0,CF:p.CF0??0});
     try{
       const r=simulate(p,seed,{trace:true,checkpoints:[j.checkpoint],branches:j.branches,onEvent:i===0?e=>comparison.push(e):undefined,onForecastSamples:(_checkpoint,expenditure,samples)=>{forecastSamples=samples.map(v=>v/p.R);forecastAt=expenditure/p.R}});
       const f=r.forecasts[0], usable=f && Number.isFinite(f.lo)&&Number.isFinite(f.hi)&&Number.isFinite(f.mean);
       row={scenario:s,seed,complete:true,effort:r.effort,days:r.days,rework:r.rework,qa:Number(r.qa_repair),open:Number(r.open_questions),questions:r.questions_I+r.questions_F,reviews:r.events?.filter(e=>e.action==='review').length??0,build:r.build,detection:r.detect_I+r.detect_F,resolution:r.resolution,other:Math.max(0,r.effort-r.build-r.detect_I-r.detect_F-r.resolution),error:usable?Math.abs(r.effort-f.mean):undefined,width:usable?f.hi-f.lo:undefined,coverage:usable?Number(r.effort>=f.lo&&r.effort<=f.hi):undefined,branchCompletion:f?.completion};
       if(!traced){row.events=r.events;traced=true;}
     }catch(e){row.reason=e instanceof Error?e.message:String(e);}
     if(i===0)row.comparison=comparison;
     row.forecastSamples=forecastSamples;row.forecastAt=forecastAt;
     self.postMessage({type:'run',row});
   }
 }
 self.postMessage({type:'done'});
};
