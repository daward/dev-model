import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate,defaults} from '../dist/model.js';
import {newScenario,scenarioConfig} from './report-configuration.mjs';
import {listeningJob} from './listening-experiment.mjs';
const size=200,people=10,n=16,seed=95000,limit=20,priorities=[.05,.25,1,2,5,10],costs=[4,1,.25],decays=[.005,defaults.confidence_decay,.05];
const rateBefore=defaults.kD,rateAfter=Math.min(1,2*rateBefore);
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function run(cost,existing,future,decay,rate=rateBefore){
 const job=listeningJob({cost,existing,future,decay,n,seed,limit,scenarioFactory:newScenario}),s=job.scenarios[0];
 s.capabilities.channels=s.capabilities.channels.map(c=>({...c,rate}));
 const p=scenarioConfig(job,s),runs=[];
 for(let i=0;i<n;i++){let r,complete=false,reason=null;try{r=simulate(p,seed+i,{budget:limit*p.T0/p.kB,onPartial:x=>r=x});complete=true;}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
 runs.push({seed:seed+i,complete,reason,effort:r?.expenditure.total??null,build:r?.expenditure.building??null,examination:r? r.expenditure.existingDetection+r.expenditure.futureDetection:null,resolution:r?.expenditure.resolution??null,review:r?.reviews?.effort??null,repair:r?.audit?.repairEffort??null,panic:r?.release?.panicEffort??null,rework:r?.implementation.invalidatedWork??null,scope:r?.implementation.understoodScope??null});}
 const ok=runs.filter(r=>r.complete),avg=k=>mean(ok.map(r=>r[k]).filter(Number.isFinite));
 return {cost,existing,future,decay,completed:ok.length,attempted:n,effort:avg('effort'),build:avg('build'),examination:avg('examination'),resolution:avg('resolution'),review:avg('review'),repair:avg('repair'),adjusted:mean(ok.filter(r=>Number.isFinite(r.repair)).map(r=>r.effort+r.repair)),panic:avg('panic'),runs,config:p,link:'../playground.html#'+encodeURIComponent(JSON.stringify(job))};
}
const sweep=costs.map(cost=>priorities.map(p=>run(cost,p,p,defaults.confidence_decay)));
const focus=decays.map(decay=>[4,.25].map(cost=>[[.25,2],[2,2],[2,.25]].map(([e,f])=>run(cost,e,f,decay))));
const reciprocal=[.1,.2,.5,1,2,5,10].map(priority=>sweep[0].find(r=>r.existing===priority)??run(4,priority,priority,defaults.confidence_decay));
const effectiveness={rateBefore,rateAfter,n,seed,cells:focus[1].flat().map(r=>{
 const improved=run(r.cost,r.existing,r.future,r.decay,rateAfter);
 return {cost:r.cost,existing:r.existing,future:r.future,attempted:n,completed:improved.completed,baseline:r.effort,mean:improved.effort,efforts:improved.runs.map(x=>x.effort),config:improved.config};
})};
const data={size,people,n,seed,limit,priorities,costs,decays,sweep,focus,reciprocal,effectiveness};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/economics-of-listening.json',JSON.stringify(data));for(const f of ['economics-of-listening.html','listening-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('Economics of listening: '+(sweep.flat().length+focus.flat(2).length+3+effectiveness.cells.length)*n+' simulations');
console.log(JSON.stringify({sweep:sweep.map(a=>a.map(r=>[r.completed,r.effort,r.repair])),focus:focus.map(a=>a.map(b=>b.map(r=>[r.completed,r.effort,r.repair])))}));
