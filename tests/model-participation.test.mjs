import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,legacyFeedbackEffectiveness} from '../dist/model.js';
import {InvestmentQueue} from '../dist/model/investment-queue.js';
import {Person} from '../dist/model/person.js';
import {activityTrace, bucketActivity} from '../dist/ui/activity.js';

test('free people receive marginal assignments; existing commitments are not reconsidered', () => {
  const queue = new InvestmentQueue();
  let evaluations = 0;
  const investment = (kind, limit, values) => ({
    assignedPeople: [],
    updateEconomicValue() {},
    canAssign() { return this.assignedPeople.length < limit; },
    assign({person}) { this.assignedPeople.push(person); return {kind}; },
    intervalCapacity: () => 1/32,
    assignmentEffort: () => 1/32,
    availability: () => 'optional',
    economicValue() { evaluations++; return values[0]; },
    marginalEconomicValue() { evaluations++; return values[this.assignedPeople.length] ?? 0; },
    execute() {},
  });
  const detection=investment('detection',4,[10,6,3,0]);
  const question=investment('question',1,[8]);
  const second=investment('question',1,[5]);
  for(const item of [detection,question,second]) queue.add(item);
  const people=Array.from({length:3},(_,id)=>new Person({id,trace: true}));
  assert.equal(queue.assignAvailable({people, day: 0, release: false, allowOrdinary: true}),3);
  assert.deepEqual(detection.assignedPeople,[0,2]);
  assert.deepEqual(question.assignedPeople,[1]);
  const before=evaluations;
  assert.equal(queue.assignAvailable({people, day: 1/32, release: false, allowOrdinary: true}),0);
  assert.equal(evaluations,before);
  assert.equal(people[1].investment,question);
  assert.equal(people[1].snapshot().active.kind,'question');
  assert.equal(people[0].snapshot().active.kind,'detection');
  question.assignedPeople.length=0;
  queue.remove(question);
  people[1].update(1/32);
  assert.equal(queue.assignAvailable({people, day: 1/32, release: false, allowOrdinary: true}),1);
  assert.equal(people[1].investment,second);
  assert.deepEqual(detection.assignedPeople,[0,2]);
});

test('optional work competes with paid idle capacity over the assignment', () => {
  const queue = new InvestmentQueue();
  const item = (availability, value, effort, marginal = -Infinity) => ({
    assignedPeople: [],
    availability: () => availability, economicValue: () => value,
    assignmentEffort() { return this.assignedPeople.length ? 1/32 : effort; },
    marginalEconomicValue: () => marginal,
    canAssign(person) { return this.assignedPeople.length < 2 && !this.assignedPeople.includes(person); },
    assign({person}) { this.assignedPeople.push(person); return {kind: 'detection'}; },
  });
  const build = item('fallback', 0, 1);
  const useful = item('optional', -.6, 1, -.02);
  const costly = item('optional', -.1, .05);
  const tie = item('optional', -1, 1);
  for (const investment of [useful, costly, tie, build]) queue.add(investment);
  const people = Array.from({length: 4}, (_, id) => new Person({id, trace: false}));
  assert.equal(queue.assignAvailable({people, day: 0, release: false, allowOrdinary: true}), 1);
  assert.equal(people[0].investment, build);
  assert.deepEqual(useful.assignedPeople, []);
  // Waiting rather than the proposal's own cost justifies negative net value.
  people[1].recordIdle(.7);
  people[2].recordIdle(.7);
  assert.equal(queue.assignAvailable({people, day: .7, release: false, allowOrdinary: true}), 2);
  assert.equal(people[0].investment, build);
  assert.deepEqual(useful.assignedPeople, [1, 2]);
  assert.equal(people[3].investment, undefined);
  assert.deepEqual(costly.assignedPeople, []);
  assert.deepEqual(tie.assignedPeople, []);
});

test('individual waiting preference increases only while unassigned and resets on assignment', () => {
  const queue = new InvestmentQueue();
  const investment = {
    assignedPeople: [],
    availability: () => 'optional',
    economicValue: () => -2.5,
    assignmentEffort: () => 1,
    canAssign() { return this.assignedPeople.length === 0; },
    assign({person}) { this.assignedPeople.push(person); return {kind: 'detection'}; },
  };
  queue.add(investment);
  const fresh = new Person({id: 0, trace: false});
  const waiting = new Person({id: 1, trace: false});
  waiting.recordIdle(3);
  const restored = new Person({id: 1, trace: false, snapshot: waiting.snapshot()});
  assert.equal(queue.assignAvailable({people: [fresh, restored], day: 3, release: false, allowOrdinary: true}), 1);
  assert.deepEqual(investment.assignedPeople, [1]);
  assert.equal(restored.snapshot().waiting, 0);
  assert.equal(restored.snapshot().effort.idle, 3);
  restored.recordIdle(0.25);
  assert.equal(restored.snapshot().waiting, 0);
  assert.equal(restored.snapshot().effort.idle, 3.25);
});

test('quarter-hour execution retains people, concurrent detection, independent review and partial work', () => {
  const p = config({R:5,T0:60,reviewRequired:true,tDB:2,fDB:1,kDB:legacyFeedbackEffectiveness(5),confidence_decay:.01});
  let concurrent = 0, question = false, review = false, detection = false;
  let resume, maxActive=0;
  const result = simulate(p,42,{
    trace:true, budget:1000, checkpoints:Array.from({length:600},(_,i)=>i/2),
    onCheckpoint:(_,snapshot)=>{
      const needs=snapshot.implementation?.implementations??[];
      concurrent=Math.max(concurrent,needs.filter(n=>n.built>0).length);
      question ||= snapshot.knownNeeds.some(n=>(n.spent??0)>0);
      review ||= (snapshot.pendingReviews??[]).some(n=>(n.spent??0)>0);
      detection ||= Object.values(snapshot.detectionProgress??{}).some(Boolean);
      const assignees=[...needs.flatMap(need=>need.assignee===undefined?[]:[need.assignee]),
        ...snapshot.knownNeeds.flatMap(q=>q.assignee===undefined?[]:[q.assignee]),
        ...(snapshot.pendingReviews??[]).flatMap(r=>r.assignee===undefined?[]:[r.assignee])];
      for(const progress of Object.values(snapshot.detectionProgress??{}))if(progress){
        assignees.push(...(progress.assignees??[]));
        maxActive=Math.max(maxActive,progress.assignees?.length??0);
      }
      assert.equal(new Set(assignees).size,assignees.length);
      const pending=needs.reduce((n,k)=>n+k.unsubmittedReview.workUnits,0);
      assert.ok(Math.abs(pending-(snapshot.unsubmittedWork??0))<1e-8);
      if (concurrent>1 && question && review && detection) resume ??= snapshot;
    }
  });
  assert.ok(concurrent>1 && question && review && detection && resume);
  assert.ok(maxActive>1);
  assert.equal(result.days*32,Math.round(result.days*32));
  assert.ok(result.events.filter(e=>e.action==='code_review').every(e=>e.author>=0&&e.reviewer>=0&&e.author!==e.reviewer));
  assert.ok(result.expenditure.idle>0);
  assert.ok(Math.abs(result.expenditure.total-p.R*result.days)<1e-8);
  const personEffort=result.people.reduce((sum,p)=>sum+Object.values(p.effort).reduce((a,b)=>a+b,0),0);
  assert.ok(Math.abs(personEffort-result.expenditure.total)<1e-8);
  for(const person of result.people){
    for(const [i,item] of person.history.entries()){
      assert.ok(item.effort<=item.end-item.start+1e-8);
      if(i>0)assert.ok(item.start>=person.history[i-1].end);
    }
  }
  const days=result.events.filter(e=>e.action==='day_end');
  assert.equal(days.length,Math.ceil(result.days));
  let previous=0;
  for(const [i,day] of days.entries()){
    assert.equal(day.day,Math.min(i+1,result.days));
    const effort=day.expenditure-previous;
    assert.ok(Math.abs(effort-p.R*day.duration)<1e-8 && effort-day.idle<=day.allocated+1e-8);
    assert.ok(Math.abs(effort-['building','resolution','review','existingWhat','futureWhat','existingHow','futureHow','idle'].reduce((sum,k)=>sum+day[k],0))<1e-8);
    previous=day.expenditure;
  }
  assert.ok(Math.abs(result.reviews.pendingWork)<1e-8);
  const assigned=s=>[
    ...s.implementation.implementations.flatMap(n=>n.assignee===undefined?[]:[n.assignee]),
    ...s.knownNeeds.flatMap(q=>q.assignee===undefined?[]:[q.assignee]),
    ...(s.pendingReviews??[]).flatMap(r=>r.assignee===undefined?[]:[r.assignee]),
    ...Object.values(s.detectionProgress??{}).flatMap(v=>v?.assignees??[]),
  ].sort((a,b)=>a-b);
  const serialized=JSON.parse(JSON.stringify(resume));
  assert.ok(serialized.implementation.implementations.length>0);
  const options={budget:1000,checkpoints:[resume.expenditure],
    onCheckpoint:(_,s)=>assert.deepEqual(assigned(s),assigned(resume))};
  const resumed=simulate(p,42,{...options,snapshot:serialized});
  assert.deepEqual(resumed,simulate(p,42,{...options,snapshot:resume}));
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

test('teams consist of whole people',()=>{
  assert.throws(()=>simulate(config({R:2.5}),1),/positive integer/);
});

test('the final partial day reports the capacity actually available',()=>{
  const trace=activityTrace(2);
  trace.observe({action:'initial',daily:1,day:0});
  trace.observe({action:'day_end',day:.25,building:.25,resolution:.125});
  const [bucket]=bucketActivity([trace.finish(true)],.25,1);
  assert.deepEqual(bucket.map(Math.round),[50,25,0,0,0,0,0,25,0]);
});

test('scope reduction cancels excess needs and reviews the partial work of its author',()=>{
  const p=config({T0:12,R:2,reviewRequired:true,tDB:0,fDB:.125,kDB:legacyFeedbackEffectiveness(1),betaB:1,
    CI0:1,CF0:1,kD:.9,fD:.125,confidence_decay:0,build_variability:0,thetaR:.01,fR:0});
  let snapshot;
  simulate(p,42,{budget:1000,checkpoints:Array.from({length:300},(_,i)=>(i+1)/16),
    onCheckpoint:(_,s)=>{
      const needs=s.implementation.implementations;
      if(!snapshot&&needs.length>=2&&needs.filter(n=>n.built>0&&n.unsubmittedReview.workUnits>0).length===1&&
          s.people.filter(person=>person.active).length===1) snapshot=s;
    }});
  assert.ok(snapshot);
  const needs=snapshot.implementation.implementations;
  const partial=needs.find(n=>n.built>0);
  const target=snapshot.acceptedWork+snapshot.unsubmittedWork+
    (snapshot.pendingReviews??[]).reduce((sum,r)=>sum+r.workUnits,0);
  const result=simulate({...p,T0:target},42,{trace:true,budget:1000,
    snapshot:{...snapshot,knownNeeds:[{channel:1,scopeCorrection:target-snapshot.understoodScope,
      resolutionWork:.01,severity:0}]}});
  assert.equal(result.implementation.understoodScope,target);
  assert.equal(result.implementation.storiesCancelled,snapshot.implementation.cancelled+needs.length);
  assert.equal(result.implementation.storiesCompleted,snapshot.implementation.completed);
  const reviews=result.events.filter(e=>e.action==='code_review');
  assert.equal(reviews.length,1);
  assert.equal(reviews[0].author,partial.authorId);
  assert.notEqual(reviews[0].reviewer,partial.authorId);
  // Existing commitments finish this turn before the question's consequence.
  assert.ok(Math.abs(reviews[0].accepted-(snapshot.unsubmittedWork+1/32))<1e-8);
  assert.equal(result.reviews.pendingWork,0);
  assert.equal(result.alignmentNeeds.open,0);
  assert.ok(Math.abs(result.people.reduce((sum,p)=>sum+Object.values(p.effort).reduce((a,b)=>a+b,0),0)-
    result.expenditure.total)<1e-8);
});

test('paid capacity balances on completion, budget censoring and resumed review',()=>{
 const p=config({T0:12,I0:2,R:2,initial_understood_scope:12,CI0:1,CF0:1,
  confidence_decay:0,density:0,reviewRequired:true,betaB:1,kDB:0,
  fD:.125,fDB:.25,tDB:.125,build_variability:0});
 const intervalCost=p.R/32;
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
 const paid=person=>Object.values(person.effort).reduce((sum,value)=>sum+value,0);
 const check=(result,snapshot)=>{
  const priorEffort=snapshot?.expenditure??0, priorDay=snapshot?.elapsedDays??0;
  const {total,building,resolution,existingDetection,futureDetection,idle}=result.expenditure;
  const segment=total-priorEffort;
  near(segment,(result.days-priorDay)*p.R);
  near(segment,building+resolution+existingDetection+futureDetection+(result.reviews?.effort??0)+idle);
  for(const person of result.people){
   const prior=snapshot?.people?.find(x=>x.id===person.id);
   near(paid(person)-(prior?paid(prior):0),result.days-priorDay);
  }
  assert.ok(Math.abs(result.days*32-Math.round(result.days*32))<1e-8);
 };
 let midway;
 const normal=simulate(p,42,{trace:true,budget:100,
  checkpoints:Array.from({length:1600},(_,i)=>(i+1)*intervalCost),
  onCheckpoint:(_,s)=>{
   if(!midway&&s.pendingReviews?.some(r=>r.assignee!==undefined&&(r.spent??0)>0)&&s.remainingImplementation>2)midway=s;
  }});
 assert.ok(midway);
 check(normal);
 assert.ok(normal.people.some(person=>person.history.some((entry,i)=>i>0&&
  entry.kind!==person.history[i-1].kind&&[entry.kind,person.history[i-1].kind].includes('codeReview'))));
 near(normal.events[0].acceptedWork,p.I0);
 assert.ok(normal.events.filter(e=>e.action==='code_review').every(e=>e.author!==e.reviewer));
 const resume=JSON.parse(JSON.stringify(midway));
 const resumed=simulate(p,42,{snapshot:resume,trace:true,budget:100});
 check(resumed,resume);
 near(resumed.events[0].acceptedWork,resume.acceptedWork);
 for(const snapshot of [undefined,resume]){
  const budget=(snapshot?.expenditure??0)+3.5*intervalCost;
  let partial;
  assert.throws(()=>simulate(p,42,{snapshot,trace:true,budget,onPartial:(result,reason)=>{
   assert.equal(reason,'resource limit');partial=result;
  }}),/resource limit/);
  assert.ok(partial);
  check(partial,snapshot);
  near(partial.expenditure.total,(snapshot?.expenditure??0)+3*intervalCost);
  assert.ok(partial.expenditure.total<budget);
 }
});
