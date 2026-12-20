import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
import {presetScenario,scenarioConfig,defaultEnvironment} from './report-configuration.mjs';
import {pairedDifference} from './paired-statistics.mjs';

const costs=[4,1,.25,.0625,.015625,0], sizeCosts=[4,.25,.015625,0], decays=[.025,.05], people=10, limit=50;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const quant=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]:null;
let simulations=0;
function run({size=200,decay=.025,rate=100,cost,trigger='economic',interval,seed,n}){
 const s=presetScenario('Matched','Agile','Continuously aligned');
 s.environment.confidence_decay=decay;
 s.capabilities.channels=s.capabilities.channels.map(c=>({...c,cost,rate}));
 s.strategy={...s.strategy,thetaI:1,thetaF:1,examination_trigger:trigger,examination_interval:interval};
 const job={size,people,environment:defaultEnvironment(),scenarios:[s],runs:n,seed,checkpoint:size/2,branches:0,expenditure_multiplier:limit};
 const p=scenarioConfig(job,s),runs=[];
 if(p.world_model!=='fixed_scope')throw Error('Batching report requires fixed scope');
 for(let i=0;i<n;i++){
  const ss=seed+i;simulations++;
  let lastE=0,gross=0,last=0,gaps=[],examinations=0;
  try{
   const r=simulate(p,ss,{budget:limit*size/p.kB,onEvent:e=>{
    // With variability disabled, the increment in expenditure of a build
    // event times build effectiveness equals gross building units.
    if(e.action==='build')gross+=(e.E-lastE)*p.kB;
    if(e.action==='review'){
     examinations++;
     if(gross-last>1e-7){gaps.push(gross-last);last=gross;}
    }
    lastE=e.E;
   }});
   if(gross-last>1e-7)gaps.push(gross-last);
   if(Math.abs(gross-r.building_units)>1e-6||Math.abs(gaps.reduce((a,b)=>a+b,0)-gross)>1e-6)throw Error('Batch accounting');
   runs.push({seed:ss,complete:true,adjusted:r.delivery_plus_remaining_build_effort,effort:r.effort,repair:r.qa_build_effort,build:r.building_units,gaps,meanGap:mean(gaps),examinations,panic:r.release_panic_days});
  }catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;runs.push({seed:ss,complete:false,reason:e.message});}
 }
 const ok=runs.filter(r=>r.complete),g=ok.flatMap(r=>r.gaps);
 return {size,decay,rate,cost,trigger,interval,seed,attempted:n,completed:ok.length,meanGap:mean(ok.map(r=>r.meanGap)),medianGap:quant(g,.5),p90Gap:quant(g,.9),batches:mean(ok.map(r=>r.gaps.length)),adjusted:mean(ok.map(r=>r.adjusted)),effort:mean(ok.map(r=>r.effort)),examinations:mean(ok.map(r=>r.examinations)),runs,config:p,link:'../playground.html#'+encodeURIComponent(JSON.stringify(job))};
}
// Replicate the initial observations with independent 96-seed blocks.
const sweep=decays.map(decay=>costs.map(cost=>run({decay,cost,seed:209000,n:96})));
const scale=decays.map(decay=>sizeCosts.map(cost=>run({size:400,decay,cost,seed:211000,n:48})));
// Optimize each scheduled family on a separate training block, not on the holdout.
const families={time:[.1,.25,.5,1,2,5,10,20,40],progress:[1,2.5,5,10,25,50,100]};
const comparisons=costs.map(cost=>{
 const train=Object.entries(families).flatMap(([trigger,intervals])=>intervals.map(interval=>run({cost,trigger,interval,seed:202000,n:12})));
 const best=Object.keys(families).map(trigger=>train.filter(r=>r.trigger===trigger&&r.completed===r.attempted).sort((a,b)=>a.adjusted-b.adjusted)[0]??null);
 const economic=run({cost,seed:203000,n:48});
 const scheduled=best.map(b=>b&&run({cost,trigger:b.trigger,interval:b.interval,seed:203000,n:48}));
 const pairs=scheduled.map(r=>r&&pairedDifference(r.runs,economic.runs,x=>x.adjusted));
 return {cost,train,economic,scheduled,pairs};
});
// Separately investigate effectiveness, without changing overhead or resolution.
const rates=[50,100,200], effectiveness=[.25,.015625].map(cost=>rates.map(rate=>run({cost,rate,seed:214000,n:48})));
const data={people,limit,costs,sizeCosts,decays,rates,sweep,scale,comparisons,effectiveness,simulations,metric:'Per project, mean of positive gross building gaps between deliberate examination actions (including the final building gap); mean across completed projects. Adjacent examinations with no building between them are one interruption. Incidental examination and code review are excluded.'};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/economics-of-batching.json',JSON.stringify(data));
for(const f of ['economics-of-batching.html','batching-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('Economics of batching: '+simulations+' simulations');
console.log(JSON.stringify({sweep:sweep.map(a=>a.map(r=>[r.completed,r.meanGap,r.adjusted])),scale:scale.map(a=>a.map(r=>[r.completed,r.meanGap])),effectiveness:effectiveness.map(a=>a.map(r=>[r.completed,r.meanGap,r.adjusted]))}));
