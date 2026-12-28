import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../dist/model.js';
import {scenarioConfig} from '../dist/ui/configuration.js';
import {listeningJob} from '../scripts/listening-experiment.mjs';
import {pairedDifference} from '../scripts/paired-statistics.mjs';

// A volatile, nontrivial workload with costly examination, rather than a
// universal claim that every environment must have an interior optimum.
// This deliberately extends the published sweep on both ends. Choose an
// interior candidate on one seed block and validate on unseen matched seeds.
const analytic=process.env.CA_TIMING==='repeated'?'repeated':process.env.CA_TIMING==='analytic-resolution'?'resolution-aware':process.env.CA_TIMING==='analytic';
const priorities=[.001,.01,.025,.05,.1,.25,.5,1,2,5,10,20];
const n=Number(process.env.CA_ECON_N??48),trainingSeed=95000,holdoutSeed=97500;
const low=priorities[0],high=priorities.at(-1);
const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
const adjusted=r=>r.effort+r.repair;
function sweep(cost,seed,selected=priorities){
 return selected.map(priority=>{
  const job=listeningJob({cost,existing:priority,n,seed}),p=scenarioConfig(job,job.scenarios[0]);
  const runs=Array.from({length:n},(_,i)=>{
   try{
    const r=simulate(p,seed+i,{budget:job.expenditure_multiplier*p.T0/p.kB,...(analytic?{timingAnalytic:analytic}:{})});
    return {seed:seed+i,complete:true,effort:r.expenditure.total,examination:r.expenditure.existingDetection+r.expenditure.futureDetection,repair:r.audit?.repairEffort,resolution:r.expenditure.resolution};
   }catch(e){
    if(!['resource limit','step limit'].includes(e.message))throw e;
    return {seed:seed+i,complete:false,reason:e.message};
   }
  });
  // No selective dropping of difficult simulations to manufacture an optimum.
  assert.equal(runs.filter(r=>r.complete).length,n,`cost=${cost} priority=${priority}: incomplete seed block`);
  for(const r of runs)assert.ok([r.effort,r.examination,r.repair,r.resolution].every(Number.isFinite),'nonfinite effort');
  return {priority,runs,effort:mean(runs.map(r=>r.effort)),examination:mean(runs.map(r=>r.examination)),adjusted:mean(runs.map(adjusted)),repair:mean(runs.map(r=>r.repair)),resolution:mean(runs.map(r=>r.resolution))};
 });
}
const fmt=x=>x.toFixed(2);
function diagnostic(rows){
 return rows.map(({priority,effort,examination,adjusted,repair,resolution})=>({priority,effort:fmt(effort),exam:fmt(examination),deliveryPlusAudit:fmt(adjusted),repair:fmt(repair),resolution:fmt(resolution)}));
}
for(const cost of [4,1]){
 // Both regimes had an interior delivery optimum in the original report.
 test(`economic examination, fixed cost ${cost}: too little AND too much examination are costly`,async t=>{
  const train=sweep(cost,trainingSeed);
  const candidate=train.slice(1,-1).reduce((a,b)=>a.effort<=b.effort?a:b);
  const [least,balanced,most]=sweep(cost,holdoutSeed,[low,candidate.priority,high]);
  t.diagnostic('Training sweep: '+JSON.stringify(diagnostic(train)));
  t.diagnostic('Independent holdout: '+JSON.stringify(diagnostic([least,balanced,most])));
  const tooLittle=pairedDifference(least.runs,balanced.runs,r=>r.effort);
  const tooMuch=pairedDifference(most.runs,balanced.runs,r=>r.effort);
  const tooFussy=pairedDifference(most.runs,balanced.runs,r=>r.examination);
  const audit=pairedDifference(least.runs,balanced.runs,adjusted);
  t.diagnostic('Paired holdout differences (endpoint minus candidate, person-days): '+JSON.stringify({tooLittle,tooMuch,tooFussy,audit},(k,v)=>k==='differences'?undefined:v));
  await t.test('excess examination consumes effort and increases total delivery cost',()=>{
   assert.ok(tooFussy.lo>0,`extra examination must consume more effort; paired lower bound ${tooFussy.lo}`);
   assert.ok(tooMuch.lo>0,`excess examination must increase total effort; paired lower bound ${tooMuch.lo}`);
  });
  await t.test('insufficient examination increases total delivery cost',()=>{
   assert.ok(tooLittle.lo>0,`no demonstrated interior optimum: priority ${low} vs ${candidate.priority}, mean penalty ${fmt(tooLittle.mean)} person-days, 95% paired interval [${fmt(tooLittle.lo)}, ${fmt(tooLittle.hi)}]`);
  });
 });
}
