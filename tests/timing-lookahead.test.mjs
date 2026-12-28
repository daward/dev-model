import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {defaultEnvironment,scenarioConfig} from '../dist/ui/configuration.js';

const p={...scenarioConfig({environment:defaultEnvironment(),size:70,people:10},presetScenario('CA','Economic Agile','Continuously aligned')),betaB:0};
const settings={samples:3,maxStories:2};
test('lookahead compares immediate and delayed examination without changing true scope',()=>{
 const a=simulate(p,115000,{timingLookahead:settings,budget:3500,trace:true});
 const choices=a.events.filter(e=>e.action==='timing_decision');
 assert.ok(choices.length>0);
 assert.equal(a.timing?.decisions,choices.length);
 assert.equal(a.timing?.deferrals,choices.filter(e=>e.delay_build_units>0).length);
 for(const e of choices){
  assert.ok(e.selected_estimated_cost<=e.immediate_estimated_cost+1e-8);
  assert.equal(e.actualScope,70);
 }
 assert.ok(a.events.every(e=>e.actualScope===70));
 assert.ok(Math.abs(a.implementation.builtUnits+a.implementation.actual?.remainingWork-70-a.implementation.actual?.wasteUnits)<1e-7);
 // Initial decision uses common forecast samples rather than the actual future seed.
 const b=simulate(p,115001,{timingLookahead:settings,budget:3500,trace:true});
 const first=b.events.find(e=>e.action==='timing_decision');
 assert.equal(first.immediate_estimated_cost,choices[0].immediate_estimated_cost);
 assert.equal(first.delay_build_units,choices[0].delay_build_units);
});
test('an explicit postponement is honored before deliberate examination resumes',()=>{
 const a=simulate(p,115000,{timingFirstAction:{deferBuild:5.4},budget:3500,trace:true});
 const review=a.events.find(e=>e.action==='review');
 assert.ok(review);
 assert.ok(review.acceptedWork+(review.pendingWork??0)>=5.4-1e-8);
});
