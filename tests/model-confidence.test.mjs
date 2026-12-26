import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate} from '../dist/model.js';
import {migrateEnvironment} from '../dist/ui/configuration.js';
import {effectiveConfidenceDecay} from '../dist/model.js';
import {near,simple} from './model-fixtures.mjs';

test('combined decay includes waiting',()=>{const r=simulate(config({...simple,tDB:3,confidence_decay:.01}),1,{trace:true});let n=0;for(const [i,e] of r.events.entries())if(e.action==='wait_review'){n++;const prev=r.events[i-1];near(e.CI/prev.CI,Math.exp(-.01*simple.R/10*e.duration));near(e.CF/prev.CF,Math.exp(-.01*simple.R/10*e.duration));}assert.ok(n>0);});

test('equal what/how weights and retired allocation migration',()=>{const env=migrateEnvironment({howShare:.2});assert.ok(!('howShare' in env));const r=simulate(config({...simple,betaB:0}),1,{trace:true});near(r.events[0].CIwhat,.9);near(r.events[0].CIhow,.9);near(r.events[0].CFwhat,.9);near(r.events[0].CFhow,.9);});

test('one exponential decay rate scales linearly with team size equally across channels',()=>{for(const R of [2,5,10,20]){const r=simulate(config({...simple,R,tDB:3,confidence_decay:.01}),1,{trace:true});let n=0;for(const [i,e] of r.events.entries())if(e.action==='wait_review'){n++;const prev=r.events[i-1];for(const k of ['CIwhat','CIhow','CFwhat','CFhow'])near(e[k]/prev[k],Math.exp(-.005*R/10*e.duration));}assert.ok(n>0);}});

test('effective decay doubles with team size while decay per person-day is constant',()=>{for(const R of [2,5,10,20]){near(effectiveConfidenceDecay({confidence_decay:.025,R}),.025*R/10);near(effectiveConfidenceDecay({confidence_decay:.025,R})/R,.0025);near(effectiveConfidenceDecay({confidence_decay:0,R}),0);}});

test('action-dependent decay increases existing-what risk during building only to the extent future what is uncertain',()=>{
 const p=config({...simple,reviewRequired:false,CG:.5,confidence_decay:.025,thetaI:1000,thetaF:1000,action_dependent_decay:true});
 for(const CF0 of [1,.81,.04]){
  const r=simulate({...p,CF0},1,{trace:true,budget:1000}),e=r.events.find(e=>e.action==='build');
  assert.equal(e.action,'build');
  const a=.025/20*e.E, extra=a+Math.sqrt(CF0)*Math.expm1(-a);
  near(e.CIwhat,Math.sqrt(p.CI0)*Math.exp(-a-extra));
  near(e.CIhow,Math.sqrt(p.CI0)*Math.exp(-a));
  near(e.CFwhat,Math.sqrt(CF0)*Math.exp(-a));
  near(e.CFhow,e.CFwhat);
 }
});

test('resolution adds the same action-dependent decay without creating new questions or scope',()=>{
 const p=config({...simple,reviewRequired:false,CG:.5,confidence_decay:.025,thetaR:.01,action_dependent_decay:true});
 const snapshot={I:5,T:10,H:[.1,1,0,.1,.1],E:0,known:[[1,1,0,0]],gross:0,trial:1};
 const r=simulate(p,1,{snapshot,trace:true,budget:1000}),e=r.events[1];
 assert.equal(e.action,'resolve');assert.equal(e.I,5);assert.equal(e.T,10);
 const a=.025/20*e.E,extra=a+Math.exp(-1)*Math.expm1(-a);
 near(e.CIwhat,Math.exp(-.1-a-extra));near(e.CIhow,Math.exp(-.1-a));
 near(e.CFwhat,Math.exp(-1-a));
});

test('examination, code review and waiting do not incur action-dependent decay',()=>{
 const p=config({...simple,T0:20,tDB:3,CG:.9,confidence_decay:.025,action_dependent_decay:true});
 const r=simulate(p,1,{trace:true,budget:1000});
 const seen=new Set();
 for(const [i,e] of r.events.entries()){
  if(i===0)continue;
  const prev=r.events[i-1];
  if(e.action==='wait_review'||e.action==='code_review'||(e.action==='review'&&e.channel!==0)){
   seen.add(e.action);near(e.CIwhat/prev.CIwhat,Math.exp(-.025*p.R/20*(e.day-prev.day)));
  }
 }
 for(const action of ['wait_review','code_review','review'])assert.ok(seen.has(action),action);
});

test('disabled or zero action-dependent decay preserves the seeded trajectory exactly',()=>{
 const p=config({...simple,T0:40,CF0:.4,confidence_decay:.025});
 assert.deepEqual(simulate({...p,action_dependent_decay:false},42,{trace:true}),simulate(p,42,{trace:true}));
 const z={...p,confidence_decay:0};
 assert.deepEqual(simulate({...z,action_dependent_decay:true},42,{trace:true}),simulate(z,42,{trace:true}));
});

test('build risk transfer conserves what/how confidence products and transfers the proportional hazard',()=>{
 const p=config({...simple,reviewRequired:false,CI0:.81,CF0:.25,thetaI:1000,thetaF:1000,risk_transfer_on_build:true});
 const r=simulate(p,1,{trace:true,budget:1000}),builds=r.events.filter(e=>e.action==='build'&&e.E<=r.first_implementation_effort+1e-9);
 assert.ok(builds.length>=10);
 for(const e of builds){
  const fraction=e.I/p.T0;
  near(e.CIwhat,.9*Math.pow(.5,fraction));near(e.CIhow,e.CIwhat);
  near(e.CFwhat,Math.pow(.5,1-fraction));near(e.CFhow,e.CFwhat);
  near(e.CIwhat*e.CFwhat,.45);near(e.CIhow*e.CFhow,.45);
 }
 near(builds.at(-1).CF,1);
});

test('risk transfer uses actual remaining work when tracking actual scope, without altering known questions',()=>{
 const p=config({...simple,reviewRequired:false,thetaI:1000,thetaF:1000,thetaR:1000,world_model:'actual_scope',risk_transfer_on_build:true});
 const snapshot={I:0,T:10,H:[.1,1,0,.2,2],E:0,known:[[1,100,10,0]],gross:0,trial:1};
 const r=simulate(p,1,{snapshot,trace:true,budget:1000}),e=r.events.find(e=>e.action==='build');
 assert.equal(e.action,'build');assert.equal(r.initial_actual_remaining_work,20);
 near(e.CFwhat,Math.exp(-.95));near(e.CIwhat,Math.exp(-.15));
 near(e.CFhow,Math.exp(-1.9));near(e.CIhow,Math.exp(-.3));
 assert.equal(e.actual_scope,20);
});

test('risk transfer disabled preserves seeded results, including with action-dependent decay',()=>{
 const p=config({...simple,confidence_decay:.025,CF0:.4,action_dependent_decay:true});
 assert.deepEqual(simulate({...p,risk_transfer_on_build:false},42,{trace:true}),simulate(p,42,{trace:true}));
});
