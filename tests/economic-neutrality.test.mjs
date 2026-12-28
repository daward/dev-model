import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../dist/model.js';
import {scenarioConfig} from '../dist/ui/configuration.js';
import {listeningJob} from '../scripts/listening-experiment.mjs';
import {pairedDifference} from '../scripts/paired-statistics.mjs';

const analytic=process.env.CA_TIMING==='repeated'?'repeated':process.env.CA_TIMING==='analytic-resolution'?'resolution-aware':process.env.CA_TIMING==='analytic';
const nTrain=Number(process.env.CA_NEUTRAL_TRAIN??48);
const nHold=Number(process.env.CA_NEUTRAL_HOLD??96);
const priorities=[.25,.5,1,2,4];
const regimes=[
 {cost:4,decay:.025,requirements:.5,code:.5},
 {cost:.25,decay:.025,requirements:.5,code:.5},
 {cost:4,decay:.05,requirements:.65,code:.35},
 {cost:.25,decay:.05,requirements:.2,code:.2},
];
const mean=rows=>rows.reduce((a,r)=>a+r.adjusted,0)/rows.length;
const label=(e,f)=>e+','+f;
function run(regime,e,f,seed,n){
 const job=listeningJob({cost:regime.cost,existing:e,future:f,decay:regime.decay,n,seed,limit:50});
 Object.assign(job.environment,{requirements_complexity:regime.requirements,code_complexity:regime.code});
 const p=scenarioConfig(job,job.scenarios[0]);
 const rows=Array.from({length:n},(_,i)=>{
   const s=seed+i;
   try{
    const r=simulate(p,s,{budget:job.expenditure_multiplier*p.T0/p.kB,...(analytic?{timingAnalytic:analytic}:{})});
    assert.equal(r.implementation.actual?.scope,p.T0);
    assert.ok(Number.isFinite(r.expenditure.includingRemainingBuild));
    return {seed:s,complete:true,adjusted:r.expenditure.includingRemainingBuild};
   }catch(error){
    if(!['resource limit','step limit'].includes(error.message))throw error;
    return {seed:s,complete:false,adjusted:null,reason:error.message};
   }
 });
 const completed=rows.filter(r=>r.complete).length;
 return {e,f,completed,mean:completed===n?mean(rows):null,rows};
}
// Full factorial sensitivity sweep; the training block nominates exactly one
// challenger. A separately seeded validation block tests its advantage.
// No exact ranking requirement, no winner selection on the holdout block.
for(const [idx,regime] of regimes.entries()){
 if(process.env.CA_NEUTRAL_REGIME!==undefined&&idx!==Number(process.env.CA_NEUTRAL_REGIME))continue;
 test('neutral sensitivity: '+JSON.stringify(regime),t=>{
  const train=priorities.flatMap(e=>priorities.map(f=>run(regime,e,f,122000+nTrain*idx,nTrain)));
  const neutral=train.find(r=>r.e===1&&r.f===1);
  const challenger=train.filter(r=>r!==neutral&&r.completed===nTrain).sort((a,b)=>a.mean-b.mean)[0];
  t.diagnostic(JSON.stringify({regime,training:train.map(r=>[label(r.e,r.f),r.completed,r.mean])}));
  assert.equal(neutral.completed,nTrain,'Neutral scenario did not complete the training block');
  assert.ok(challenger,'No fully completed non-neutral training challenger');
  const a=run(regime,1,1,135000+nHold*idx,nHold),b=run(regime,challenger.e,challenger.f,135000+nHold*idx,nHold);
  assert.equal(a.completed,nHold,'Neutral scenario did not complete holdout block');
  if(b.completed!==nHold){t.diagnostic('Challenger incomplete on holdout: no comparable cost advantage established');return;}
  const diff=pairedDifference(b.rows,a.rows,r=>r.adjusted);
  t.diagnostic(JSON.stringify({policy:analytic||'current',regime,train:train.map(r=>[label(r.e,r.f),r.mean]),neutral:a.mean,challenger:label(b.e,b.f),challengerMean:b.mean,advantage:diff.mean,interval:[diff.lo,diff.hi],trainNeutral:neutral.mean,trainChallenger:challenger.mean}));
  assert.ok(!(challenger.mean<neutral.mean&&diff.hi<0),
   'Non-neutral sensitivity '+label(b.e,b.f)+' reproducibly beats neutral: '+(-diff.mean).toFixed(2)+' person-days saved (paired interval '+[-diff.hi,-diff.lo].map(x=>x.toFixed(2)).join(' to ')+')');
 });
}
