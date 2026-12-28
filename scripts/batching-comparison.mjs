import {simulate} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {defaultEnvironment,scenarioConfig} from '../dist/ui/configuration.js';
import {pairedDifference} from './paired-statistics.mjs';
import {writeFileSync} from 'node:fs';
const families={progress:[1,2.5,5,10,15,25,33,50,100],time:[.25,.5,1,2,3,5,7,10,15,20,30],economic:[undefined]};
const priorities=[[.25,.25],[.5,.5],[1,1],[2,2],[4,4],[1,10],[2,.25],[.25,2]];
const mean=(a,k)=>a.reduce((v,r)=>v+r[k],0)/a.length;
const definitions=Object.entries(families).flatMap(([trigger,intervals])=>intervals.flatMap(interval=>priorities.map(([existing,future])=>({trigger,interval,existing,future}))));
const out=[];
const output=process.argv[2]??'batching-comparison.json';
for(const [size,decay] of [[200,.025],[200,.05],[400,.025]]){
 for(const capability of ['Senior','Continuously aligned']){
  const s=presetScenario('Matched','Agile',capability),job={environment:defaultEnvironment(),size,people:10};s.environment.confidence_decay=decay;
  const base=scenarioConfig(job,s);
  if(base.world_model!=='fixed_scope'||base.release_rule!=='strict')throw Error('Expected fixed scope and strict release');
  function run(d,n,firstSeed){const p={...base,examination_trigger:d.trigger,examination_interval:d.interval,thetaI:1/d.existing,thetaF:1/d.future};const rows=[];for(let i=0;i<n;i++){const seed=firstSeed+i;try{const x=simulate(p,seed,{budget:50*size/p.kB});rows.push({seed,complete:true,effort:x.expenditure.total,adjusted:x.expenditure.includingRemainingBuild,remaining:x.implementation.actual?.remainingWork,exam:x.expenditure.existingDetection+x.expenditure.futureDetection,waste:x.implementation.actual?.wasteUnits,panic:x.release?.panicDays});}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;rows.push({seed,complete:false});}}const ok=rows.filter(r=>r.complete);return {...d,completed:ok.length,n,effort:mean(ok,'effort'),adjusted:mean(ok,'adjusted'),remaining:mean(ok,'remaining'),exam:mean(ok,'exam'),waste:mean(ok,'waste'),panic:mean(ok,'panic'),rows};}
  const train=definitions.map(d=>run(d,16,111000));
  const best=Object.keys(families).map(trigger=>train.filter(r=>r.trigger===trigger&&r.completed===r.n).sort((a,b)=>a.adjusted-b.adjusted)[0]);
  const hold=best.filter(Boolean).map(d=>run(d,96,115000));
  const ref=hold.find(d=>d.trigger==='economic');
  const pairs=hold.filter(d=>d!==ref).map(d=>({trigger:d.trigger,diff:pairedDifference(d.rows,ref.rows,r=>r.adjusted)}));
  const references=[{trigger:'progress',interval:25,existing:1,future:10},{trigger:'time',interval:10,existing:1,future:1},{trigger:'economic',existing:1,future:1}].map(d=>run(d,96,115000));
  const entry={size,decay,capability,train,hold,pairs,references};out.push(entry);
  writeFileSync(output,JSON.stringify(out));
  console.log(JSON.stringify({size,decay,capability,hold:hold.map(({rows,...x})=>x),pairs:pairs.map(({trigger,diff:{differences,...diff}})=>({trigger,diff})),references:references.map(({rows,...x})=>x)}));
 }
}
