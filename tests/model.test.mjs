import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,resolutionWork} from '../dist/model.js';
import {migrateEnvironment} from '../dist/ui/configuration.js';
import {prior} from '../dist/model.js';
import {near,simple} from './model-fixtures.mjs';

test('repeatable seeded trajectory and accounting',()=>{const p=config({...simple,T0:50});const a=simulate(p,42,{trace:true});assert.deepEqual(a,simulate(p,42,{trace:true}));near(a.effort,a.build+a.detect_I+a.detect_F+a.resolution+a.review_effort);near(a.pending_investment,0);near(a.CI,a.CIwhat*a.CIhow);near(a.CF,a.CFwhat*a.CFhow);assert.ok(a.CI>=p.CG-1e-8&&a.CF>=p.CG-1e-8);});

test('optional review and single-person validation',()=>{const p=config({...simple,reviewRequired:false,R:1});const r=simulate(p,1);near(r.effort,10);near(r.days,10);assert.throws(()=>simulate(config({...simple,R:1}),1),/invalid review configuration/);});

test('event observer and budget failure',()=>{const p=config({...simple});const events=[];const a=simulate(p,42,{trace:true});const b=simulate(p,42,{onEvent:e=>events.push(e)});assert.deepEqual(events,a.events);const {events:ignored,story_resolutions:ignoredStories,...scalar}=a;assert.deepEqual(b,scalar);const partial=[];assert.throws(()=>simulate(p,42,{budget:2,onEvent:e=>partial.push(e)}),/resource limit/);assert.ok(partial.length>0);assert.ok(partial.every(e=>e.E<=2));});

test('wrong what and how decisions invalidate actual work according to their own complexity',()=>{
 const initial={I:100,T:100,H:[0,0,0,0,0],E:0};
 const base=config({...simple,T0:100,I0:100,reviewRequired:false,release_rule:'strict',CG:.7,betaB:0});
 for(const j of [0,1,2,3,4]){
  const isWhat=j===0||j===1;
  const run=(requirements_complexity,code_complexity)=>simulate(config({...base,requirements_complexity,code_complexity}),42,{snapshot:{...initial,known:[[j,1,0,1]]},trace:true});
  const a=run(0,1),b=run(1,0);
  near(a.rework,isWhat?1:100);near(b.rework,isWhat?100:1);
  near(a.build,a.rework);near(b.build,b.rework);
  near(a.investment,100);near(b.investment,100);
  near(a.effort,a.build+a.resolution);near(b.effort,b.build+b.resolution);
 }
});

test('resolution work depends only on appropriate complexity and relevant size',()=>{const p=config({requirements_complexity:0,code_complexity:1});for(const j of [0,1])near(resolutionWork(p,j,100),1);for(const j of [2,3,4])near(resolutionWork(p,j,100),100);near(resolutionWork(p,3,0),0);near(resolutionWork(config({code_complexity:.5}),3,100),10);const env=migrateEnvironment({c_range:[1,2],c_range_B:[1,2],channels:[{resolution:[1,2]},{},{},{}]});assert.ok(!('c_range' in env)&&!('c_range_B' in env)&&!('channels' in env));});

test('one scope magnitude scales expected absolute scope changes in every channel',()=>{for(const j of [0,1,2,3,4]){const normal=prior(config({scope_change_magnitude:1}),j),large=prior(config({scope_change_magnitude:2}),j),zero=prior(config({scope_change_magnitude:0}),j);near(large[1],normal[1]*2);near(zero[1],0);near(large[0],normal[0]);}});

test('release panic measures all expenditure after first implementation completion',()=>{const p=config({...simple,T0:10,confidence_decay:0});const r=simulate(p,1,{trace:true});const first=r.events.find(e=>e.I+(e.P??0)>=e.T-1e-9);assert.ok(first);near(r.first_implementation_effort,first.E);near(r.release_panic_effort,r.effort-first.E);near(r.release_panic_pct,100*(r.effort-first.E)/(p.T0/p.kB));assert.ok(r.release_panic_days>=0);});

test('scalar actual scope adds only realized scope changes and survives resolution',()=>{
 const p=config({...simple,T0:100,CI0:1,CF0:.08,scope_change_magnitude:1,density:0,confidence_decay:0,thetaI:1,thetaF:1,thetaR:.1,world_model:'actual_scope',release_rule:'strict',reviewRequired:false});
 const snapshot={I:100,T:100,H:[0,1.5,0,0,1.5],E:0,known:[],gross:0,trial:1};
 const r=simulate(p,42,{snapshot,trace:true,budget:10000});
 assert.equal(r.initial_actual_scope,100);assert.equal(r.initial_actual_remaining_work,0);
 const review=r.events.find(e=>e.action==='review'),resolved=r.events.find(e=>e.action==='resolve');
 assert.equal(review.T,100);assert.equal(review.actual_scope,104);assert.equal(review.actual_remaining_work,4);
 assert.equal(resolved.T,102);assert.equal(resolved.actual_scope,104);
 assert.ok(resolved.cost>p.fR);
 near(r.actual_scope,r.scope);near(r.actual_remaining_work,0);
 near(r.effort,r.build+r.detect_I+r.detect_F+r.resolution);
});

test('future examination uses realized remaining work while selection uses the existing estimate',()=>{
 const p=config({...simple,T0:100,CI0:1,CF0:.08,scope_change_magnitude:1,density:0,confidence_decay:0,thetaI:1,thetaF:.1,thetaR:100,world_model:'actual_scope',release_rule:'strict',reviewRequired:false});
 const snapshot={I:50,T:100,H:[0,1.5,0,0,1.5],E:0,known:[[1,100,20,0]],gross:0,trial:1};
 const r=simulate(p,42,{snapshot,trace:true,budget:10000});
 const a=r.events[1];assert.equal(a.action,'review');assert.ok(a.cost>a.estimated_cost);
 assert.equal(r.initial_actual_scope,120);assert.equal(r.initial_actual_remaining_work,70);
});

test('release sizing uses physical scope consistently and avoids cycling just below the threshold',()=>{
 const p=config({T0:400,R:10,reviewRequired:true,tDB:0,fDB:.25,kDB:5,thetaI:1,thetaF:.1,thetaR:.25,channels:Array.from({length:4},()=>({cost:.25,rate:50})),examination_trigger:'progress',examination_interval:25,world_model:'actual_scope'});
 const r=simulate(p,94007,{budget:20000});
 assert.ok(r.CI>=p.CG-1e-8&&r.CF>=p.CG-1e-8);
 assert.ok(r.effort<5000,'acceptance solver should not cycle through confidence thresholds');
});

test('fixed scope: perfect understanding builds exactly the target, without waste',()=>{
 const p=config({T0:200,I0:0,CI0:1,CF0:1,confidence_decay:0,build_variability:0,kB:1});
 const r=simulate(p,42,{trace:true});near(r.build,200);near(r.building_units,200);near(r.actual_scope,200);near(r.actual_useful_work,200);near(r.actual_remaining_work,0);near(r.total_building_waste_units,0);
 assert.ok(r.events.every(e=>e.actual_scope===200));
});

test('fixed scope: discoveries only correct the understood estimate; initial existing confidence is complete',()=>{
 const p=config({T0:200,kB:1,confidence_decay:.025,reviewRequired:true,thetaI:.25,thetaF:.25});
 for(const seed of [1,2,42,65]){const r=simulate(p,seed,{trace:true,budget:10000,checkpoints:[10,50],branches:2});
 assert.ok(r.initial_understood_scope<200);assert.ok(r.scope>=r.initial_understood_scope-1e-8&&r.scope<=200+1e-8);
 const pre=r.events.slice(0,r.events.findIndex(e=>e.action==='build'));assert.ok(pre.every(e=>e.CI===1));
 assert.ok(pre.every(e=>e.action!=='review'||![0,3].includes(e.channel)),'no detection of nonexistent implementation');
 assert.ok(r.events.every(e=>e.actual_scope===200));assert.ok(r.checkpoints.every(e=>e.actual_scope===200));
 near(r.actual_useful_work+r.actual_remaining_work,200);near(r.building_units,r.actual_useful_work+r.total_building_waste_units);
 near(r.delivery_plus_remaining_build_effort,r.effort+r.actual_remaining_work/p.kB);
 }
});

test('fixed scope: understating and overstating work are both visible in delivery accounting',()=>{
 const p=config({T0:200,thetaI:100,thetaF:100,confidence_decay:0,build_variability:0,CI0:null,CF0:.1});
 const under=simulate({...p,initial_understood_scope:150},42,{budget:10000});
 assert.equal(under.actual_scope,200);assert.ok(under.actual_remaining_work>0);assert.ok(under.scope<200);
 const over=simulate({...p,initial_understood_scope:250},42,{budget:10000});
 assert.equal(over.actual_scope,200);assert.ok(over.actual_unnecessary_work>0);assert.ok(over.building_units>200);
 for(const r of [under,over]){near(r.actual_useful_work+r.actual_remaining_work,200);near(r.building_units,r.actual_useful_work+r.total_building_waste_units);}
});
