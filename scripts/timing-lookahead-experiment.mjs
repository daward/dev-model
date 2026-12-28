import {simulate} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {defaultEnvironment,scenarioConfig} from '../dist/ui/configuration.js';
import {pairedDifference} from './paired-statistics.mjs';
import {writeFileSync} from 'node:fs';
const analytic=process.env.CA_TIMING==='repeated'?'repeated':process.env.CA_TIMING==='analytic-resolution'?'resolution-aware':process.env.CA_TIMING==='analytic';
const n=Number(process.argv[2]??24),seed=Number(process.argv[3]??115000),samples=Number(process.argv[4]??4),output=process.argv[5]??'/tmp/timing-lookahead.json';
const cases=[
 {size:200,decay:.025,cap:'Continuously aligned',progress:[25,2,2],time:[7,1,1],economic:[1,1]},
 {size:200,decay:.025,cap:'Senior',progress:[33,4,4],time:[2,1,1],economic:[1,1]},
 {size:200,decay:.05,cap:'Continuously aligned',progress:[15,2,2],time:[3,2,2],economic:[1,1]},
 {size:200,decay:.05,cap:'Senior',progress:[10,2,2],time:[30,4,4],economic:[2,2]}
];
const results=[];
for(const c of (process.argv[6]===undefined?cases:[cases[Number(process.argv[6])]])){
 const s=presetScenario('Matched','Agile',c.cap),job={environment:defaultEnvironment(),size:c.size,people:10};s.environment.confidence_decay=c.decay;
 const base=scenarioConfig(job,s);
 const controls=[['progress',c.progress[0],c.progress.slice(1)],['time',c.time[0],c.time.slice(1)],['economic',undefined,c.economic],['lookahead',undefined,analytic?[1,1]:c.economic]];
 const rows=controls.map(([name,interval,priority])=>({name,rows:[],config:{...base,examination_trigger:name==='lookahead'?'economic':name,examination_interval:interval,thetaI:1/priority[0],thetaF:1/priority[1]}}));
 for(let i=0;i<n;i++){
  for(const r of rows){
   try{const x=simulate(r.config,seed+i,{budget:50*c.size/r.config.kB,...(r.name==='lookahead'?analytic?{timingAnalytic:analytic}:{timingLookahead:{samples,maxStories:2}}:{})});
    r.rows.push({seed:seed+i,complete:true,effort:x.expenditure.total,adjusted:x.expenditure.includingRemainingBuild,panic:x.release?.panicDays,decisions:x.timing?.decisions,deferrals:x.timing?.deferrals});
   }catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;r.rows.push({seed:seed+i,complete:false});}
  }
 }
 const summary=rows.map(r=>({name:r.name,complete:r.rows.filter(x=>x.complete).length,effort:r.rows.reduce((a,x)=>a+x.effort,0)/n,adjusted:r.rows.reduce((a,x)=>a+x.adjusted,0)/n,panic:r.rows.reduce((a,x)=>a+x.panic,0)/n,decisions:r.rows.reduce((a,x)=>a+(x.decisions??0),0)/n,deferrals:r.rows.reduce((a,x)=>a+(x.deferrals??0),0)/n}));
 const pairs=rows.slice(0,3).map(r=>({name:r.name,difference:pairedDifference(rows[3].rows,r.rows,x=>x.adjusted)}));
 results.push({case:c,n,seed,samples,policy:analytic||'lookahead',summary,pairs,rows});writeFileSync(output,JSON.stringify(results));console.log(JSON.stringify({case:c,summary,pairs:pairs.map(({name,difference:{differences,...difference}})=>({name,difference}))}));
}
