import {mkdirSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import {simulate,defaults} from '../dist/model.js';
import {newScenario,scenarioConfig,defaultEnvironment} from './report-configuration.mjs';
import assert from 'node:assert/strict';
import {pairedDifference} from './paired-statistics.mjs';

const people=10, limit=50, size=200, decay=defaults.confidence_decay, trainingSeed=226000, validationSeed=227000, trainingN=16, validationN=32;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const quant=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]:null;
let simulations=0,freshRuns=0;
const recorded=process.env.CA_BATCHING_CACHE?JSON.parse(readFileSync(process.env.CA_BATCHING_CACHE,'utf8')):null;
function run({size=200,decay=defaults.confidence_decay,rate=defaults.kD,cost,trigger='economic',interval,seed,n}){
 const s=newScenario('Batching comparison');
 s.capabilities.channels=s.capabilities.channels.map(c=>({...c,cost,rate}));
 s.strategy={...s.strategy,thetaI:1,thetaF:1,examination_trigger:trigger,examination_interval:interval};
 const job={size,people,environment:{...defaultEnvironment(),confidence_decay:decay},scenarios:[s],runs:n,seed,checkpoint:size/2,branches:0,expenditure_multiplier:limit};
 const p=scenarioConfig(job,s),runs=[];
 if(p.release_rule!=='strict')throw Error('Batching report requires strict release');
 const cached=recorded?.stages.flatMap(s=>s.rows).find(r=>r.cost===cost&&r.rate===rate&&r.size===size&&r.trigger===trigger&&r.interval===interval&&r.seed===seed);
 if(cached)assert.deepEqual(JSON.parse(JSON.stringify(p)),cached.config);
 if(p.world_model!=='fixed_scope')throw Error('Batching report requires fixed scope');
 for(let i=0;i<n;i++){
  const ss=seed+i;simulations++;
  const prior=cached?.runs[i];
  if(prior){assert.equal(prior.seed,ss);const {emptyPeriods,...observation}=prior;runs.push(observation);continue;}
  freshRuns++;
  let invalidated=0,gross=0,last=0,gaps=[],examinations=0,periods=0;
  try{
   const r=simulate(p,ss,{budget:limit*size/p.kB,onEvent:e=>{
    if(e.action==='resolve')invalidated+=Number(e.invalidatedWork??0);
    gross=e.acceptedWork+Number(e.pendingWork??0)+invalidated;
    if(e.action==='review'){
     examinations++;if(e.milestone!==undefined)periods++;
     if(gross-last>1e-7){gaps.push(gross-last);last=gross;}
    }
   }});
   if(gross-last>1e-7)gaps.push(gross-last);
   if(Math.abs(gross-r.implementation.builtUnits)>1e-6||Math.abs(gaps.reduce((a,b)=>a+b,0)-gross)>1e-6)throw Error('Batch accounting '+gross+' vs '+r.implementation.builtUnits);
   runs.push({seed:ss,complete:true,periods,examinationEffort:r.expenditure.existingDetection+r.expenditure.futureDetection,buildingEffort:r.expenditure.building,resolutionEffort:r.expenditure.resolution,codeReviewEffort:r.reviews?.effort??0,adjusted:r.expenditure.includingRemainingBuild,effort:r.expenditure.total,repair:r.audit?.repairEffort,build:r.implementation.builtUnits,gaps,meanGap:mean(gaps),examinations,panic:r.release?.panicDays});
  }catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;runs.push({seed:ss,complete:false,reason:e.message});}
 }
 const ok=runs.filter(r=>r.complete),g=ok.flatMap(r=>r.gaps);
 return {size,decay,rate,cost,trigger,interval,seed,attempted:n,completed:ok.length,meanGap:mean(ok.map(r=>r.meanGap)),medianGap:quant(g,.5),p90Gap:quant(g,.9),batches:mean(ok.map(r=>r.gaps.length)),adjusted:mean(ok.map(r=>r.adjusted)),effort:mean(ok.map(r=>r.effort)),examinations:mean(ok.map(r=>r.examinations)),periods:mean(ok.map(r=>r.periods)),examinationEffort:mean(ok.map(r=>r.examinationEffort)),buildingEffort:mean(ok.map(r=>r.buildingEffort)),resolutionEffort:mean(ok.map(r=>r.resolutionEffort)),codeReviewEffort:mean(ok.map(r=>r.codeReviewEffort)),repair:mean(ok.map(r=>r.repair)),runs,config:p};
}

// Compare schedule preferences, not compulsory isolated reviews. Choose an
// interval on the matched sweep, then compare that choice with on-demand
// detection using independent matched seeds. Do not repeat the entire grid.
const families={progress:[100,50,25,10,5,2.5,1],time:[40,20,10,5,2,1,.5]};
const steps=[{cost:4,rate:defaults.kD},{cost:1,rate:defaults.kD},{cost:.25,rate:defaults.kD},{cost:.25,rate:Math.min(1,2*defaults.kD)},{cost:.03125,rate:Math.min(1,2*defaults.kD)}];
const stages=[];
for(const step of steps){
 const byFamily={};
 for(const [trigger,intervals] of Object.entries(families)){
  const train=intervals.map(interval=>run({...step,trigger,interval,seed:trainingSeed,n:trainingN}));
  const winner=train.filter(r=>r.completed===r.attempted).sort((a,b)=>a.adjusted-b.adjusted)[0];
  if(!winner)throw Error('No complete sweep candidate');
  const selected=run({...step,trigger,interval:winner.interval,seed:validationSeed,n:validationN});
  byFamily[trigger]={train,validation:[selected],selectedInterval:winner.interval,selected};
  console.log(JSON.stringify({cost:step.cost,rate:step.rate,trigger,curve:train.map(r=>[r.interval,r.completed,r.adjusted,r.meanGap]),selected:[selected.interval,selected.completed,selected.adjusted,selected.meanGap]}));
 }
 const economic=run({...step,seed:validationSeed,n:validationN});
 const pairs=Object.fromEntries(Object.entries(byFamily).map(([f,g])=>[f,pairedDifference(g.selected.runs,economic.runs,x=>x.adjusted)]));
 stages.push({...step,byFamily,economic,pairs});
 console.log(JSON.stringify({cost:step.cost,rate:step.rate,economic:[economic.completed,economic.adjusted,economic.meanGap],pairs:Object.fromEntries(Object.entries(pairs).map(([f,p])=>[f,[p.mean,p.lo,p.hi]]))}));
 const data={people,size,decay,limit,families,trainingSeed,validationSeed,trainingN,validationN,stages,simulations,freshRuns,policy:'Scheduled milestones increase the economic value of initiating detection; all policies still allow on-demand detection outside those milestones. Sessions have a fixed elapsed duration, at least one 15-minute simulation interval.',metric:'Delivery expenditure plus audit-estimated remaining corrective building effort (person-days); not full lifecycle cost.',gapMetric:'Mean positive gross building units between completed deliberate detection sessions, including final building segment; simultaneous session completions are one boundary. Gross units include rework and parallel implementation.'};
 mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/economics-of-batching.json',JSON.stringify(data));
}
for(const f of ['economics-of-batching.html','batching-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('Economics of batching: '+simulations+' samples, '+freshRuns+' freshly simulated');
