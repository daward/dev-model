import assert from 'node:assert/strict';
import {simulate} from '../dist/model.js';
import {defaultEnvironment,scenarioConfig,presetScenario} from './report-configuration.mjs';
import {activityTrace} from '../dist/ui/activity.js';
export const people=10,seed=83000,limit=50;
export const scenarios=[
 presetScenario('Waterfall','Waterfall (25% progress)','Senior'),
 presetScenario('Agile','Agile (10-day cycle)','Senior'),
 presetScenario('CA','Economic Agile','Continuously aligned'),
];
export const economicAgile=presetScenario('Economic Agile','Economic Agile','Senior');
export const expensiveCA=structuredClone(scenarios[2]);
expensiveCA.name='Expensive all';
expensiveCA.capabilities.channels=expensiveCA.capabilities.channels.map(c=>({...c,cost:4}));
export const job=({size,scenarios,n=16})=>({environment:defaultEnvironment(),scenarios,size,people,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit});
export const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;

export function experiment({size,scenarios:ss=scenarios,n=16,trace=false,cached=[]}){
 const j=job({size,scenarios:ss,n});
 return ss.map(s=>{
  const config=scenarioConfig(j,s),runs=[],traces=[];
  const prior=cached.find(r=>r.name===s.name&&r.size===size);
  if(prior){
   const oldJob=JSON.parse(decodeURIComponent(prior.link.split('#')[1]));
   const oldScenario=oldJob.scenarios.find(x=>x.name===s.name);
   assert.deepEqual(scenarioConfig(oldJob,oldScenario),config);
   assert.equal(oldJob.seed,seed);assert.equal(oldJob.expenditure_multiplier,limit);
  }
  for(let i=0;i<n;i++){
   const old=prior?.runs[i];
   if(old&&(!trace||prior.traces[i])){
    assert.equal(old.seed,seed+i);runs.push(old);
    if(trace)traces.push(prior.traces[i]);
    continue;
   }
   const t=trace?activityTrace(people):null;let r,complete=false,reason=null;
   try{r=simulate(config,seed+i,{budget:limit*config.T0/config.kB,onEvent:t?e=>t.observe(e):undefined,onPartial:x=>r=x});complete=true;}
   catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
   if(t)traces.push(t.finish(complete));
   runs.push({seed:seed+i,complete,reason,days:r?.days??null,effort:r?.expenditure.total??null,panic:r?.release?.panicPercentage??null,panicDays:r?.release?.panicDays??null,panicEffort:r?.release?.panicEffort??null,first:r?.release?.implementationDay??null,ci:r?.release?.existingConfidenceAtImplementation??null,cf:r?.release?.futureConfidenceAtImplementation??null,qa:r?.audit?.repairEffort??null,open:r?.alignmentNeeds.openQuestions??null});
  }
  const ok=runs.filter(r=>r.complete),avg=k=>mean(ok.map(r=>r[k]).filter(Number.isFinite));
  return {name:s.name,size,config,completed:ok.length,attempted:n,days:avg('days'),panic:avg('panic'),panicDays:avg('panicDays'),effort:avg('effort'),qa:avg('qa'),open:avg('open'),ci:avg('ci'),cf:avg('cf'),both:ok.filter(r=>r.ci>=config.CG&&r.cf>=config.CG).length,runs,traces,link:'../playground.html#'+encodeURIComponent(JSON.stringify(j))};
 });
}
