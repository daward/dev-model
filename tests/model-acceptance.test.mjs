import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config} from '../dist/model.js';
import {resolveConfiguration} from '../dist/model/config.js';
import {Channel, detectionChannels} from '../dist/model/common/types.js';
import {DetectionChannel} from '../dist/model/detection/index.js';
import {acceptancePlan} from '../dist/model/detection/acceptance.js';

const goal=-Math.log(.9);
function detections(p,sizes,h){
 // The original fixtures supply detection sizes directly, not scope.
 const configuration=resolveConfiguration({...p,requirements_complexity:1,code_complexity:1});
 return sizes.map((scope,id)=>new DetectionChannel(
  configuration.detection.channels[id],id,{scope,expectedHiddenNeeds:h[id]}).projection(scope));
}
function checkPlan(exams,h,plan){
 assert.ok(plan,'expected feasible plan');
 const state=h.slice();
 for(const {channel,totalCost} of plan){
  const setup=exams[channel].setupCost;
  assert.ok(totalCost>=setup);
  for(const id of detectionChannels){
   const exam=exams[id];
   state[id]=id===channel
    ? exam.project(exam.hiddenNeedsAfterWaiting(state[id],setup),totalCost-setup).remainingHiddenNeeds
    : exam.hiddenNeedsAfterWaiting(state[id],totalCost);
  }
 }
 assert.ok(state[Channel.ExistingWhat]+state[Channel.ExistingHow]<=goal+1e-10);
 assert.ok(state[Channel.FutureWhat]+state[Channel.FutureHow]<=goal+1e-10);
 return plan.reduce((s,{totalCost})=>s+totalCost,0);
}
test('release acceptance can leave an expensive uncertainty channel above half the combined target',()=>{
 const p=config({CG:.9,confidence_decay:0,channels:[{cost:0,rate:.001},{cost:0,rate:1},{cost:0,rate:.5},{cost:0,rate:1}]});
 const h=[.07,0,0,.07,0],sizes=[1,1,1,1,1];
 const exams=detections(p,sizes,h);
 const plan=acceptancePlan(exams,h,p.CG);
 assert.deepEqual(plan.map(({channel})=>channel),[3]);
 const effort=checkPlan(exams,h,plan);
 assert.ok(effort<1.37, 'can meet the combined target cheaply');
});
test('release acceptance leaves a pair alone when combined confidence already meets target',()=>{
 const p=config({CG:.9,confidence_decay:0});
 const h=[.09,0,0,.01,0];
 assert.deepEqual(acceptancePlan(detections(p,[1,1,1,1,1],h),h,p.CG),[]);
});
test('release acceptance satisfies both pairs with decay and setup costs',()=>{
 const p=config({CG:.9,confidence_decay:.025,R:10,channels:[{cost:.25,rate:50},{cost:.25,rate:50},{cost:.25,rate:50},{cost:.25,rate:50}]});
 const h=[.3,.1,0,.4,.1],sizes=[20,1,1,20,1];
 const exams=detections(p,sizes,h);
 checkPlan(exams,h,acceptancePlan(exams,h,p.CG));
});
