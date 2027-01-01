import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import {simulate,defaults} from '../dist/model.js';
import {newScenario,scenarioConfig} from './report-configuration.mjs';
import {listeningJob} from './listening-experiment.mjs';
import {pairedDifference} from './paired-statistics.mjs';
const size=200,people=10,n=16,priorityN=80,seed=95000,limit=20,priorities=[.05,.25,1,2,5,10],costs=[4,1,.25],decays=[.005,defaults.confidence_decay,.05];
const rateBefore=defaults.kD,rateAfter=Math.min(1,2*rateBefore);
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const workload=({cost,existing,future=existing,decay=defaults.confidence_decay,rate=rateBefore,runsN=n,projectSize=size})=>{
 const job=listeningJob({cost,existing,future,decay,n:runsN,seed,limit,scenarioFactory:newScenario});
 job.size=projectSize;
 const s=job.scenarios[0];
 s.capabilities.channels=s.capabilities.channels.map(c=>({...c,rate}));
 return {job,config:scenarioConfig(job,s),link:'../playground.html#'+encodeURIComponent(JSON.stringify(job))};
};
const cache=new Map();
let simulations=0;
function simulateRuns({config,runsN}){
 const runs=[];
 for(let i=0;i<runsN;i++){
  let r,complete=false,reason=null;
  try{r=simulate(config,seed+i,{budget:limit*config.T0/config.kB,onPartial:x=>r=x});complete=true;}
  catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
  runs.push({seed:seed+i,complete,reason,effort:r?.expenditure.total??null,build:r?.expenditure.building??null,examination:r?r.expenditure.existingDetection+r.expenditure.futureDetection:null,resolution:r?.expenditure.resolution??null,review:r?.reviews?.effort??null,idle:r?.expenditure.idle??null,repair:r?.audit?.repairEffort??null,panic:r?.release?.panicEffort??null,rework:r?.implementation.invalidatedWork??null,scope:r?.implementation.understoodScope??null});
 }
 simulations+=runsN;
 return runs;
}
function run({cost,existing,future=existing,decay=defaults.confidence_decay,rate=rateBefore}){
 const {config,link}=workload({cost,existing,future,decay,rate});
 const key=JSON.stringify(config);
 if(cache.has(key))return cache.get(key);
 const runs=simulateRuns({config,runsN:n});
 const ok=runs.filter(r=>r.complete),avg=k=>mean(ok.map(r=>r[k]).filter(Number.isFinite));
 const result={cost,existing,future,decay,completed:ok.length,attempted:n,effort:avg('effort'),build:avg('build'),examination:avg('examination'),resolution:avg('resolution'),review:avg('review'),idle:avg('idle'),repair:avg('repair'),adjusted:mean(ok.filter(r=>Number.isFinite(r.repair)).map(r=>r.effort+r.repair)),panic:avg('panic'),runs,config,link};
 cache.set(key,result);
 return result;
}
// The separately conducted priority experiment uses matching seeds at both sizes.
// Pass its recorded outcomes to reuse them instead of running the same 1,120 cases again.
const recorded=process.env.CA_DETECTION_PRIORITY_CACHE?JSON.parse(readFileSync(process.env.CA_DETECTION_PRIORITY_CACHE,'utf8')):null;
if(recorded){assert.equal(recorded.n,priorityN);assert.equal(recorded.seed,seed);assert.equal(recorded.limit,limit);}
function priorityRun({projectSize,priority}){
 const {config,link}=workload({cost:4,existing:priority,projectSize,runsN:priorityN});
 const cached=recorded?.rows.find(r=>r.summary.size===projectSize&&r.summary.priority===priority);
 let runs;
 if(cached){
  assert.deepEqual(cached.config,config);
  assert.equal(cached.runs.length,priorityN);
  runs=cached.runs.map(({seed,complete,reason,effort,building,detection,resolution,review,idle,invalidated})=>({seed,complete,reason,effort,build:building,examination:detection,resolution,review,idle,rework:invalidated}));
  for(let i=0;i<priorityN;i++)assert.equal(runs[i].seed,seed+i);
  simulations+=runs.length;
 }else{
  runs=simulateRuns({config,runsN:priorityN}).map(({seed,complete,reason,effort,build,examination,resolution,review,idle,rework})=>({seed,complete,reason,effort,build,examination,resolution,review,idle,rework}));
 }
 const ok=runs.filter(r=>r.complete),avg=k=>mean(ok.map(r=>r[k]).filter(Number.isFinite));
 return {size:projectSize,cost:4,existing:priority,future:priority,decay:defaults.confidence_decay,completed:ok.length,attempted:priorityN,effort:avg('effort'),build:avg('build'),examination:avg('examination'),resolution:avg('resolution'),review:avg('review'),idle:avg('idle'),rework:avg('rework'),runs,config,link};
}
const prioritySweep=[size,400].map(projectSize=>{
 const rows=[.1,.2,.5,1,2,5,10].map(priority=>priorityRun({projectSize,priority}));
 const base=rows.find(r=>r.existing===1);
 for(const row of rows){const {differences,...paired}=pairedDifference(row.runs,base.runs,r=>r.effort,{resamples:8000});row.paired=paired;}
 return rows;
});
const reciprocal=prioritySweep[0];
const sweep=costs.map(cost=>priorities.map(p=>run({cost,existing:p})));
const focus=decays.map(decay=>[4,.25].map(cost=>[[.25,2],[2,2],[2,.25]].map(([existing,future])=>run({cost,existing,future,decay}))));
const effectiveness={rateBefore,rateAfter,n,seed,cells:focus[1].flat().map(r=>{
 const improved=run({cost:r.cost,existing:r.existing,future:r.future,decay:r.decay,rate:rateAfter});
 return {cost:r.cost,existing:r.existing,future:r.future,attempted:n,completed:improved.completed,baseline:r.effort,mean:improved.effort,efforts:improved.runs.map(x=>x.effort),config:improved.config};
})};
const data={size,people,n,priorityN,seed,limit,priorities,costs,decays,sweep,focus,reciprocal,prioritySweep,effectiveness,simulations};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/economics-of-listening.json',JSON.stringify(data));for(const f of ['economics-of-listening.html','listening-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('Economics of detection: '+simulations+' distinct simulations (including reused priority outcomes)');
