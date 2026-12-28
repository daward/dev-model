import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,config} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {scenarioConfig,defaultEnvironment} from '../dist/ui/configuration.js';

for(const timingAnalytic of [true,'resolution-aware','repeated']){
 test('analytic timing preserves fixed scope and accounting: '+timingAnalytic,()=>{
  const p=scenarioConfig({size:70,people:10,environment:defaultEnvironment()},presetScenario('CA','Economic Agile','Continuously aligned'));
  const r=simulate(p,115000,{timingAnalytic,budget:3500,trace:true});
  assert.equal(r.actualScope,70);
  assert.ok(r.events.every(e=>e.actualScope===70));
  assert.ok(Math.abs(r.builtUnits+r.actualRemainingWork-70-r.total_building_waste_units)<1e-7);
  assert.equal(r.open_questions,0);
 });
 test('perfect understanding requires no deliberate examination: '+timingAnalytic,()=>{
  const p=config({T0:70,CI0:1,CF0:1,confidence_decay:0,betaB:0,kB:1});
  const r=simulate(p,42,{timingAnalytic,budget:3500});
  assert.ok(Math.abs(r.builtUnits-70)<1e-8);
  assert.equal(r.existingDetectionEffort+r.futureDetectionEffort,0);
  assert.ok(Math.abs(r.effort-70)<1e-8);
 });
}

test('repeated timing honors both release rules, without changing scope or confidence targets',()=>{
 const p=scenarioConfig({size:400,people:10,environment:defaultEnvironment()},presetScenario('Waterfall','Economic Waterfall','Senior'));
 const strict=[],permissive=[];
 for(let i=0;i<96;i++){
  const seed=181000+i;
  for(const [release_rule,rows] of [['strict',strict],['permissive',permissive]]){
   const r=simulate({...p,release_rule},seed,{timingAnalytic:'repeated',budget:20000});
   assert.equal(r.actualScope,400);
   assert.ok(r.existingConfidence>=p.CG-1e-9&&r.futureConfidence>=p.CG-1e-9);
   assert.ok(Number.isFinite(r.delivery_plus_remaining_build_effort));
   if(release_rule==='strict')assert.equal(r.open_questions,0);
   rows.push(r);
  }
 }
 assert.ok(permissive.some(r=>r.open_questions>0));
 assert.ok(permissive.reduce((a,b)=>a+b.effort,0)<strict.reduce((a,b)=>a+b.effort,0));
});

test('v0.24 default economic timing matches the validated repeated policy',()=>{
 const p=scenarioConfig({size:70,people:10,environment:defaultEnvironment()},presetScenario('CA','Economic Agile','Continuously aligned'));
 for(const release_rule of ['strict','permissive']){
  const q={...p,release_rule};
  assert.deepEqual(simulate(q,115000,{budget:3500}),simulate(q,115000,{budget:3500,timingAnalytic:'repeated'}));
 }
});

