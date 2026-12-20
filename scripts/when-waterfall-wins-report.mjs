import {pairedDifference} from './paired-statistics.mjs';
import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
import {defaultEnvironment,newScenario,scenarioConfig,priorityToSensitivity} from './legacy-report-configuration.mjs';
const people=10,n=16,seed=96000,limit=20,costs=[.25,1,4,8,16],decays=[0,.005,.01,.025,.05],sizes=[50,100,200,400],complexities=[.1,.5,.9];
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const cache=new Map();
function pair(size,cost,decay,complexity){
 const key=JSON.stringify([size,cost,decay,complexity]);if(cache.has(key))return cache.get(key);
 const scenarios=['Waterfall','Agile'].map(name=>{const s=newScenario(name,'Agile','Traditional');Object.assign(s.strategy,{thetaI:1,thetaF:priorityToSensitivity(name==='Waterfall'?10:1),thetaR:1});Object.assign(s.capabilities,{fR:.25,kR:1,fDB:.081,channels:Array.from({length:4},()=>({cost,rate:50}))});return s;});
 const job={environment:{...defaultEnvironment(),confidence_decay:decay,scope_change_magnitude:1,requirements_complexity:complexity,code_complexity:complexity,story_size:2.7},scenarios,size,people,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit};
 const results=scenarios.map(s=>{const p=scenarioConfig(job,s),runs=[];for(let i=0;i<n;i++){let r,complete=false,reason=null;try{r=simulate(p,seed+i,{budget:limit*p.T0/p.kB,onPartial:x=>r=x});complete=true;}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}runs.push({seed:seed+i,complete,reason,effort:r?.effort??null,repair:r?.qa_build_effort??null,scope:r?.scope??null});}const ok=runs.filter(r=>r.complete);return {name:s.name,completed:ok.length,effort:mean(ok.map(r=>r.effort)),repair:mean(ok.map(r=>r.repair).filter(Number.isFinite)),adjusted:mean(ok.filter(r=>Number.isFinite(r.repair)).map(r=>r.effort+r.repair)),config:p,runs};});
 const [w,a]=results;for(const k of Object.keys(w.config))if(k!=='thetaF'&&JSON.stringify(w.config[k])!==JSON.stringify(a.config[k]))throw Error('Unexpected scenario difference: '+k);const paired={delivery:pairedDifference(w.runs,a.runs,r=>r.effort),adjusted:pairedDifference(w.runs,a.runs,r=>Number.isFinite(r.effort)&&Number.isFinite(r.repair)?r.effort+r.repair:null)};const out={size,cost,decay,complexity,results,paired,link:'../#'+encodeURIComponent(JSON.stringify(job))};cache.set(key,out);return out;
}
const grid=costs.map(c=>decays.map(d=>pair(200,c,d,.5)));
const sizeGrid=sizes.map(s=>costs.map(c=>pair(s,c,0,.5)));
const complexityGrid=complexities.map(q=>costs.map(c=>pair(200,c,.005,q)));
const data={people,n,seed,limit,costs,decays,sizes,complexities,grid,sizeGrid,complexityGrid,simulations:cache.size*2*n};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/when-waterfall-wins.json',JSON.stringify(data));for(const f of ['when-waterfall-wins.html','waterfall-viewer.js'])copyFileSync('ui/reports/'+f,'dist/reports/'+f);
console.log('When Waterfall wins: '+data.simulations+' simulations');console.log(JSON.stringify(grid.map(a=>a.map(p=>p.results.map(r=>[r.completed,r.effort,r.repair])))));
