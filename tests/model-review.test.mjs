import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,legacyFeedbackEffectiveness} from '../dist/model.js';
import {near,simple,createNeedFactory} from './model-fixtures.mjs';
import {resolveConfiguration} from '../dist/model/config.js';
import {createDetectionChannels,reviewCost} from '../dist/model/detection/index.js';
import {createProject} from '../dist/model/project.js';

test('pending review latency delays acceptance and consumes paid idle capacity',()=>{
 const run=readyDay=>{
  const p=config({...simple,R:2,tDB:readyDay,CI0:1,CF0:1});
  const snapshot={acceptedWork:0,understoodScope:10,hiddenNeeds:[0,0,0,0,0],
   expenditure:0,elapsedDays:0,knownNeeds:[],totalBuiltUnits:10,nextBuildUnit:11,
   pendingReviews:[{workUnits:10,readyDay,feedbackOpportunities:0,author:0}]};
  return simulate(p,1,{snapshot,trace:true,checkpoints:[1],branches:2});
 };
 const a=run(0),b=run(3);
 const expected=reviewCost({configuration: resolveConfiguration(config({...simple,R:2})).codeReview, amount: 10,
  complexity: {requirements_complexity:1,code_complexity:1}});
 for(const [result,readyDay] of [[a,0],[b,3]]){
  near(result.reviews.effort,expected);
  near(result.reviews.pendingWork,0);near(result.reviews.peakPending,10);
  near(result.events[0].acceptedWork,0);near(result.events[0].pendingWork,10);
  const review=result.events.find(e=>e.action==='code_review');
  assert.equal(review.author,0);assert.equal(review.reviewer,1);
  near(review.acceptedWork,10);near(review.pendingWork,0);
  const [participation]=result.people[1].history;
  near(participation.start,readyDay);
  near(participation.effort,expected);
  near(result.days,readyDay+Math.ceil(expected*32)/32);
  near(result.expenditure.total,result.days*2);
  near(result.expenditure.idle,result.expenditure.total-expected);
 }
 near(b.days-a.days,3);near(b.reviews.idleDays,3);
 near(b.expenditure.total-a.expenditure.total,6);
 assert.ok(Number.isFinite(b.forecasts[0].meanDays));
});

test('code review changes existing how only, absent decay',()=>{const r=simulate(config({...simple,betaB:1,kDB:legacyFeedbackEffectiveness(5),tDB:1}),1,{trace:true});for(const [i,e] of r.events.entries())if(e.action==='code_review'){const prev=r.events[i-1];near(e.existingWhatConfidence,prev.existingWhatConfidence);near(e.futureWhatConfidence,prev.futureWhatConfidence);near(e.futureHowConfidence,prev.futureHowConfidence);assert.ok(e.existingHowConfidence>prev.existingHowConfidence);}});

test('review expense scales with actual batch size and both complexities, within empirical relative bounds',()=>{
 const p=config({fDB:.1,kB:2,requirements_complexity:0,code_complexity:0});
 const configuration=resolveConfiguration(p).codeReview;
 const local={requirements_complexity:0,code_complexity:0};
 near(reviewCost({configuration, amount: 0,complexity: local}),.1);
 near(reviewCost({configuration, amount: 2,complexity: local}),.2);
 near(reviewCost({configuration, amount: 4,complexity: local}),.3);
 near(reviewCost({configuration, amount: 2,complexity: {...local,requirements_complexity:.2}}),.22);
 near(reviewCost({configuration, amount: 2,complexity: {...local,code_complexity:.2}}),.22);
 near(reviewCost({configuration, amount: 2,complexity: {requirements_complexity:.2,code_complexity:.2}}),.24);
 near(reviewCost({configuration, amount: 10000,complexity: local}),.1*24.5);
 near(reviewCost({configuration: resolveConfiguration({...p,kB:4}).codeReview, amount: 4,complexity: local}),reviewCost({configuration, amount: 2,complexity: local}));
});

test('reviews follow each completed implementation need, at its actual extent',()=>{const p=config({...simple,T0:7,fDB:.1,requirements_complexity:.5});const r=simulate(p,42,{trace:true});const reviews=r.events.filter(e=>e.action==='code_review');assert.ok(reviews.length>1);near(reviews[0].accepted,createNeedFactory(p,42).implementationNeeds(7)[0].resolve({exposedWork:0,understoodScope:7}).implementationAdded);assert.equal(reviews.length,r.implementation.resolvedStories.length);for(let i=0;i<reviews.length;i++){near(reviews[i].accepted,r.implementation.resolvedStories[i].built);near(reviews[i].cost,reviewCost({configuration: resolveConfiguration(p).codeReview, amount: reviews[i].accepted,complexity: r.implementation.resolvedStories[i]}));near(reviews[i].requirements_complexity,p.requirements_complexity*r.implementation.resolvedStories[i].initial/p.T0);near(reviews[i].code_complexity,p.code_complexity*r.implementation.resolvedStories[i].initial/p.T0);}assert.ok(reviews.some(e=>e.cost!==reviews[0].cost));near(r.reviews?.effort,reviews.reduce((n,e)=>n+e.cost,0));near(r.expenditure.total,r.expenditure.building+r.reviews?.effort+r.expenditure.existingDetection+r.expenditure.futureDetection+r.expenditure.resolution+r.expenditure.idle);});

test('isolated code review discovers feedback consistently in both scope models',()=>{
 const p=config({...simple,T0:40,R:2,CG:.005,tDB:0,thetaI:1000,thetaF:1000,
  kDB:legacyFeedbackEffectiveness(100),betaB:1,thetaR:1000,requirements_complexity:.5,code_complexity:.5});
 const snapshot={acceptedWork:0,understoodScope:40,hiddenNeeds:[0,0,0,4,0],
  expenditure:0,elapsedDays:0,knownNeeds:[],totalBuiltUnits:40,nextBuildUnit:41,
  pendingReviews:[{workUnits:40,readyDay:0,feedbackOpportunities:40,author:0}]};
 const a=simulate(p,6,{snapshot,trace:true}),b=simulate({...p,world_model:'actual_scope'},6,{snapshot,trace:true});
 for(const r of [a,b]){
  assert.equal(r.reviews.batches,1);
  assert.ok(r.alignmentNeeds.codeReviewQuestions>0);
  assert.equal(r.alignmentNeeds.existingQuestions,r.alignmentNeeds.codeReviewQuestions);
  assert.equal(r.alignmentNeeds.futureQuestions,0);
  assert.equal(r.events.filter(e=>e.action==='review').length,0);
  const review=r.events.find(e=>e.action==='code_review');
  assert.equal(review.found,r.alignmentNeeds.codeReviewQuestions);
  assert.equal(review.author,0);assert.equal(review.reviewer,1);
  assert.ok(review.existingHowConfidence>r.events[0].existingHowConfidence);
 }
 assert.deepEqual(a.alignmentNeeds,b.alignmentNeeds);
 near(a.expenditure.total,b.expenditure.total);near(a.reviews.effort,b.reviews.effort);
 const review=r=>r.events.find(e=>e.action==='code_review');
 for(const key of ['found','cost','existingHowConfidence'])near(review(a)[key],review(b)[key]);
});

test('risk transfers on implementation effort, not on acceptance of pending work',()=>{
 const p=config({...simple,R:2,CI0:.81,CF0:.25,CG:.1,risk_transfer_on_build:true});
 const configuration=resolveConfiguration(p);
 const channels=createDetectionChannels({configuration:configuration.detection,
  initial:{scope:10,acceptedWork:0,actualScope:10,fixedScope:true},seed:1});
 const project=createProject({actualScope:10,understoodScope:10,completedWork:0,fixedScope:true,
  implementationIdentified:0,reviewsRequired:true,unsubmittedWork:0,buildingMultiplier:()=>1,channels});
 for(const channel of Object.values(channels)){
  channel.attachExecution({state:project,listeners:[]});
  channel.onWorking({kind:'implementation',effort:2,amount:2});
 }
 const state=project.confidenceState;
 near(state.futureWhatConfidence,Math.pow(.5,.8));
 near(state.futureHowConfidence,Math.pow(.5,.8));
 near(state.existingWhatConfidence,.9*Math.pow(.5,.2));
 near(state.existingHowConfidence,.9*Math.pow(.5,.2));
 near(state.existingWhatConfidence*state.futureWhatConfidence,.45);
 near(state.existingHowConfidence*state.futureHowConfidence,.45);

 const snapshot={acceptedWork:0,understoodScope:10,hiddenNeeds:project.snapshot().hiddenNeeds,
  expenditure:0,elapsedDays:0,knownNeeds:[],totalBuiltUnits:10,nextBuildUnit:11,
  pendingReviews:[{workUnits:10,readyDay:0,feedbackOpportunities:0,author:0}]};
 const r=simulate(p,1,{snapshot,trace:true});
 const review=r.events.find(e=>e.action==='code_review');
 assert.ok(review);
 assert.equal(r.expenditure.building,0);
 assert.equal(r.events.filter(e=>e.action==='review').length,0);
 for(const key of Object.keys(state))near(review[key],state[key]);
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
 const sizes=r=>r.implementation.resolvedStories.map(x=>x.initial).sort((x,y)=>x-y);
 const aSizes=sizes(a),bSizes=sizes(b);
 assert.equal(aSizes.length,bSizes.length);
 aSizes.forEach((size,i)=>near(size,bSizes[i]));
 assert.ok(new Set(aSizes).size>1);
 assert.ok(aSizes.slice(1).every(x=>x>=1.5&&x<=4.5));
 near(sizes(a).reduce((x,y)=>x+y,0),100);
 near(b.implementation.resolvedStories.reduce((n,x)=>n+x.requirements_complexity,0),1);
 near(b.implementation.resolvedStories.reduce((n,x)=>n+x.code_complexity,0),1);
 assert.ok(b.reviews?.effort>a.reviews?.effort);
 assert.equal(a.alignmentNeeds.open,0);assert.equal(b.alignmentNeeds.open,0);
 assert.equal(a.reviews?.batches,b.reviews?.batches);
 assert.notDeepEqual(sizes(a),sizes(simulate(p,43,{trace:true})));
});

test('explicit zero feedback restores no deficit through either feedback route',()=>{
 for(const reviewRequired of [false,true]){
  const p=config({T0:4,R:2,CI0:.5,CF0:1,CG:.1,density:0,confidence_decay:0,
   action_dependent_decay:false,risk_transfer_on_build:false,initial_understood_scope:4,
   reviewRequired,betaB:1,kDB:0,thetaI:1000,thetaF:1000,thetaR:1,fD:.125,build_variability:0});
  const run=kDB=>simulate({...p,kDB},42,{trace:true,budget:100});
  const action=reviewRequired?'code_review':'incidental';
  for(const [effectiveness,result] of [[0,run(0)],[.5,run(.5)]]){
   const events=result.events.filter(e=>e.action===action);
   assert.ok(events.length>0);
   assert.ok(result.events[0].existingHowConfidence<1);
   const restored=events.some(e=>e.existingHowConfidence>result.events[result.events.indexOf(e)-1].existingHowConfidence+1e-9);
   assert.equal(restored,effectiveness>0);
   if(!effectiveness)for(const event of events){
    near(event.existingHowConfidence,result.events[result.events.indexOf(event)-1].existingHowConfidence);
    assert.equal(event.found,0);
   }
  }
 }
});
