import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,Channel} from '../dist/model.js';
import {near,simple} from './model-fixtures.mjs';
import {DetectionChannel} from '../dist/model/detection/index.js';
import {resolveConfiguration} from '../dist/model/config.js';

test('economic detection default is unchanged and explicit economic is identical',()=>{
 for(const decision_policy of ['legacy','net_value']){
  const p=config({...simple,T0:30,density:.025,CI0:.5,CF0:.5,thetaI:1,thetaF:1,decision_policy});
  assert.deepEqual(simulate(p,43,{trace:true}),simulate({...p,examination_trigger:'economic'},43,{trace:true}));
 }
});

const scheduled=trigger=>config({...simple,T0:100,CI0:.5,CF0:.5,confidence_decay:.025,
 thetaI:1,thetaF:1,fD:.25,kD:.9,examination_trigger:trigger,examination_interval:trigger==='time'?2:25});
const serviced=r=>r.events.filter(e=>e.action==='review'&&e.milestone!==undefined);

for(const trigger of ['progress','time']){
 test(trigger+' milestones are serviced independently by competing detection channels',()=>{
  const p=scheduled(trigger);
  const r=simulate(p,42,{trace:true,budget:5000}),events=serviced(r);
  assert.ok(events.length>4);
  assert.equal(r.timing.scheduledDetections,events.length);
  assert.ok(!r.events.some(e=>e.action.startsWith('examination_period_')));
  for(const channel of [0,1,3,4]){
   const milestones=events.filter(e=>e.channel===channel);
   assert.ok(milestones.length>1);
   if(trigger==='progress'&&(channel===Channel.ExistingWhat||channel===Channel.ExistingHow)){
    assert.ok(milestones[0].milestone>=p.examination_interval);
   } else {
    assert.equal(milestones[0].milestone,0);
   }
   for(const [i,e] of milestones.entries()){
    assert.ok(i===0||e.milestone>milestones[i-1].milestone);
    near(e.milestone/p.examination_interval,Math.round(e.milestone/p.examination_interval));
    const position=trigger==='time'?e.day:100*(e.acceptedWork+(e.pendingWork??0))/e.understoodScope;
    assert.ok(position+1e-8>=e.milestone);
   }
  }
  // There is no mandatory build pause at a checkpoint.
  const work=r.people.flatMap(person=>person.history);
  assert.ok(work.some(build=>build.kind==='implementation'&&work.some(detection=>
   detection.kind==='detection'&&detection.start<build.start&&build.start<detection.end)));
  assert.ok(r.confidence.existing>=p.CG-1e-8&&r.confidence.future>=p.CG-1e-8);
 });
}

test('schedule pressure favors starting a session but leaves additional participants and release scoring unchanged',()=>{
 const base=config({...simple,R:1,T0:100,reviewRequired:false,thetaI:1,thetaF:10,fD:.25,kD:.9});
 const snapshot={acceptedWork:50,understoodScope:100,hiddenNeeds:[0,1,0,0,0],
  expenditure:0,elapsedDays:0,knownNeeds:[],totalBuiltUnits:50,nextBuildUnit:51};
 const quote=(configuration,next,confidenceDeficit=1)=>{
  const resolved=resolveConfiguration(configuration);
  const channel=new DetectionChannel({id:Channel.FutureWhat,configuration:resolved.detection.channels[Channel.FutureWhat],
    initial:{scope:50,confidenceDeficit}});
  channel.attachExecution({
    state:{resolutionContext:()=>({exposedWork:50,understoodScope:100}),remainingWork:50,identifiedWork:50},
    questionFactory:{estimateQuestion:()=>({remainingExpenditure:()=>({now:1,later:1})})},
    releasePolicy:{releaseSavings:()=>0},readyForRelease:()=>false,codeReview:resolved.codeReview,
  });
  if(next!==undefined)channel.restoreSchedule({next,hasSnapshot:true});
  const value=channel.economicValue(),duration=channel.assignmentEffort();
  channel.assign({person:0});
  return {value,duration,additionalValue:channel.marginalEconomicValue()};
 };
 const due={...base,examination_trigger:'progress',examination_interval:25};
 const ordinary=quote(base);
 const waiting=quote(due,4);
 const ready=quote(due,2);
 assert.deepEqual(waiting,ordinary);
 near(ready.value-ordinary.value,100/base.kB);
 const noDiscoveries=quote(base,undefined,0),scheduledNoDiscoveries=quote(due,2,0);
 near(scheduledNoDiscoveries.value-noDiscoveries.value,100/base.kB);
 assert.equal(scheduledNoDiscoveries.additionalValue,noDiscoveries.additionalValue);
 assert.equal(ready.duration,ordinary.duration);
 assert.equal(ready.additionalValue,ordinary.additionalValue);
 // When implementation and review are complete, the schedule must not
 // change the remaining mandatory confidence work.
 const release={...snapshot,acceptedWork:100,totalBuiltUnits:100,nextBuildUnit:101,
  hiddenNeeds:[1,0,0,1,0]};
 const a=simulate(base,1,{snapshot:release,trace:true});
 const b=simulate(due,1,{snapshot:{...release,detectionSchedule:{0:0,1:0,3:0,4:0}},trace:true});
 assert.deepEqual(a.events,b.events);
 assert.deepEqual(a.expenditure,b.expenditure);
});

test('scheduled snapshot preserves each channel milestone and resumes independently',()=>{
 const p=scheduled('progress');
 let resumed;
 simulate(p,42,{budget:5000,checkpoints:Array.from({length:100},(_,i)=>i+1),
  onCheckpoint:(_,s)=>{
   const milestones=Object.values(s.detectionSchedule);
   if(!resumed&&milestones.some(n=>n>1)&&milestones.some(n=>n===1))resumed=s;
  }});
 assert.ok(resumed);
 let restored;
 const result=simulate(p,42,{snapshot:resumed,trace:true,budget:5000,
  checkpoints:[resumed.expenditure],onCheckpoint:(_,s)=>restored=s});
 assert.deepEqual(restored.detectionSchedule,resumed.detectionSchedule);
 for(const e of serviced(result)){
  assert.ok(e.milestone>=resumed.detectionSchedule[e.channel]*p.examination_interval);
 }
 // Legacy snapshots still restore; a scheduled snapshot with no schedule
 // information is ambiguous and remains invalid.
 const base={acceptedWork:5,understoodScope:10,hiddenNeeds:[.1,.1,0,.1,.1],
  expenditure:5,knownNeeds:[],totalBuiltUnits:5,nextBuildUnit:6};
 const legacy=config({...simple,reviewRequired:false,examination_trigger:'progress',examination_interval:25});
 assert.throws(()=>simulate(legacy,1,{snapshot:base}),/requires policy state/);
 let migrated;
 simulate(legacy,1,{snapshot:{...base,examinationPolicyState:{next:3,active:true,reviewed:true}},
  budget:1000,checkpoints:[5],onCheckpoint:(_,s)=>migrated=s.detectionSchedule});
 assert.deepEqual(migrated,{0:3,1:3,3:3,4:3});
 assert.throws(()=>simulate({...legacy,examination_interval:0},1),/invalid examination policy/);
});
