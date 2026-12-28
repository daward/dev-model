import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
import {defaultEnvironment,scenarioConfig} from './report-configuration.mjs';
import {presetScenario} from './report-configuration.mjs';
import {activityTrace,bucketActivity,activeActivityRuns,activities} from '../dist/ui/activity.js';
const sizes=[100,200,400,800],people=10,seed=83000,limit=50;
const scenarios=[presetScenario('Waterfall','Waterfall (25% progress)','Senior'),presetScenario('Agile','Agile (10-day cycle)','Senior'),presetScenario('CA','Economic Agile','Continuously aligned')];
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const job=(size,ss=scenarios,n=16,cutoff=limit)=>({environment:defaultEnvironment(),scenarios:ss,size,people,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:cutoff});
const link=j=>'../playground.html#'+encodeURIComponent(JSON.stringify(j));
function experiment(size,ss=scenarios,n=16,cutoff=limit,trace=false){
 const j=job(size,ss,n,cutoff);
 return ss.map(s=>{
  const p=scenarioConfig(j,s),runs=[],traces=[];
  for(let i=0;i<n;i++){
   const t=activityTrace(people);let r,complete=false,reason=null;
   try{r=simulate(p,seed+i,{budget:cutoff*p.T0/p.kB,onEvent:trace?e=>t.observe(e):undefined,onPartial:x=>r=x});complete=true;}
   catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
   if(trace)traces.push(t.finish(complete));
   runs.push({seed:seed+i,complete,reason,days:r?.days??null,effort:r?.expenditure.total??null,panic:r?.release?.panicPercentage??null,panicDays:r?.release?.panicDays??null,panicEffort:r?.release?.panicEffort??null,first:r?.release?.implementationDay??null,ci:r?.release?.existingConfidenceAtImplementation??null,cf:r?.release?.futureConfidenceAtImplementation??null,qa:r?.audit?.combined.repair??null,open:r?.alignmentNeeds.openQuestions??null});
  }
  const ok=runs.filter(r=>r.complete),avg=k=>mean(ok.map(r=>r[k]).filter(v=>v!==null));
  return {name:s.name,size,completed:ok.length,attempted:n,days:avg('days'),panic:avg('panic'),panicDays:avg('panicDays'),effort:avg('effort'),qa:avg('qa'),open:avg('open'),under10:runs.filter(r=>r.complete&&r.panic!==null&&r.panic<=10).length,runs,traces,link:link(j)};
 });
}
const scale=sizes.map(size=>experiment(size,scenarios,16,limit,size===400));
const permissive=experiment(400,scenarios.map(s=>({...structuredClone(s),process:{...s.process,release_rule:'permissive'}})),16,limit);
const profile=scale[2],maxDay=Math.ceil(Math.max(...profile.flatMap(r=>r.traces.map(t=>t.end)))/30)*30,bins=100;
for(const r of profile){r.activity=bucketActivity(r.traces,maxDay,bins);r.active=activeActivityRuns(r.traces,maxDay,bins);}
const qualities=[{key:'confidence_decay',label:'Daily confidence decay rate',values:[.005,.025,.05,.1]},{key:'code_complexity',label:'Code complexity',values:[.2,.5,.8]},{key:'requirements_complexity',label:'Requirements complexity',values:[.2,.5,.8]},{key:'scope_change_magnitude',label:'Scope change magnitude (multiplier)',values:[0,1,2]}].map(q=>({...q,results:q.values.map(v=>experiment(200,scenarios.map(s=>({...structuredClone(s),environment:{...s.environment,[q.key]:v}})),12))}));
const reductions=[1,2,4,8,16],decays=[.005,.025,.05,.1];
const cheaper=decays.map(decay=>reductions.map(factor=>{const s=presetScenario('Agile','Economic Agile','Senior');s.environment.confidence_decay=decay;s.capabilities.fR/=factor;s.capabilities.kR*=factor;s.capabilities.channels=s.capabilities.channels.map(c=>({...c,cost:c.cost/factor}));return experiment(200,[s],8,10)[0];}));
const base=presetScenario('Agile','Economic Agile','Senior'),aligned=presetScenario('CA','Economic Agile','Continuously aligned');
const variant=(name,edit)=>{const s=structuredClone(base);s.name=name;edit(s);return s;};
const mechanismScenarios=[base,variant('Cheaper examination',s=>s.capabilities.channels=s.capabilities.channels.map((c,i)=>({...c,cost:aligned.capabilities.channels[i].cost}))),variant('More effective examination',s=>s.capabilities.channels=s.capabilities.channels.map((c,i)=>({...c,rate:aligned.capabilities.channels[i].rate}))),variant('Cheaper resolution',s=>s.capabilities.fR=aligned.capabilities.fR),variant('More effective resolution',s=>s.capabilities.kR=aligned.capabilities.kR),aligned,variant('CA, permissive release',s=>{s.capabilities=structuredClone(aligned.capabilities);s.process={...s.process,release_rule:'permissive'};})];
const mechanism=experiment(400,mechanismScenarios,24,50);
const data={mechanism,permissive,version:'0.29.0',people,seed,limit,activities,maxDay,bins,sizes,scale,qualities,reductions,decays,cheaper};
mkdirSync('dist/reports',{recursive:true});
for(const r of scale.flat())delete r.traces;
writeFileSync('dist/reports/release-panic.json',JSON.stringify(data));
for(const file of ['viewer.js','viewer.css','release-panic.html','index.html','comparison-layout.js'])copyFileSync('ui/reports/'+file,'dist/reports/'+file);
console.log('Release panic mechanism: '+JSON.stringify(mechanism.map(r=>[r.name,r.completed,r.panicDays,r.effort,r.qa])));
console.log('Release panic report: '+(mechanism.reduce((s,r)=>s+r.attempted,0)+permissive.reduce((s,r)=>s+r.attempted,0)+scale.flat().reduce((s,r)=>s+r.attempted,0)+qualities.flatMap(q=>q.results.flat()).reduce((s,r)=>s+r.attempted,0)+cheaper.flat().reduce((s,r)=>s+r.attempted,0))+' simulations');
for(const r of scale.flat())console.log(r.size,r.name,r.completed+'/'+r.attempted,'panic',r.panic,'days',r.panicDays);
