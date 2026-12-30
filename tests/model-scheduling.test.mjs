import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate} from '../dist/model.js';
import {near,simple} from './model-fixtures.mjs';

test('economic examination default is unchanged and explicit economic is identical',()=>{
 for(const decision_policy of ['legacy','net_value']){
 const p=config({...simple,T0:30,density:.025,CI0:.5,CF0:.5,thetaI:1,thetaF:1,decision_policy});
 assert.deepEqual(simulate(p,43,{trace:true}),simulate({...p,examination_trigger:'economic'},43,{trace:true}));
 }
});

test('progress examination starts once per milestone, not on every build or rework',()=>{
 const p=config({...simple,T0:40,CI0:.8,CF0:.4,thetaI:1,thetaF:.1,confidence_decay:.01,scope_change_magnitude:0,examination_trigger:'progress',examination_interval:25});
 const r=simulate(p,21,{trace:true,budget:2000});
 const starts=r.events.filter(e=>e.action==='examination_period_start');
 assert.deepEqual(starts.map(e=>e.milestone),[0,25,50,75]);
 assert.equal(r.timing?.examinationPeriods,4);
 let start;
 const periods=[];
 for(const e of r.events){
  if(e.action==='examination_period_start'){
   assert.equal(start,undefined);start=e.day;assert.ok(e.position+1e-8>=e.milestone);
  }
  if(e.action==='examination_period_end'){
   assert.notEqual(start,undefined);periods.push([start,e.day]);start=undefined;
  }
 }
 assert.equal(start,undefined);
 const inPeriod=day=>periods.some(([from,to])=>day>=from&&day<to);
 const assignments=r.people.flatMap(person=>person.history);
 // Existing commitments can continue, but new implementation cannot start
 // during a scheduled period.
 const builds=assignments.filter(a=>a.kind==='implementation');
 assert.ok(builds.length>0);
 assert.ok(builds.every(a=>!inPeriod(a.start)));
 const detection=assignments.filter(a=>a.kind==='detection'&&a.start<r.release.implementationDay);
 assert.ok(detection.length>0);
 assert.ok(detection.every(a=>inPeriod(a.start)));assert.ok(r.confidence.existing>=p.CG-1e-8&&r.confidence.future>=p.CG-1e-8);
 near(r.expenditure.total,r.expenditure.building+r.expenditure.existingDetection+r.expenditure.futureDetection+r.expenditure.resolution+r.reviews?.effort+r.expenditure.idle);
});

test('100 percent schedule permits only initial discretionary examination and normal release',()=>{
 const r=simulate(config({...simple,CI0:.4,CF0:.4,thetaI:1,thetaF:.1,examination_trigger:'progress',examination_interval:100}),31,{trace:true,budget:2000});
 assert.deepEqual(r.events.filter(e=>e.action==='examination_period_start').map(e=>e.milestone),[0]);
 assert.ok(r.confidence.existing>=simple.CG-1e-8&&r.confidence.future>=simple.CG-1e-8);
});

test('time schedule opens at elapsed day boundaries including during review waiting',()=>{
 const p=config({...simple,tDB:3,examination_trigger:'time',examination_interval:1});
 // Give continuation branches enough paid capacity to exercise scheduling.
 const r=simulate(p,1,{trace:true,checkpoints:[5],branches:2,budget:500});
 const starts=r.events.filter(e=>e.action==='examination_period_start');
 assert.equal(starts[0].milestone,0);
 assert.ok(starts.every((e,i)=>e.day+1e-8>=e.milestone&&(i===0||e.milestone>starts[i-1].milestone)));
 const reviews=r.people.flatMap(person=>person.history.filter(a=>a.kind==='codeReview'));
 assert.ok(reviews.length>0);
 const firstReview=Math.min(...reviews.map(a=>a.start));
 assert.ok(starts.some(e=>e.day>0&&e.pendingWork>0&&e.day<firstReview),'time checkpoint reached with work awaiting review');
 assert.ok(r.days>5.1&&r.expenditure.total>11,'real reviews now consume time and effort');assert.ok(Number.isFinite(r.forecasts[0].meanDays));
});

test('scheduled snapshots preserve consumed and active periods',()=>{
 const p=config({...simple,reviewRequired:false,examination_trigger:'progress',examination_interval:25});
 const base={acceptedWork:5,understoodScope:10,hiddenNeeds:[.1,.1,0,.1,.1],expenditure:5,knownNeeds:[],totalBuiltUnits:0,nextBuildUnit:1};
 assert.throws(()=>simulate(p,1,{snapshot:base}),/requires policy state/);
 const active=simulate(p,1,{snapshot:{...base,examinationPolicyState:{next:3,active:true,reviewed:true}},trace:true});
 const policyEvents=r=>r.events.filter(e=>e.action.startsWith('examination_period_')||e.action==='review');
 assert.equal(policyEvents(active)[0].action,'examination_period_end');
 const unreviewed=simulate(p,1,{snapshot:{...base,examinationPolicyState:{next:3,active:true,reviewed:false}},trace:true});
 assert.equal(policyEvents(unreviewed)[0].action,'review');
 const firstEnd=policyEvents(unreviewed).findIndex(e=>e.action==='examination_period_end');
 assert.ok(firstEnd>0);
 assert.ok(policyEvents(unreviewed).slice(0,firstEnd).every(e=>e.action==='review'));
 assert.deepEqual(unreviewed.events.filter(e=>e.action==='examination_period_start').map(e=>e.milestone),[75]);
 assert.deepEqual(active.events.filter(e=>e.action==='examination_period_start').map(e=>e.milestone),[75]);
 assert.throws(()=>simulate({...p,examination_interval:0},1),/invalid examination policy/);
});

test('scheduled progress and time are independent of detection sensitivity',()=>{
 for(const trigger of ['progress','time']){
  const p=config({T0:50,R:10,examination_trigger:trigger,examination_interval:trigger==='time'?2:10,thetaI:1000,thetaF:1000,confidence_decay:.025});
  const r=simulate(p,42,{trace:true,budget:5000});
  assert.ok(r.timing.examinationPeriods>2);
  assert.deepEqual(r,simulate({...p,thetaI:.001,thetaF:.001},42,{trace:true,budget:5000}),'scheduled examination timing and amount ignore sensitivity');
 }
});

// The old policy assumed exactly one detection session per checkpoint.
// Independent channels and retained commitments make that a separate model decision.
test.todo('define scheduled detection period completion with concurrent channel investments');
