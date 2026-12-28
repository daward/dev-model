import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {scenarioConfig,defaultEnvironment} from '../dist/ui/configuration.js';

test('economic selection preserves fixed scope and accounting',()=>{
  const p=scenarioConfig({size:70,people:10,environment:defaultEnvironment()},presetScenario('CA','Economic Agile','Continuously aligned'));
  const r=simulate(p,115000,{budget:3500,trace:true});
  assert.equal(r.implementation.actual?.scope,70);
  assert.ok(r.events.every(e=>e.actualScope===70));
  assert.ok(Math.abs(r.implementation.builtUnits+r.implementation.actual?.remainingWork-70-r.implementation.actual?.wasteUnits)<1e-7);
  assert.equal(r.alignmentNeeds.openQuestions,0);
 });

test('economic selection honors both release rules, without changing scope or confidence targets',()=>{
 const p=scenarioConfig({size:400,people:10,environment:defaultEnvironment()},presetScenario('Waterfall','Economic Waterfall','Senior'));
 const strict=[],permissive=[];
 for(let i=0;i<96;i++){
  const seed=181000+i;
  for(const [release_rule,rows] of [['strict',strict],['permissive',permissive]]){
   const r=simulate({...p,release_rule},seed,{budget:20000});
   assert.equal(r.implementation.actual?.scope,400);
   assert.ok(r.confidence.existing>=p.CG-1e-9&&r.confidence.future>=p.CG-1e-9);
   assert.ok(Number.isFinite(r.expenditure.includingRemainingBuild));
   if(release_rule==='strict')assert.equal(r.alignmentNeeds.openQuestions,0);
   rows.push(r);
  }
 }
 assert.ok(permissive.some(r=>r.alignmentNeeds.openQuestions>0));
 assert.ok(permissive.reduce((a,b)=>a+b.expenditure.total,0)<strict.reduce((a,b)=>a+b.expenditure.total,0));
});
