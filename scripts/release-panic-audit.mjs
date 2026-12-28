import {writeFileSync,mkdirSync} from 'node:fs';
import {simulate} from '../dist/model.js';
import {defaultEnvironment,scenarioConfig} from './report-configuration.mjs';
import {presetScenario} from './report-configuration.mjs';
import {activityTrace,activities} from '../dist/ui/activity.js';
const size=400,people=10,seed=94000,n=96,limit=50;
const aligned=presetScenario('CA','Economic Agile','Continuously aligned');
const agile=presetScenario('Economic Agile','Economic Agile','Senior');
const waterfall=presetScenario('Economic Waterfall','Economic Waterfall','Senior');
function expensive(name,indices){const s=structuredClone(aligned);s.name=name;for(const i of indices)s.capabilities.channels[i].cost=4;return s;}
const wait=structuredClone(aligned);wait.name='CA, five-day review wait';wait.capabilities.tDB=5;
const progress=presetScenario('Waterfall','Waterfall (25% progress)','Senior');
const cycle=presetScenario('Agile','Agile (10-day cycle)','Senior');
const scenarios=[waterfall,agile,aligned,progress,cycle,expensive('Expensive existing what',[0]),expensive('Expensive future what',[1]),expensive('Expensive existing how',[2]),expensive('Expensive future how',[3]),expensive('Expensive existing',[0,2]),expensive('Expensive future',[1,3]),expensive('Expensive all',[0,1,2,3]),wait];
const job={environment:defaultEnvironment(),scenarios,size,people,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit};
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const q=(a,p)=>a.length?a.slice().sort((a,b)=>a-b)[Math.max(0,Math.ceil(p*a.length)-1)]:null;
const results=scenarios.map(s=>{
 const p=scenarioConfig(job,s),runs=[];
 for(let i=0;i<n;i++){
  const trace=activityTrace(people),events=[];let r,complete=false,reason=null;
  try{r=simulate(p,seed+i,{budget:limit*p.T0/p.kB,onEvent:e=>{trace.observe(e);events.push(e)},onPartial:x=>r=x});complete=true;}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
  if(!complete){runs.push({seed:seed+i,complete,reason});continue;}
  const first=r.release?.implementationDay,post=Array(activities.length).fill(0);
  for(const a of trace.finish(true).intervals)post[a.activity]+=Math.max(0,a.end-Math.max(a.start,first));
  if(Math.abs(post.reduce((a,b)=>a+b,0)-r.release?.panicDays)>1e-6)throw Error('Panic time mismatch');
  const effort=post.reduce((a,b,i)=>a+(activities[i]==='Waiting'?0:b*people),0);
  if(Math.abs(effort-r.release?.panicEffort)>1e-5)throw Error('Panic effort mismatch');
  const firstIndex=events.findIndex(e=>Math.abs(Number(e.day??e.expenditure/people)-first)<1e-9&&Math.abs(e.expenditure-r.release?.implementationEffort)<1e-7&&e.understoodScope-e.acceptedWork-Number(e.pendingWork??0)<1e-7);
  if(firstIndex<0)throw Error('Missing first implementation event');
  const after=events.slice(firstIndex+1);
  const tail=[-5,-2,-1,-.5,0].map(offset=>{const t=first+offset;const e=events.findLast(e=>Number(e.day??e.expenditure/people)<=t+1e-9);return e?{offset,CI:e.existingConfidence,CF:e.futureConfidence,remaining:Math.max(0,e.understoodScope-e.acceptedWork-Number(e.pendingWork??0))}:null;});
  runs.push({seed:seed+i,complete,panic:r.release?.panicDays,panicEffort:r.release?.panicEffort,effort:r.expenditure.total,qa:r.audit?.repairEffort,ci:r.release?.existingConfidenceAtImplementation,cf:r.release?.futureConfidenceAtImplementation,post,tail,firstIndex,postDiscoveries:after.reduce((v,e)=>v+Number(e.found??0),0),postResolution:after.filter(e=>e.action==='resolve').length,postInvalidation:after.reduce((v,e)=>v+Number(e.invalidatedWork??0),0),postScope:after.reduce((v,e)=>v+Number(e.n??0),0),trajectory:s.name==='CA'&&r.release?.panicDays>1?events.slice(firstIndex).map(e=>({day:Number(e.day??e.expenditure/people)-first,remaining:Math.max(0,e.understoodScope-e.acceptedWork-Number(e.pendingWork??0)),CI:e.existingConfidence,CF:e.futureConfidence,action:e.action,found:Number(e.found??0),rework:Number(e.invalidatedWork??0),scope:Number(e.n??0)})):undefined});
 }
 const ok=runs.filter(r=>r.complete);
 return {name:s.name,config:p,runs,completed:ok.length,attempted:n,mean:avg(ok.map(r=>r.panic)),effort:avg(ok.map(r=>r.effort)),median:q(ok.map(r=>r.panic),.5),p90:q(ok.map(r=>r.panic),.9),over1:ok.filter(r=>r.panic>1).length,ci:avg(ok.map(r=>r.ci)),cf:avg(ok.map(r=>r.cf)),both:ok.filter(r=>r.ci>=p.CG&&r.cf>=p.CG).length,post:activities.map((_,i)=>avg(ok.map(r=>r.post[i]))),tail:[0,1,2,3,4].map(i=>({offset:[-5,-2,-1,-.5,0][i],ci:avg(ok.flatMap(r=>r.tail[i]?[r.tail[i].existingConfidence]:[])),cf:avg(ok.flatMap(r=>r.tail[i]?[r.tail[i].futureConfidence]:[]))})),postDiscoveryRuns:ok.filter(r=>r.postDiscoveries>0).length,reopened:ok.filter(r=>r.post[0]>1e-9).length};
});
mkdirSync('dist/reports',{recursive:true});
writeFileSync('dist/reports/release-panic-audit.json',JSON.stringify({job,activities,results}));
console.log('Release panic audit: '+JSON.stringify(results.map(({runs,config,...r})=>r)));
console.log('CA outliers: '+JSON.stringify(results.find(r=>r.name==='CA').runs.filter(r=>r.panic>1).map(({trajectory,...r})=>r)));
