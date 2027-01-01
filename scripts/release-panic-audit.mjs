import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {activities} from '../dist/ui/activity.js';
import {experiment,job,scenarios,economicAgile,expensiveCA} from './release-panic-experiment.mjs';
import {pairedDifference} from './paired-statistics.mjs';

// Keep the comparisons actually used in the report. The historical thirteen-case
// diagnostic grid is not needed to reproduce its claims.
const size=400,n=96,ss=[...scenarios,economicAgile,expensiveCA];
const cached=process.env.CA_RELEASE_PANIC_CACHE?JSON.parse(readFileSync(process.env.CA_RELEASE_PANIC_CACHE,'utf8')):null;
const reuse=cached?[...cached.scale.flat(),...(cached.controls??[])]:[];
const results=[];
for(const s of ss){
 const {runs,panicDays,...r}=experiment({size,scenarios:[s],n,cached:reuse})[0];
 const ok=runs.filter(x=>x.complete),sorted=ok.map(x=>x.panicDays).sort((a,b)=>a-b);
 const quantile=p=>sorted.length?sorted[Math.max(0,Math.ceil(p*sorted.length)-1)]:null;
 results.push({...r,mean:panicDays,median:quantile(.5),p90:quantile(.9),over1:ok.filter(x=>x.panicDays>1).length,runs:runs.map(x=>({...x,panic:x.panicDays}))});
 console.log(s.name+': '+r.completed+'/'+n+' delivered, mean panic '+panicDays+', confidence '+r.ci);
}
const byName=name=>results.find(r=>r.name===name).runs;
const pair=(a,b)=>{const {differences,...p}=pairedDifference(byName(a),byName(b),r=>r.panic);return p;};
const paired={economicVsScheduled:pair('Economic Agile','Agile'),expensiveVsCheap:pair('Expensive all','CA')};
mkdirSync('dist/reports',{recursive:true});writeFileSync('dist/reports/release-panic-audit.json',JSON.stringify({job:job({size,scenarios:ss,n}),activities,results,paired,simulations:n*ss.length}));
