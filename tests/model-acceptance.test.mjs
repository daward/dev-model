import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config} from '../dist/model.js';
import {acceptancePlan} from '../dist/model/acceptance.js';
import {decay, detectionCost, detectionRate, flow, ids, combined} from '../dist/model/economics.js';

const goal=-Math.log(.9);
function checkPlan(p,sizes,h,plan){
 assert.ok(plan,'expected feasible plan');
 const state=h.slice();
 for(const {channel:j,totalCost:t} of plan){
  const f=detectionCost(p,j),a=decay(p).map(d=>d/p.R);
  assert.ok(t>=f);
  for(const k of ids)state[k]=k===j?flow(state[k]+a[k]*f,a[k],detectionRate(p,k)/sizes[k],t-f)[0]:state[k]+a[k]*t;
 }
 assert.ok(combined(state,0)<=goal+1e-10&&combined(state,1)<=goal+1e-10);
 return plan.reduce((s,{totalCost})=>s+totalCost,0);
}
test('release acceptance can leave an expensive uncertainty channel above half the combined target',()=>{
 const p=config({CG:.9,confidence_decay:0,channels:[{cost:0,rate:.001},{cost:0,rate:1},{cost:0,rate:.5},{cost:0,rate:1}]});
 const h=[.07,0,0,.07,0],sizes=[1,1,1,1,1];
 const plan=acceptancePlan(p,sizes,h);
 assert.deepEqual(plan.map(({channel})=>channel),[3]);
 const effort=checkPlan(p,sizes,h,plan);
 assert.ok(effort<1.37, 'can meet the combined target cheaply');
});
test('release acceptance leaves a pair alone when combined confidence already meets target',()=>{
 const p=config({CG:.9,confidence_decay:0});
 assert.deepEqual(acceptancePlan(p,[1,1,1,1,1],[.09,0,0,.01,0]),[]);
});
test('release acceptance satisfies both pairs with decay and setup costs',()=>{
 const p=config({CG:.9,confidence_decay:.025,R:10,channels:[{cost:.25,rate:50},{cost:.25,rate:50},{cost:.25,rate:50},{cost:.25,rate:50}]});
 const h=[.3,.1,0,.4,.1],sizes=[20,1,1,20,1];
 checkPlan(p,sizes,h,acceptancePlan(p,sizes,h));
});
