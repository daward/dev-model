import {activityTrace,type ActivityRun} from './activity.js';
import { simulate, type Event } from '../model.js';
import { scenarioConfig, type Job } from './configuration.js';
import { forecastSchedule, type ForecastObservation } from './forecast-charts.js';
export type Run = { scenario: number; seed: number; complete: boolean; effort?: number; days?: number; rework?: number; qa?: number; open?: number; questions?: number; reviews?: number; build?: number; detection?: number; resolution?: number; other?: number; reviewEffort?:number; idleDays?:number; meanPending?:number; error?: number; width?: number; coverage?: number; branchCompletion?: number; events?: Event[]; comparison?: Event[]; forecastSamples?: number[]; forecastAt?: number; evolution?: ForecastObservation[]; reason?: string; activity?:ActivityRun };
export function executeExperiment(j:Job, emit:(row:Run)=>void):void {
 for(let s=0;s<j.scenarios.length;s++){
   const p=scenarioConfig(j,j.scenarios[s]),budget=(j.expenditure_multiplier??10)*p.T0/p.kB;
   let traced=false;
   for(let i=0;i<j.runs;i++){
     const seed=j.seed+i; let row:Run={scenario:s,seed,complete:false};
     const activity=activityTrace(p.R);const comparison:Event[]=[];const evolution:ForecastObservation[]=[];let forecastSamples:number[]|undefined,forecastAt:number|undefined;
     if(i===0)comparison.push({action:'initial',expenditure:0,acceptedWork:p.I0,understoodScope:p.T0,existingConfidence:p.CI0??0,futureConfidence:p.CF0??0});
     try{
       const r=simulate(p,seed,{budget,trace:true,checkpoints:i===0?[...new Set([...forecastSchedule(p.R,j.forecastInterval??1,budget/p.R),j.checkpoint])].sort((a,b)=>a-b):[j.checkpoint],branches:j.branches,onEvent:e=>{activity.observe(e);if(i===0)comparison.push(e);},onForecastSamples:(_checkpoint,expenditure,samples,elapsed,daySamples)=>{const days=daySamples??samples.map(v=>v/p.R),day=elapsed??expenditure/p.R;if(_checkpoint===j.checkpoint){forecastSamples=days;forecastAt=day;}if(i===0)evolution.push({day,samples:days});}});
       const f=r.forecasts.find(f=>f.checkpoint===j.checkpoint), usable=f && Number.isFinite(f.lowerEffort)&&Number.isFinite(f.upperEffort)&&Number.isFinite(f.meanEffort);
       row={scenario:s,seed,complete:true,effort:r.effort,days:r.days,rework:r.invalidatedWork,qa:Number(r.qa_repair),open:Number(r.open_questions),questions:r.existingQuestions+r.futureQuestions,reviews:r.events?.filter(e=>e.action==='review').length??0,build:r.buildingEffort,detection:r.existingDetectionEffort+r.futureDetectionEffort,resolution:r.resolutionEffort,reviewEffort:Number(r.reviewEffort??0),idleDays:Number(r.idle_days??0),meanPending:Number(r.mean_pending??0),other:Math.max(0,r.effort-r.buildingEffort-r.existingDetectionEffort-r.futureDetectionEffort-r.resolutionEffort-Number(r.reviewEffort??0)),error:usable?Math.abs(r.effort-f.meanEffort):undefined,width:usable?f.upperEffort-f.lowerEffort:undefined,coverage:usable?Number(r.effort>=f.lowerEffort&&r.effort<=f.upperEffort):undefined,branchCompletion:f?.completionFraction};
       if(!traced){row.events=r.events;traced=true;}
     }catch(e){row.reason=e instanceof Error?e.message:String(e);}
     if(i===0){row.comparison=comparison;row.evolution=evolution;}
     row.activity=activity.finish(row.complete);row.forecastSamples=forecastSamples;row.forecastAt=forecastAt;
     emit(row);
   }
 }
}
