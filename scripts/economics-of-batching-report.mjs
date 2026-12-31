import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate,defaults} from '../dist/model.js';
import {newScenario,scenarioConfig,defaultEnvironment} from './report-configuration.mjs';
import {pairedDifference} from './paired-statistics.mjs';

const people=10, limit=50, size=200, decay=defaults.confidence_decay, trainingSeed=226000, validationSeed=227000, trainingN=24, validationN=64;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const quant=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]:null;
let simulations=0;
function run({size=200,decay=defaults.confidence_decay,rate=defaults.kD,cost,trigger='economic',interval,seed,n}){
 const s=newScenario('Batching comparison');
 s.environment.confidence_decay=decay;
 s.capabilities.channels=s.capabilities.channels.map(c=>({...c,cost,rate}));
 s.strategy={...s.strategy,thetaI:1,thetaF:1,examination_trigger:trigger,examination_interval:interval};
 const job={size,people,environment:defaultEnvironment(),scenarios:[s],runs:n,seed,checkpoint:size/2,branches:0,expenditure_multiplier:limit};
 const p=scenarioConfig(job,s),runs=[];
 if(p.world_model!=='fixed_scope')throw Error('Batching report requires fixed scope');
 for(let i=0;i<n;i++){
  const ss=seed+i;simulations++;
  let lastE=0,gross=0,last=0,gaps=[],examinations=0,periods=0,emptyPeriods=0,period=false,reviewed=false,previous;
  try{
   const r=simulate(p,ss,{budget:limit*size/p.kB,onEvent:e=>{
    if(e.action==='examination_period_start'){period=true;reviewed=false;periods++;}
    if(e.action==='examination_period_end'){if(period&&!reviewed)emptyPeriods++;period=false;}
    // With variability disabled, the increment in expenditure of a build
    // event times build effectiveness equals gross building units.
    if(e.action==='build')gross+=(e.expenditure-lastE)*p.kB;
    if(e.action==='review'){
     examinations++;if(period){const requiredAcquisition=e.channel===1&&previous?.open_implementation_needs===0&&previous.understoodScope>previous.acceptedWork+(previous.pendingWork??0)+1e-9;if(reviewed&&!requiredAcquisition)throw Error('Checkpoint executed more than one discretionary examination');reviewed=true;}
     if(gross-last>1e-7){gaps.push(gross-last);last=gross;}
    }
    lastE=e.expenditure;previous=e;
   }});
   if(gross-last>1e-7)gaps.push(gross-last);
   if(Math.abs(gross-r.implementation.builtUnits)>1e-6||Math.abs(gaps.reduce((a,b)=>a+b,0)-gross)>1e-6)throw Error('Batch accounting');
   if(emptyPeriods!==0)throw Error('A scheduled checkpoint skipped examination');
   runs.push({seed:ss,complete:true,periods,emptyPeriods,examinationEffort:r.expenditure.existingDetection+r.expenditure.futureDetection,buildingEffort:r.expenditure.building,resolutionEffort:r.expenditure.resolution,codeReviewEffort:r.reviews?.effort??0,adjusted:r.expenditure.includingRemainingBuild,effort:r.expenditure.total,repair:r.audit?.repairEffort,build:r.implementation.builtUnits,gaps,meanGap:mean(gaps),examinations,panic:r.release?.panicDays});
  }catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;runs.push({seed:ss,complete:false,reason:e.message});}
 }
 const ok=runs.filter(r=>r.complete),g=ok.flatMap(r=>r.gaps);
 return {size,decay,rate,cost,trigger,interval,seed,attempted:n,completed:ok.length,meanGap:mean(ok.map(r=>r.meanGap)),medianGap:quant(g,.5),p90Gap:quant(g,.9),batches:mean(ok.map(r=>r.gaps.length)),adjusted:mean(ok.map(r=>r.adjusted)),effort:mean(ok.map(r=>r.effort)),examinations:mean(ok.map(r=>r.examinations)),periods:mean(ok.map(r=>r.periods)),examinationEffort:mean(ok.map(r=>r.examinationEffort)),buildingEffort:mean(ok.map(r=>r.buildingEffort)),resolutionEffort:mean(ok.map(r=>r.resolutionEffort)),codeReviewEffort:mean(ok.map(r=>r.codeReviewEffort)),repair:mean(ok.map(r=>r.repair)),runs,config:p};
}

// Each step changes a single examination capability; implementation, resolution,
// environment and release criteria are unchanged, including between trigger families.
const families={progress:[100,50,25,10,5,2.5,1],time:[40,20,10,5,2,1,.5]};
const steps=[{cost:4,rate:defaults.kD},{cost:1,rate:defaults.kD},{cost:.25,rate:defaults.kD},{cost:.25,rate:Math.min(1,2*defaults.kD)},{cost:.015625,rate:Math.min(1,2*defaults.kD)}];
const stages=steps.map((step,index)=>{
 const byFamily={};
 for(const [trigger,intervals] of Object.entries(families)){
  const train=intervals.map(interval=>run({...step,trigger,interval,seed:trainingSeed,n:trainingN}));
  const winner=train.filter(r=>r.completed===r.attempted).sort((a,b)=>a.adjusted-b.adjusted)[0];
  if(!winner)throw Error('No complete training candidate');
  const validation=intervals.map(interval=>run({...step,trigger,interval,seed:validationSeed,n:validationN}));
  const selected=validation.find(r=>r.interval===winner.interval);
  byFamily[trigger]={train,validation,selectedInterval:winner.interval,selected};
 }
 const economic=run({...step,seed:validationSeed,n:validationN});
 const pairs=Object.fromEntries(Object.entries(byFamily).map(([f,g])=>[f,pairedDifference(g.selected.runs,economic.runs,x=>x.adjusted)]));
 const result={...step,byFamily,economic,pairs};
 console.log('Step '+index+': '+JSON.stringify({cost:step.cost,rate:step.rate,curves:Object.fromEntries(Object.entries(byFamily).map(([f,g])=>[f,g.validation.map(x=>[x.interval,x.completed,x.adjusted])])),selected:Object.fromEntries(Object.entries(byFamily).map(([f,g])=>[f,g.selectedInterval])),economic:[economic.completed,economic.adjusted,economic.meanGap],pairs:Object.fromEntries(Object.entries(pairs).map(([f,p])=>[f,[p.mean,p.lo,p.hi]]))}));
 return result;
});
const data={people,size,decay,limit,policy:'At every scheduled checkpoint, at least one deliberate examination must occur. A single discretionary examination is required at each checkpoint; its channel and size are chosen using a neutral expected-value score. Additional future-what examinations are mandatory when identified implementation is exhausted. Economic examination uses the existing on-demand rule.',families,trainingSeed,validationSeed,trainingN,validationN,stages,simulations,metric:'Delivery expenditure plus audit-estimated remaining corrective building effort (person-days); not full lifecycle cost.',gapMetric:'Mean positive gross building units between deliberate examinations, including final building segment; adjacent examinations without intervening building are one interruption. Excludes incidental examination and code review.'};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/economics-of-batching.json',JSON.stringify(data));
for(const f of ['economics-of-batching.html','batching-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('Economics of batching: '+simulations+' simulations');
