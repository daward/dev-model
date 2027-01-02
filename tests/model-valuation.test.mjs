import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate} from '../dist/model.js';
import {Channel} from '../dist/model/common/types.js';
import {resolveConfiguration} from '../dist/model/config.js';
import {DetectionChannel, createDetectionChannels} from '../dist/model/detection/index.js';
import {createQuestionFactory} from '../dist/model/alignment-needs/index.js';
import {ReleasePolicy} from '../dist/model/release/index.js';
import {InvestmentQueue} from '../dist/model/investment-queue.js';
import {Person} from '../dist/model/person.js';

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, `${a} != ${b}`);

test('partial detection restores only the remaining fraction of the session', () => {
  const p = resolveConfiguration(config({confidence_decay:0,fD:4,kD:.4}));
  const channel = new DetectionChannel({id:Channel.ExistingWhat,configuration:p.detection.channels[Channel.ExistingWhat],
    initial:{scope:200,confidenceDeficit:1}});
  const expected = (duration,people) => channel.forecastDetection({
    confidenceDeficit:1,duration,people,scope:200,includeDecay:false,
  }).expectedDiscoveries;
  assert.ok(expected(.1,1)<expected(4,1));
  near(expected(0,1),0);
  const marginal = duration => expected(duration,2)-expected(duration,1);
  assert.ok(marginal(.01)<marginal(1));
  near(marginal(0),0);
  channel.attachExecution({state:{resolutionContext:()=>({exposedWork:200,understoodScope:200}),
    remainingWork:0},readyForRelease:()=>true,
    releasePolicy:{releaseSavings:({duration,people})=>expected(duration,people)*10}});
  channel.restoreProgress({remainingDuration:4,assignees:[0]});
  const fullValue=channel.marginalEconomicValue();
  channel.restoreProgress({remainingDuration:.001,assignees:[0]});
  assert.ok(Math.abs(channel.marginalEconomicValue())<Math.abs(fullValue));
  channel.restoreProgress({remainingDuration:1e-10,assignees:[0]});
  near(channel.marginalEconomicValue(),0);
});

test('question value and release eligibility do not depend on hidden severity or correction', () => {
  for(const release_rule of ['strict','permissive']) {
    const p=resolveConfiguration(config({R:10,release_rule,thetaR:1}));
    const channels=createDetectionChannels({configuration:p.detection});
    const state={openQuestionCount:1,openImplementationCount:1,pendingReviewCount:0,
      resolutionContext:()=>({exposedWork:40,understoodScope:100,remainingImplementation:60})};
    const policy=new ReleasePolicy({configuration:p.release});
    const factory=createQuestionFactory({configuration:p.resolution,planImplementation:()=>()=>[],
      context:{readContext:state.resolutionContext,fixedScope:true,channels,releasePolicy:policy,
        execution:{tracksActualScope:true,state,listeners:[]}}});
    const make=(severity,scopeCorrection)=>factory.restoreQuestions({snapshots:[{
      channel:Channel.FutureWhat,resolutionWork:10,severity,scopeCorrection} ]})[0];
    const a=make(0,0),b=make(1,20);
    near(a.economicValue(),b.economicValue());
    near(a.cost(),b.cost());
    assert.equal(a.releaseValue(),b.releaseValue());
    assert.equal(a.availability(),b.availability());
    assert.notEqual(a.resolve(state.resolutionContext()).implementationInvalidated,b.resolve(state.resolutionContext()).implementationInvalidated);
    const value=a.economicValue();
    state.pendingReviewCount=9;
    // At sufficient alternative work urgency also changes: hold urgency
    // fixed for the overlap comparison below instead.
    const fixed=s=>factory.restoreQuestions({snapshots:[{channel:Channel.FutureWhat,resolutionWork:10,severity:s,scopeCorrection:0,urgency:0} ]})[0];
    const c=fixed(0),noOverlap=c.economicValue();
    state.pendingReviewCount=0;
    const overlap=c.economicValue()-noOverlap;
    assert.ok(overlap>=0 && overlap<=c.cost()+1e-8);
    assert.ok(Number.isFinite(value));
  }
});

function candidate(availability,value,effort) {
  return {assignedPeople:[],availability:()=>availability,economicValue:()=>value,
    assignmentEffort:()=>effort,canAssign(){return !this.assignedPeople.length;},
    assign({person}){this.assignedPeople.push(person);return {kind:'detection'};}};
}
function select(items,waiting=0,release=false) {
  const queue=new InvestmentQueue();
  for(const item of items)queue.add(item);
  const person=new Person({id:0,trace:false});
  person.recordIdle(waiting);
  queue.assignAvailable({people:[person],day:waiting,release,allowOrdinary:true});
  return person.investment;
}
test('waiting changes acceptance of the same loss-making optional assignment', () => {
  const item=candidate('optional',-.5,1);
  assert.equal(select([item]),undefined);
  assert.equal(select([item],.75),item);
});
test('required and release obligations outrank optional work and optional work ranks by return per effort', () => {
  const required=candidate('required',-5,1);
  assert.equal(select([candidate('optional',100,1),required]),required);
  const fast=candidate('optional',2,1);
  assert.equal(select([candidate('optional',10,100),fast]),fast);
  const releaseQuestion={...candidate('optional',-2,1),releaseValue:()=>-2};
  assert.equal(select([candidate('optional',100,1),candidate('required',100,1),releaseQuestion],0,true),releaseQuestion);
});
test('finite release and required obligations are serviced despite replenishing profitable optional work', () => {
  for (const release of [false, true]) {
    const queue = new InvestmentQueue();
    const person = new Person({id:0,trace:false});
    const obligations = Array.from({length:4}, () => release
      ? {...candidate('optional',-2,1),releaseValue:()=>-2}
      : candidate('required',-5,1));
    for (const obligation of obligations) queue.add(obligation);
    let optional = candidate('optional',100,1);
    queue.add(optional);
    for (let day=0;day<obligations.length;day++) {
      assert.equal(queue.assignAvailable({people:[person],day,release,allowOrdinary:true}),1);
      const assigned = person.investment;
      assert.ok(obligations.includes(assigned));
      assert.notEqual(assigned,optional);
      assigned.assignedPeople.length=0;
      queue.remove(assigned);
      person.update(day+1);
      queue.remove(optional);
      optional=candidate('optional',100+day,1);
      queue.add(optional);
    }
    assert.equal(queue.assignAvailable({people:[person],day:4,release,allowOrdinary:true}),1);
    assert.equal(person.investment,optional);
  }
});

test('positive marginal assignments outrank waiting and compete at the same return per effort as new optional work', () => {
  for(const freshValue of [undefined, .1, 1]) {
    const queue=new InvestmentQueue();
    const staffed=candidate('optional',10,2);
    staffed.canAssign=function(person) {return !this.assignedPeople.includes(person)&&this.assignedPeople.length<2;};
    staffed.marginalEconomicValue=()=>.5;
    const owner=new Person({id:0,trace:false});
    owner.assign({investment:staffed,day:0});
    const free=new Person({id:1,trace:false});
    free.recordIdle(2);
    const waiting=candidate('optional',-.1,.1);
    queue.add(waiting);
    queue.add(staffed);
    const fresh=candidate('optional',freshValue,1);
    if(freshValue!==undefined) queue.add(fresh);
    assert.equal(queue.assignAvailable({people:[owner,free],day:2,release:false,allowOrdinary:true}),1);
    assert.equal(free.investment,freshValue===1?fresh:staffed);
    assert.equal(owner.investment,staffed);
  }
});

test('scheduled priority does not add fictitious economic value or override required work', () => {
  const scheduled=candidate('scheduled',-4,2);
  const required=candidate('required',-10,2);
  assert.equal(select([scheduled,required]),required);
  assert.equal(select([candidate('optional',100,1),scheduled]),scheduled);
  near(scheduled.economicValue(),-4);
  const staffed=candidate('optional',100,1);
  staffed.assignedPeople.push(99);
  staffed.canAssign=()=>true;
  staffed.marginalEconomicValue=()=>100;
  const due=candidate('scheduled',-4,2);
  assert.equal(select([staffed,due]),due);
});
test('configuration rejects invalid domains and freezes every resolved domain', () => {
  for(const invalid of [{fD:0},{kD:0},{kD:1},{release_rule:'typo'},{thetaR:-1},{betaB:2},{fR:-1},
    {channels:[{cost:0}]},{channels:[{rate:1}]},{CI0:0},
    {channels:Array(1)},{channels:[{},,{}]},{channels:[null]},{channels:[[],{}]},
    {channels:[{unknown:1}]},{channels:[new Date()]},{channels:[{},{},{},{},{}]},
    {tG:undefined},{tG:0},{initial_understood_scope:10,I0:20},
    {world_model:'legacy',T0:10,I0:20},{R:1,reviewRequired:true},{reviewRequired:true,fDB:0}]) {
    assert.throws(()=>resolveConfiguration(config(invalid)));
  }
  const input=config({channels:[{cost:2,rate:.2}],examination_trigger:'time',examination_interval:10});
  const resolved=resolveConfiguration(input);
  input.channels[0].cost=99;
  const ch=resolved.detection.channels[Channel.ExistingWhat];
  assert.equal(ch.duration,2);
  assert.equal(resolved.detection.channels[Channel.FutureWhat].duration,input.fD);
  for(const domain of [resolved,...Object.values(resolved),resolved.detection.channels,ch,ch.schedule])
    assert.ok(Object.isFrozen(domain));
});

test('question density scales discoveries without changing confidence', () => {
  const observations = [0, 1, 2].map(density => {
    const p = resolveConfiguration(config({density, confidence_decay:0.025}));
    const channel = new DetectionChannel({
      id:Channel.ExistingHow, configuration:p.detection.channels[Channel.ExistingHow],
      initial:{scope:200}, seed:42,
    });
    const initial = channel.confidenceDeficit;
    const forecast = channel.forecastDetection({
      confidenceDeficit:initial, duration:4, people:1, scope:200,
    });
    const expectedLatent = channel.expectedUndiscoveredQuestions;
    let feedbackCount = 0;
    const state = {discoveryContext:()=>({exposedWork:200,understoodScope:200})};
    channel.attachExecution({state,questionFactory:{discoverQuestion:()=>({})}});
    const feedback = channel.discoverFeedback({probability:0.5,project:{add:()=>feedbackCount++}});
    assert.equal(feedbackCount,feedback);
    assert.equal(channel.confidenceDeficit,initial/2);
    channel.onExecuted({event:{kind:'question',unresearchedWork:{[Channel.ExistingHow]:4}}});
    near(channel.confidenceDeficit,initial/2+0.2);
    return {initial,forecast,expectedLatent,feedback};
  });
  const [empty,normal,dense] = observations;
  for (const result of observations) {
    near(result.initial,10);
    near(result.forecast.remainingConfidenceDeficit,normal.forecast.remainingConfidenceDeficit);
  }
  near(empty.forecast.expectedDiscoveries,0);
  near(dense.forecast.expectedDiscoveries,2*normal.forecast.expectedDiscoveries);
  near(empty.expectedLatent,0);
  near(normal.expectedLatent,10);
  near(dense.expectedLatent,20);
  assert.equal(empty.feedback,0);
  assert.ok(normal.feedback>0 && dense.feedback>normal.feedback);
});

test('release audit uses question density independently of release confidence', () => {
  const snapshot={acceptedWork:100,understoodScope:100,hiddenNeeds:[.3,.3,0,.3,.3],
    expenditure:0,knownNeeds:[],elapsedDays:0};
  const run=density=>simulate(config({T0:100,R:1,CG:.5,density,confidence_decay:0,
    reviewRequired:false}),42,{snapshot,budget:1});
  const empty=run(0),normal=run(1),dense=run(10);
  assert.deepEqual(empty.confidence,normal.confidence);
  assert.deepEqual(normal.confidence,dense.confidence);
  assert.equal(empty.audit.latentQuestions,0);
  assert.ok(normal.audit.latentQuestions>0 && dense.audit.latentQuestions>normal.audit.latentQuestions);
});

test('build transfers deficit without creation; only enabled decay adds deficit',()=>{
 for(const transfer of [false,true]) for(const dependent of [false,true])
 for(const decay of [0,.025]) for(const remaining of [80,2,0]){
  const p=resolveConfiguration(config({R:10,confidence_decay:decay,risk_transfer_on_build:transfer,action_dependent_decay:dependent}));
  const channels=createDetectionChannels({configuration:p.detection,initial:{scope:100,acceptedWork:20,actualScope:100,fixedScope:true,snapshot:{hiddenNeeds:[.2,.8,0,.3,.5]}}});
  const state={fixedScope:true,actualRemaining:remaining,resolutionContext:()=>({exposedWork:20,understoodScope:100})};
  const ordered=Object.values(channels);
  const sum=()=>ordered.reduce((s,c)=>s+c.confidenceDeficit,0);
  ordered.forEach(c=>{c.attachExecution({state});c.updateEconomicValue(0);});
  const before=sum();
  ordered.forEach(c=>c.onWorking({kind:'implementation',effort:.25,amount:2}));
  const fraction=transfer?(remaining?Math.min(1,2/remaining):1):0, a=decay/2*.25/10;
  const extra=dependent?Math.max(0,a+Math.exp(-.8)*Math.expm1(-a)):0;
  near(sum(),before+extra);
  near(channels[Channel.ExistingWhat].confidenceDeficit,.2+.8*fraction+extra);
  near(channels[Channel.FutureWhat].confidenceDeficit,.8*(1-fraction));
  near(channels[Channel.ExistingHow].confidenceDeficit,.3+.5*fraction);
  near(channels[Channel.FutureHow].confidenceDeficit,.5*(1-fraction));
  ordered.forEach(c=>c.updateEconomicValue(1/32));
  near(sum(),before+extra+4*decay/2/32);
 }
});
