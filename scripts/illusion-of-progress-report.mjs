import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
import {defaultEnvironment,scenarioConfig} from './report-configuration.mjs';
import {presetScenario} from './report-configuration.mjs';
const size=400,people=10,n=80,seed=91000,limit=50,levels=[25,50,75,90,100];
const scenarios=[presetScenario('Waterfall','Waterfall (25% progress)','Senior'),presetScenario('Agile','Agile (10-day cycle)','Senior'),presetScenario('CA','Economic Agile','Continuously aligned')];
const job={environment:defaultEnvironment(),scenarios,size,people,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit};
const runs=[];
for(const s of scenarios){const p=scenarioConfig(job,s);for(let i=0;i<n;i++){
 const checkpoints=Array(levels.length).fill(null);let result,complete=false,reason=null;
 try{result=simulate(p,seed+i,{budget:limit*p.T0/p.kB,onPartial:r=>result=r,onEvent:e=>{
  const progress=e.understoodScope>0?100*(e.acceptedWork+(Number(e.pendingWork)||0))/e.understoodScope:100;
  levels.forEach((v,j)=>{if(checkpoints[j]===null&&progress>=v-1e-7)checkpoints[j]={progress,effort:e.expenditure,day:e.day??e.expenditure/people,ci:e.existingConfidence,cf:e.futureConfidence,scope:e.understoodScope,implemented:e.acceptedWork+(Number(e.pendingWork)||0)};});
 }});complete=true;}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}
 runs.push({scenario:s.name,seed:seed+i,complete,reason,days:result?.days??null,effort:result?.expenditure.total??null,checkpoints:checkpoints.map(c=>c?{...c,remaining:complete?Math.max(0,result.expenditure.total-c.effort):null,remainingDays:complete?Math.max(0,result.days-c.day):null}:null)});
}}
const quant=(xs,p)=>{const a=xs.slice().sort((a,b)=>a-b);if(!a.length)return null;const i=(a.length-1)*p,j=Math.floor(i);return a[j]+(a[Math.min(j+1,a.length-1)]-a[j])*(i-j);};
const summaries=levels.map((level,j)=>scenarios.map(s=>{const all=runs.filter(r=>r.scenario===s.name),reached=all.filter(r=>r.checkpoints[j]),ok=reached.filter(r=>r.complete).map(r=>r.checkpoints[j]);return {scenario:s.name,attempted:all.length,reached:reached.length,delivered:ok.length,p10:quant(ok.map(c=>c.remaining),.1),median:quant(ok.map(c=>c.remaining),.5),p90:quant(ok.map(c=>c.remaining),.9),ci:quant(ok.map(c=>c.ci),.5),cf:quant(ok.map(c=>c.cf),.5)};}));
// Hold entire seed groups out together; train separate models per scenario so process identity is not a confound.
function fit(rows,features){const k=features(rows[0]).length,a=Array.from({length:k},()=>Array(k+1).fill(0));for(const r of rows){const x=features(r);for(let i=0;i<k;i++){for(let j=0;j<k;j++)a[i][j]+=x[i]*x[j];a[i][k]+=x[i]*r.remaining;}}for(let i=0;i<k;i++)a[i][i]+=1e-6;for(let i=0;i<k;i++){let p=i;for(let j=i+1;j<k;j++)if(Math.abs(a[j][i])>Math.abs(a[p][i]))p=j;[a[i],a[p]]=[a[p],a[i]];const v=a[i][i];for(let j=i;j<=k;j++)a[i][j]/=v;for(let j=0;j<k;j++)if(j!==i){const f=a[j][i];for(let l=i;l<=k;l++)a[j][l]-=f*a[i][l];}}return a.map(r=>r[k]);}
const methods=[['Progress',r=>[1,1-r.progress/100]],['Confidence',r=>[1,1-r.ci,1-r.cf]],['Both',r=>[1,1-r.progress/100,1-r.ci,1-r.cf]]];
const prediction=scenarios.map(s=>{const rows=runs.filter(r=>r.complete&&r.scenario===s.name).flatMap(r=>r.checkpoints.filter(Boolean).map(c=>({...c,seed:r.seed})));const train=rows.filter(r=>r.seed%4!==0),test=rows.filter(r=>r.seed%4===0);return {scenario:s.name,train:train.length,test:test.length,metrics:methods.map(([name,f])=>{if(!train.length||!test.length)return {name,mae:null};const b=fit(train,f);return {name,mae:test.reduce((sum,r)=>sum+Math.abs(Math.max(0,f(r).reduce((v,x,i)=>v+x*b[i],0))-r.remaining),0)/test.length};})};});
const examples=levels.map((_,j)=>{const pairs=[];for(const r of runs.filter(r=>r.complete&&r.scenario==='Agile')){const c=r.checkpoints[j];if(c)pairs.push({seed:r.seed,...c});}pairs.sort((a,b)=>a.remaining-b.remaining);return pairs.length?[pairs[Math.floor((pairs.length-1)*.1)],pairs[Math.floor((pairs.length-1)*.9)]]:[];});
const data={size,people,n,seed,limit,levels,runs,summaries,prediction,examples,link:'../playground.html#'+encodeURIComponent(JSON.stringify(job))};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/illusion-of-progress.json',JSON.stringify(data));for(const f of ['illusion-of-progress.html','progress-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('Illusion of progress: '+runs.length+' simulations');console.log(JSON.stringify({summaries,prediction}));
