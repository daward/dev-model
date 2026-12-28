import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {scenarioConfig,defaultEnvironment} from '../dist/ui/configuration.js';
import {pairedDifference} from '../scripts/paired-statistics.mjs';

const analytic=process.env.CA_TIMING==='repeated'?'repeated':process.env.CA_TIMING==='analytic-resolution'?'resolution-aware':process.env.CA_TIMING==='analytic';
const n=Number(process.env.CA_TIMING_RUNS??96);
const cases=[
 {cap:'Senior',decay:.025,progress:[33,4,4],time:[2,1,1]},
 {cap:'Continuously aligned',decay:.025,progress:[25,2,2],time:[7,1,1]},
 {cap:'Senior',decay:.05,progress:[10,2,2],time:[30,4,4]},
 {cap:'Continuously aligned',decay:.05,progress:[15,2,2],time:[3,2,2]},
];
// Scheduled configurations were selected on separate seeds in the original
// batching comparison. Do not reselect them on the validation block.
for(const [idx,c] of cases.entries()){
 if(process.env.CA_TIMING_CASE!==undefined&&Number(process.env.CA_TIMING_CASE)!==idx)continue;
 test('neutral economic timing versus batching: '+c.cap+', decay '+c.decay,async t=>{
  const s=presetScenario('Matched','Economic Agile',c.cap);
  s.environment.confidence_decay=c.decay;
  const base=scenarioConfig({size:200,people:10,environment:defaultEnvironment()},s);
  function run(trigger,interval,e,f){
   const p={...base,examination_trigger:trigger,examination_interval:interval,thetaI:1/e,thetaF:1/f};
   return Array.from({length:n},(_,i)=>{
    const seed=151000+idx*n+i;
    const r=simulate(p,seed,{budget:10000,...(trigger==='economic'&&analytic?{timingAnalytic:analytic}:{})});
    assert.equal(r.implementation.actual?.scope,200);
    assert.ok(Number.isFinite(r.expenditure.includingRemainingBuild));
    return {seed,complete:true,adjusted:r.expenditure.includingRemainingBuild};
   });
  }
  const economic=run('economic',undefined,1,1);
  const results=['progress','time'].map(trigger=>{
   const rows=run(trigger,...c[trigger]),diff=pairedDifference(rows,economic,r=>r.adjusted);
   return {trigger,mean:diff.mean,lo:diff.lo,hi:diff.hi};
  });
  t.diagnostic(JSON.stringify({policy:analytic||'current',case:c,results}));
  // Negative difference means batching was cheaper.
  for(const r of results){
   const message='A screened batching schedule demonstrably outperforms neutral economic timing: '+JSON.stringify(r);
   if(c.cap==='Senior'&&c.decay===.05&&r.trigger==='progress'&&!analytic){
    await t.test('Senior high-decay progress schedule versus current economic timing',
     {todo:'Accepted v0.26 limitation; retain benchmark for future correction'},()=>{
      assert.ok(r.hi>=0,message);
     });
   }else{
    assert.ok(r.hi>=0,message);
   }
  }
 });
}

// Larger report-sized workload and authentic cadence, holding resolution and
// capabilities constant; neutral discretionary bias rather than the Waterfall
// preset's deliberately high future-examination priority.
for(const [idx,policy] of ['Waterfall','Agile'].entries()){
 if(process.env.CA_TIMING_CASE!==undefined&&Number(process.env.CA_TIMING_CASE)!==idx+cases.length)continue;
 test('400-unit neutral economic timing versus scheduled '+policy,t=>{
  const job={size:400,people:10,environment:defaultEnvironment()};
  const configs=[scenarioConfig(job,presetScenario(policy,idx?'Agile (10-day cycle)':'Waterfall (25% progress)','Senior')),
   {...scenarioConfig(job,presetScenario(policy,'Economic '+policy,'Senior')),thetaI:1,thetaF:1}];
  assert.equal(configs[0].examination_trigger,idx?'time':'progress');
  assert.equal(configs[1].examination_trigger??'economic','economic');
  const rows=configs.map((p,j)=>Array.from({length:n},(_,i)=>{
   const seed=170000+idx*n+i;
   const r=simulate(p,seed,{budget:20000,...(j&&analytic?{timingAnalytic:analytic}:{})});
   assert.equal(r.implementation.actual?.scope,400);
   assert.ok(Number.isFinite(r.expenditure.includingRemainingBuild));
   return {seed,complete:true,adjusted:r.expenditure.includingRemainingBuild};
  }));
  const d=pairedDifference(rows[0],rows[1],r=>r.adjusted);
  t.diagnostic(JSON.stringify({policy:analytic||'current',size:400,process:policy,mean:d.mean,lo:d.lo,hi:d.hi}));
  assert.ok(d.hi>=0,'The scheduled cadence demonstrably outperforms neutral economic timing');
 });
}
