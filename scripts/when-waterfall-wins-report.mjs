import {pairedDifference} from './paired-statistics.mjs';
import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
import {defaultEnvironment,newScenario,presetScenario,scenarioConfig,priorityToSensitivity} from './report-configuration.mjs';
const people=10,n=16,seed=96000,limit=20,costs=[.25,1,4,8,16],decays=[0,.005,.01,.025,.05],sizes=[50,100,200,400],complexities=[.1,defaultEnvironment().requirements_complexity,.9];
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const cache=new Map();
function pair(size,cost,decay,complexity=undefined,scheduled=true){
 const key=JSON.stringify([size,cost,decay,complexity,scheduled]);if(cache.has(key))return cache.get(key);
 const scenarios=['Waterfall','Agile'].map(name=>{const s=newScenario(name);Object.assign(s.strategy,{thetaI:1,thetaF:priorityToSensitivity(name==='Waterfall'?10:1),thetaR:1});if(scheduled)Object.assign(s.strategy,{examination_trigger:name==='Waterfall'?'progress':'time',examination_interval:name==='Waterfall'?25:10});s.capabilities.channels=s.capabilities.channels.map(c=>({...c,cost}));return s;});
 const job={environment:{...defaultEnvironment(),confidence_decay:decay,...(complexity===undefined?{}:{requirements_complexity:complexity,code_complexity:complexity})},scenarios,size,people,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit};
 const results=scenarios.map(s=>{const p=scenarioConfig(job,s),runs=[];for(let i=0;i<n;i++){let r,complete=false,reason=null;try{r=simulate(p,seed+i,{budget:limit*p.T0/p.kB,onPartial:x=>r=x});complete=true;}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}runs.push({seed:seed+i,complete,reason,effort:r?.expenditure.total??null,repair:r?.audit?.repairEffort??null,scope:r?.implementation.understoodScope??null});}const ok=runs.filter(r=>r.complete);return {name:s.name,completed:ok.length,effort:mean(ok.map(r=>r.effort)),repair:mean(ok.map(r=>r.repair).filter(Number.isFinite)),adjusted:mean(ok.filter(r=>Number.isFinite(r.repair)).map(r=>r.effort+r.repair)),config:p,runs};});
 const [w,a]=results;for(const k of Object.keys(w.config))if(!['thetaF','examination_trigger','examination_interval'].includes(k)&&JSON.stringify(w.config[k])!==JSON.stringify(a.config[k]))throw Error('Unexpected scenario difference: '+k);const paired={delivery:pairedDifference(w.runs,a.runs,r=>r.effort),adjusted:pairedDifference(w.runs,a.runs,r=>Number.isFinite(r.effort)&&Number.isFinite(r.repair)?r.effort+r.repair:null)};const out={size,cost,decay,complexity:complexity??job.environment.requirements_complexity,results,paired,link:'../playground.html#'+encodeURIComponent(JSON.stringify(job))};cache.set(key,out);return out;
}
const grid=costs.map(c=>decays.map(d=>pair(200,c,d)));
const economicGrid=costs.map(c=>decays.map(d=>pair(200,c,d,undefined,false)));
const sizeGrid=sizes.map(s=>costs.map(c=>pair(s,c,0)));
const complexityGrid=complexities.map(q=>costs.map(c=>pair(200,c,.005,q)));
// Release-rule control: identical scenarios and matched seeds, changing only
// eligibility of known uncertainties at release. Extend the exploratory eight
// seeds to sixteen; report noncompletion rather than averaging survivors.
const releaseSeed=98100,releaseLimit=50,releaseSizes=[400,1600,3200];
const releaseComparison=releaseSizes.map(size=>{
 const scenarios=['permissive','strict'].flatMap(release=>[
  ['Economic Waterfall','Economic Waterfall','Senior'],
  ['Batched Waterfall','Waterfall (25% progress)','Senior'],
  ['Economic Agile','Economic Agile','Senior'],
  ['Cyclical Agile','Agile (10-day cycle)','Senior'],
  ['CA','Economic Agile','Continuously aligned']
 ].map(([name,process,capability])=>{
  const s=presetScenario(name+' · '+release,process,capability);
  s.process={...s.process,release_rule:release};return s;
 }));
 const job={environment:defaultEnvironment(),scenarios,size,people,runs:n,seed:releaseSeed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:releaseLimit};
 const results=scenarios.map((s,j)=>{
  const config=scenarioConfig(job,s),release=j<5?'permissive':'strict',runs=[];
  if(config.release_rule!==release)throw Error('Wrong release rule');
  for(let i=0;i<n;i++){
   let r,complete=false,reason=null;
   try{r=simulate(config,releaseSeed+i,{budget:releaseLimit*config.T0/config.kB,onPartial:x=>r=x});complete=true;}
   catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
   if(complete&&release==='strict'&&r.alignmentNeeds.openQuestions!==0)throw Error('Strict release left known uncertainties');
   runs.push({seed:releaseSeed+i,complete,reason,effort:r?.expenditure.total??null,open:r?.alignmentNeeds.openQuestions??null,repair:r?.audit?.repairEffort??null,CI:r?.confidence.existing??null,CF:r?.confidence.future??null});
  }
  const ok=runs.filter(r=>r.complete),avg=k=>ok.length===n?mean(ok.map(r=>r[k])):null;
  return {name:s.name.split(' · ')[0],release,config,completed:ok.length,effort:avg('effort'),open:avg('open'),repair:avg('repair'),runs};
 });
 for(let i=0;i<5;i++)for(const k of Object.keys(results[i].config))if(k!=='release_rule'&&JSON.stringify(results[i].config[k])!==JSON.stringify(results[i+5].config[k]))throw Error('Release control changed '+k);
 const paired=results.slice(0,5).map((r,i)=>({name:r.name,effort:pairedDifference(r.runs,results[i+5].runs,x=>x.effort)}));
 return {size,results,paired,links:[scenarios.slice(0,5),scenarios.slice(5)].map(scenarios=>'../playground.html#'+encodeURIComponent(JSON.stringify({...job,scenarios})))};
});
const data={people,n,seed,limit,costs,decays,sizes,complexities,grid,economicGrid,sizeGrid,complexityGrid,releaseSeed,releaseLimit,releaseSizes,releaseComparison,simulations:cache.size*2*n+releaseComparison.length*10*n};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/when-waterfall-wins.json',JSON.stringify(data));for(const f of ['when-waterfall-wins.html','waterfall-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('When Waterfall wins: '+data.simulations+' simulations');console.log(JSON.stringify(grid.map(a=>a.map(p=>p.results.map(r=>[r.completed,r.effort,r.repair])))));

