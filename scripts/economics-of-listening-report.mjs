import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
import {defaultEnvironment,newScenario,scenarioConfig,priorityToSensitivity} from './legacy-report-configuration.mjs';
const size=200,people=10,n=16,seed=95000,limit=20,priorities=[.05,.25,1,2,5,10],costs=[4,1,.25],decays=[.005,.025,.05];
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function run(cost,existing,future,decay){
 const s=newScenario('Agile','Agile','Traditional');
 Object.assign(s.strategy,{thetaI:priorityToSensitivity(existing),thetaF:priorityToSensitivity(future),thetaR:priorityToSensitivity(1)});
 Object.assign(s.capabilities,{fR:.25,kR:1,channels:Array.from({length:4},()=>({cost,rate:50}))});
 const job={environment:{...defaultEnvironment(),confidence_decay:decay,requirements_complexity:.5,code_complexity:.5,story_size:2.7},scenarios:[s],size,people,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit};
 const p=scenarioConfig(job,s),runs=[];
 for(let i=0;i<n;i++){let r,complete=false,reason=null;try{r=simulate(p,seed+i,{budget:limit*p.T0/p.kB,onPartial:x=>r=x});complete=true;}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
 runs.push({seed:seed+i,complete,reason,effort:r?.effort??null,build:r?.build??null,examination:r? r.detect_I+r.detect_F:null,resolution:r?.resolution??null,review:r?.review_effort??null,repair:r?.qa_build_effort??null,panic:r?.release_panic_effort??null,rework:r?.rework??null,scope:r?.scope??null});}
 const ok=runs.filter(r=>r.complete),avg=k=>mean(ok.map(r=>r[k]).filter(Number.isFinite));
 return {cost,existing,future,decay,completed:ok.length,attempted:n,effort:avg('effort'),build:avg('build'),examination:avg('examination'),resolution:avg('resolution'),review:avg('review'),repair:avg('repair'),adjusted:mean(ok.filter(r=>Number.isFinite(r.repair)).map(r=>r.effort+r.repair)),panic:avg('panic'),runs,config:p,link:'../#'+encodeURIComponent(JSON.stringify(job))};
}
const sweep=costs.map(cost=>priorities.map(p=>run(cost,p,p,.025)));
const focus=decays.map(decay=>[4,.25].map(cost=>[[.25,2],[2,2],[2,.25]].map(([e,f])=>run(cost,e,f,decay))));
const data={size,people,n,seed,limit,priorities,costs,decays,sweep,focus};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/economics-of-listening.json',JSON.stringify(data));for(const f of ['economics-of-listening.html','listening-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('Economics of listening: '+(sweep.flat().length+focus.flat(2).length)*n+' simulations');
console.log(JSON.stringify({sweep:sweep.map(a=>a.map(r=>[r.completed,r.effort,r.repair])),focus:focus.map(a=>a.map(b=>b.map(r=>[r.completed,r.effort,r.repair])))}));
