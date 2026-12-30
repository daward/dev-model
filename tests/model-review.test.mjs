import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,CodeReview,createNeedFactory} from '../dist/model.js';
import {near,simple} from './model-fixtures.mjs';

test('pending investment and actual waiting time',()=>{const a=simulate(config({...simple,tDB:0}),1,{trace:true}),b=simulate(config({...simple,tDB:3}),1,{trace:true,checkpoints:[5],branches:2});const expected=10+a.implementation.resolvedStories.reduce((n,x)=>n+new CodeReview(config(simple)).cost(x.built,x),0);near(a.expenditure.total,expected);near(b.expenditure.total,expected);near(a.days,expected/simple.R);near(b.days,expected/simple.R+b.reviews?.idleDays);assert.ok(b.reviews?.idleDays>0&&b.reviews?.idleDays<=3);near(b.reviews?.peakPending,10);near(b.reviews?.pendingWork,0);near(b.events[0].acceptedWork,0);near(b.events[0].pendingWork,0);near(b.events.find(e=>e.action==='build').pendingWork,1);near(b.events[0].existingConfidence,.81);near(b.events[0].existingWhatConfidence,.9);near(b.events[0].existingHowConfidence,.9);assert.ok(Number.isFinite(b.forecasts[0].meanDays));});

test('code review changes existing how only, absent decay',()=>{const r=simulate(config({...simple,betaB:1,kDB:5,tDB:1}),1,{trace:true});for(const [i,e] of r.events.entries())if(e.action==='code_review'){const prev=r.events[i-1];near(e.existingWhatConfidence,prev.existingWhatConfidence);near(e.futureWhatConfidence,prev.futureWhatConfidence);near(e.futureHowConfidence,prev.futureHowConfidence);assert.ok(e.existingHowConfidence>prev.existingHowConfidence);}});

test('review expense scales with actual batch size and both complexities, within empirical relative bounds',()=>{
 const p=config({fDB:.1,kB:2,requirements_complexity:0,code_complexity:0});
 const review=new CodeReview(p);
 const local={requirements_complexity:0,code_complexity:0};
 near(review.cost(0,local),.1);
 near(review.cost(2,local),.2);
 near(review.cost(4,local),.3);
 near(review.cost(2,{...local,requirements_complexity:.2}),.22);
 near(review.cost(2,{...local,code_complexity:.2}),.22);
 near(review.cost(2,{requirements_complexity:.2,code_complexity:.2}),.24);
 near(review.cost(10000,local),.1*24.5);
 near(new CodeReview({...p,kB:4}).cost(4,local),review.cost(2,local));
});

test('reviews follow each completed implementation need, at its actual extent',()=>{const p=config({...simple,T0:7,fDB:.1,requirements_complexity:.5});const r=simulate(p,42,{trace:true});const reviews=r.events.filter(e=>e.action==='code_review');assert.ok(reviews.length>1);near(reviews[0].accepted,createNeedFactory(p,42).implementationNeeds(7)[0].resolve({exposedWork:0,understoodScope:7}).implementationAdded);assert.equal(reviews.length,r.implementation.resolvedStories.length);for(let i=0;i<reviews.length;i++){near(reviews[i].accepted,r.implementation.resolvedStories[i].built);near(reviews[i].cost,new CodeReview(p).cost(reviews[i].accepted,r.implementation.resolvedStories[i]));near(reviews[i].requirements_complexity,p.requirements_complexity*r.implementation.resolvedStories[i].initial/p.T0);near(reviews[i].code_complexity,p.code_complexity*r.implementation.resolvedStories[i].initial/p.T0);}assert.ok(reviews.some(e=>e.cost!==reviews[0].cost));near(r.reviews?.effort,reviews.reduce((n,e)=>n+e.cost,0));near(r.expenditure.total,r.expenditure.building+r.reviews?.effort+r.expenditure.existingDetection+r.expenditure.futureDetection+r.expenditure.resolution+r.expenditure.idle);});

test('original code review discovery and expenditure stay exactly the same when no future examination intervenes',()=>{
 const p=config({...simple,T0:40,CI0:.75,CF0:1,thetaR:.1,betaB:1,requirements_complexity:.5,code_complexity:.5});
 const a=simulate(p,6,{trace:true,budget:1000}),b=simulate({...p,world_model:'actual_scope'},6,{trace:true,budget:1000});
 assert.ok(a.alignmentNeeds.codeReviewQuestions>0);assert.equal(a.alignmentNeeds.codeReviewQuestions,b.alignmentNeeds.codeReviewQuestions);assert.equal(a.alignmentNeeds.existingQuestions,b.alignmentNeeds.existingQuestions);
 const strip=events=>events.map(({actualScope,actualRemainingWork,cost,...e})=>e.action==='code_review'?{...e,cost}:e);
 assert.deepEqual(strip(a.events),strip(b.events));
 near(a.expenditure.total,b.expenditure.total);near(a.reviews?.effort,b.reviews?.effort);
});

test('risk transfers when building pending work, not again on code review',()=>{
 const p=config({...simple,CI0:.81,CF0:.25,thetaI:1000,thetaF:1000,risk_transfer_on_build:true});
 const r=simulate(p,1,{trace:true,budget:1000});
 for(const [i,e] of r.events.entries()){
  if(e.action==='build'&&e.pendingWork>0&&e.expenditure<=r.release?.implementationEffort+1e-9){near(e.futureWhatConfidence,Math.pow(.5,1-(e.acceptedWork+e.pendingWork)/p.T0));}
  if(e.action==='code_review'){const prev=r.events[i-1];near(e.futureWhatConfidence,prev.futureWhatConfidence);near(e.existingWhatConfidence,prev.existingWhatConfidence);near(e.futureHowConfidence,prev.futureHowConfidence);}
 }
});

test('alignment need ledger opens at zero and counts implementation and questions without pre-seeding',()=>{
 const p=config({T0:100,R:5,reviewRequired:true,examination_trigger:'time',examination_interval:5});
 for(const seed of [1,2,3]){
  const r=simulate(p,seed,{trace:true,budget:5000});
  assert.equal(r.events[0].open_alignment_needs,0);
  assert.equal(r.events[0].identified_alignment_needs,0);
  assert.equal(r.events[0].acceptedWork,0);assert.ok(r.events[0].understoodScope>0);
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
  assert.equal(r.alignmentNeeds.open,0);
  assert.equal(r.alignmentNeeds.identified,previous);
  assert.ok(r.alignmentNeeds.implementationIdentified>0);
 }
});

test('fixed seeded implementation need sizes are independent of overall complexity',()=>{
 const p=config({...simple,T0:100,CI0:1,CF0:1,reviewRequired:true});
 const a=simulate({...p,requirements_complexity:0,code_complexity:0},42,{trace:true});
 const b=simulate({...p,requirements_complexity:1,code_complexity:1},42,{trace:true});
 const sizes=r=>r.implementation.resolvedStories.map(x=>x.initial);
 assert.deepEqual(sizes(a),sizes(b));assert.ok(new Set(sizes(a)).size>1);
 assert.ok(sizes(a).slice(0,-1).every(x=>x>=1.5&&x<=4.5));
 near(sizes(a).reduce((x,y)=>x+y,0),100);
 near(b.implementation.resolvedStories.reduce((n,x)=>n+x.requirements_complexity,0),1);
 near(b.implementation.resolvedStories.reduce((n,x)=>n+x.code_complexity,0),1);
 assert.ok(b.reviews?.effort>a.reviews?.effort);
 assert.equal(a.alignmentNeeds.open,0);assert.equal(b.alignmentNeeds.open,0);
 assert.equal(a.reviews?.batches,b.reviews?.batches);
 assert.notDeepEqual(sizes(a),sizes(simulate(p,43,{trace:true})));
});
