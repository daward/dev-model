import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,config} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {scenarioConfig,defaultEnvironment} from '../dist/ui/configuration.js';

for(const timingAnalytic of [true,'resolution-aware','repeated']){
 test('analytic timing preserves fixed scope and accounting: '+timingAnalytic,()=>{
  const p=scenarioConfig({size:70,people:10,environment:defaultEnvironment()},presetScenario('CA','Agile','Continuously aligned'));
  const r=simulate(p,115000,{timingAnalytic,budget:3500,trace:true});
  assert.equal(r.actual_scope,70);
  assert.ok(r.events.every(e=>e.actual_scope===70));
  assert.ok(Math.abs(r.building_units+r.actual_remaining_work-70-r.total_building_waste_units)<1e-7);
  assert.equal(r.open_questions,0);
 });
 test('perfect understanding requires no deliberate examination: '+timingAnalytic,()=>{
  const p=config({T0:70,CI0:1,CF0:1,confidence_decay:0,betaB:0,kB:1});
  const r=simulate(p,42,{timingAnalytic,budget:3500});
  assert.equal(r.building_units,70);
  assert.equal(r.detect_I+r.detect_F,0);
  assert.equal(r.effort,70);
 });
}
