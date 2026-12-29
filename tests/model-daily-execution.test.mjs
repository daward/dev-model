import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config, simulateProject, InvestmentQueue} from '../dist/model.js';
import {activityTrace, bucketActivity} from '../dist/ui/activity.js';

test('daily capacity is allocated to multiple investments without advancing time per investment', () => {
  const queue = new InvestmentQueue();
  const updates = [];
  for (const [value, cap] of [[10, 1], [9, 1], [8, 5]]) {
    queue.add({
      updateEconomicValue: day => updates.push(day),
      dailyCapacity: () => cap,
      availability: () => 'optional',
      economicValue: () => value,
      execute() {},
    });
  }
  queue.updateEconomicValue(7);
  assert.deepEqual(updates, [7, 7, 7]);
  assert.deepEqual(queue.allocate(4, false, true).map(a => a.effort), [1, 1, 2]);
});

test('daily execution retains partial investments, accounts for reviews by need and respects capacity', () => {
  const p = config({R:5,T0:60,reviewRequired:true,tDB:2,fDB:1,kDB:5,confidence_decay:.01});
  let concurrent = 0, question = false, review = false, detection = false;
  let resume;
  const result = simulateProject(p,42,{
    trace:true, budget:1000, checkpoints:Array.from({length:200},(_,i)=>i+1),
    onCheckpoint:(_,snapshot)=>{
      const needs=snapshot.implementation?.implementations??[];
      concurrent=Math.max(concurrent,needs.filter(n=>n.started).length);
      question ||= snapshot.knownNeeds.some(n=>(n.spent??0)>0);
      review ||= (snapshot.pendingReviews??[]).some(n=>(n.spent??0)>0);
      detection ||= Object.values(snapshot.detectionProgress??{}).some(Boolean);
      const pending=needs.reduce((n,k)=>n+k.unsubmittedReview.workUnits,0);
      assert.ok(Math.abs(pending-(snapshot.unsubmittedWork??0))<1e-8);
      if (concurrent>1 && question && review && detection) resume ??= snapshot;
    }
  });
  assert.ok(concurrent>1 && question && review && detection && resume);
  const days=result.events.filter(e=>e.action==='day_end');
  assert.equal(days.length,result.days);
  let previous=0;
  for(const [i,day] of days.entries()){
    assert.equal(day.day,i+1);
    const effort=day.expenditure-previous;
    assert.ok(effort<=p.R+1e-8 && effort<=day.allocated+1e-8);
    assert.ok(Math.abs(effort-['building','resolution','review','existingWhat','futureWhat','existingHow','futureHow'].reduce((sum,k)=>sum+day[k],0))<1e-8);
    previous=day.expenditure;
  }
  assert.ok(Math.abs(result.reviews.pendingWork)<1e-8);
  const resumed=simulateProject(p,42,{snapshot:resume,budget:1000});
  assert.ok(resumed.days>=resume.elapsedDays);
  assert.ok(Math.abs(resumed.reviews.pendingWork)<1e-8);
});

test('activity chart accounts for concurrent work as shares of the same day', () => {
  const trace=activityTrace(5);
  trace.observe({action:'initial',daily:1,day:0});
  trace.observe({action:'build',day:1,expenditure:1});
  trace.observe({action:'day_end',day:1,building:2,resolution:1,futureWhat:1});
  const [bucket]=bucketActivity([trace.finish(true)],1,1);
  assert.deepEqual(bucket.map(Math.round),[40,20,20,0,0,0,0,20,0]);
});
