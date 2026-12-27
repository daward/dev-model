import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,reviewCost,implementationExtent,REVIEW_EFFORT_MAX_MULTIPLIER} from '../dist/model.js';
import {near,simple} from './model-fixtures.mjs';

test('pending investment and actual waiting time',()=>{const a=simulate(config({...simple,tDB:0}),1,{trace:true}),b=simulate(config({...simple,tDB:3}),1,{trace:true,checkpoints:[5],branches:2});const expected=10+a.story_resolutions.reduce((n,x)=>n+reviewCost(config(simple),x.built,x),0);near(a.effort,expected);near(b.effort,expected);near(a.days,expected/simple.R);near(b.days,expected/simple.R+b.idle_days);assert.ok(b.idle_days>0&&b.idle_days<=3);near(b.peak_pending,10);near(b.pending_investment,0);near(b.events[0].I,0);near(b.events[0].P,0);near(b.events.find(e=>e.action==='build').P,1);near(b.events[0].CI,.81);near(b.events[0].CIwhat,.9);near(b.events[0].CIhow,.9);assert.ok(Number.isFinite(b.forecasts[0].mean_days));});

test('code review changes existing how only, absent decay',()=>{const r=simulate(config({...simple,betaB:1,kDB:5,tDB:1}),1,{trace:true});for(const [i,e] of r.events.entries())if(e.action==='code_review'){const prev=r.events[i-1];near(e.CIwhat,prev.CIwhat);near(e.CFwhat,prev.CFwhat);near(e.CFhow,prev.CFhow);assert.ok(e.CIhow>prev.CIhow);}});

test('review expense scales with actual batch size and both complexities, within empirical relative bounds',()=>{const p=config({fDB:.1,kB:2,requirements_complexity:0,code_complexity:0});near(reviewCost(p,0),.1);near(reviewCost(p,2),.2);near(reviewCost(p,4),.3);near(reviewCost({...p,T0:10,requirements_complexity:1},2),.22);near(reviewCost({...p,T0:10,code_complexity:1},2),.22);near(reviewCost({...p,T0:10,requirements_complexity:1,code_complexity:1},2),.24);near(reviewCost(p,10000),.1*REVIEW_EFFORT_MAX_MULTIPLIER);near(reviewCost({...p,kB:4},4),reviewCost(p,2));});

test('reviews follow each completed implementation need, at its actual extent',()=>{const p=config({...simple,T0:7,fDB:.1,requirements_complexity:.5});const r=simulate(p,42,{trace:true});const reviews=r.events.filter(e=>e.action==='code_review');assert.ok(reviews.length>1);near(reviews[0].accepted,implementationExtent(42,0,7));assert.equal(reviews.length,r.story_resolutions.length);for(let i=0;i<reviews.length;i++){near(reviews[i].accepted,r.story_resolutions[i].built);near(reviews[i].cost,reviewCost(p,reviews[i].accepted,r.story_resolutions[i]));near(reviews[i].requirements_complexity,p.requirements_complexity*r.story_resolutions[i].initial/p.T0);near(reviews[i].code_complexity,p.code_complexity*r.story_resolutions[i].initial/p.T0);}assert.ok(reviews.some(e=>e.cost!==reviews[0].cost));near(r.review_effort,reviews.reduce((n,e)=>n+e.cost,0));near(r.effort,r.build+r.review_effort+r.detect_I+r.detect_F+r.resolution);});

test('original code review discovery and expenditure stay exactly the same when no future examination intervenes',()=>{
 const p=config({...simple,T0:40,CI0:.75,CF0:1,thetaR:.1,betaB:1,requirements_complexity:.5,code_complexity:.5});
 const a=simulate(p,6,{trace:true,budget:1000}),b=simulate({...p,world_model:'actual_scope'},6,{trace:true,budget:1000});
 assert.ok(a.questions_B>0);assert.equal(a.questions_B,b.questions_B);assert.equal(a.questions_I,b.questions_I);
 const strip=events=>events.map(({actual_scope,actual_remaining_work,cost,...e})=>e.action==='code_review'?{...e,cost}:e);
 assert.deepEqual(strip(a.events),strip(b.events));
 near(a.effort,b.effort);near(a.review_effort,b.review_effort);
});

test('risk transfers when building pending work, not again on code review',()=>{
 const p=config({...simple,CI0:.81,CF0:.25,thetaI:1000,thetaF:1000,risk_transfer_on_build:true});
 const r=simulate(p,1,{trace:true,budget:1000});
 for(const [i,e] of r.events.entries()){
  if(e.action==='build'&&e.P>0&&e.E<=r.first_implementation_effort+1e-9){near(e.CFwhat,Math.pow(.5,1-(e.I+e.P)/p.T0));}
  if(e.action==='code_review'){const prev=r.events[i-1];near(e.CFwhat,prev.CFwhat);near(e.CIwhat,prev.CIwhat);near(e.CFhow,prev.CFhow);}
 }
});

test('alignment need ledger opens at zero and counts implementation and questions without pre-seeding',()=>{
 const p=config({T0:100,R:5,reviewRequired:true,examination_trigger:'time',examination_interval:5});
 for(const seed of [1,2,3]){
  const r=simulate(p,seed,{trace:true,budget:5000});
  assert.equal(r.events[0].open_alignment_needs,0);
  assert.equal(r.events[0].identified_alignment_needs,0);
  assert.equal(r.events[0].I,0);assert.ok(r.events[0].T>0);
  const firstBuild=r.events.findIndex(e=>e.action==='build');
  const firstDetection=r.events.findIndex(e=>e.action==='review'&&e.channel===1);
  assert.ok(firstDetection>=0&&firstDetection<firstBuild);
  let previous=0;
  for(const [i,e] of r.events.entries()){
   if(e.action==='build'){
    assert.ok(r.events[i-1].open_implementation_needs>0);
    assert.equal(e.identified_alignment_needs,r.events[i-1].identified_alignment_needs);
   }
   assert.equal(e.open_alignment_needs,e.open_implementation_needs+e.open_question_needs);
   assert.ok(e.identified_alignment_needs>=previous);
   assert.ok(e.open_alignment_needs<=e.identified_alignment_needs);
   previous=e.identified_alignment_needs;
  }
  assert.equal(r.alignment_needs_open,0);
  assert.equal(r.alignment_needs_identified,previous);
  assert.ok(r.implementation_needs_identified>0);
 }
});

test('fixed seeded implementation need sizes are independent of overall complexity',()=>{
 const p=config({...simple,T0:100,CI0:1,CF0:1,reviewRequired:true});
 const a=simulate({...p,requirements_complexity:0,code_complexity:0},42,{trace:true});
 const b=simulate({...p,requirements_complexity:1,code_complexity:1},42,{trace:true});
 const sizes=r=>r.story_resolutions.map(x=>x.initial);
 assert.deepEqual(sizes(a),sizes(b));assert.ok(new Set(sizes(a)).size>1);
 assert.ok(sizes(a).slice(0,-1).every(x=>x>=1.5&&x<=4.5));
 near(sizes(a).reduce((x,y)=>x+y,0),100);
 near(b.story_resolutions.reduce((n,x)=>n+x.requirements_complexity,0),1);
 near(b.story_resolutions.reduce((n,x)=>n+x.code_complexity,0),1);
 assert.ok(b.review_effort>a.review_effort);
 assert.equal(a.alignment_needs_open,0);assert.equal(b.alignment_needs_open,0);
 assert.equal(a.reviewed_batches,b.reviewed_batches);
 assert.notDeepEqual(sizes(a),sizes(simulate(p,43,{trace:true})));
});
