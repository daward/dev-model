import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config} from '../dist/model.js';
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
test('required obligations outrank replenishing optional work and optional work ranks by return per effort', () => {
  const required=candidate('required',-5,1);
  assert.equal(select([candidate('optional',100,1),required]),required);
  const fast=candidate('optional',2,1);
  assert.equal(select([candidate('optional',10,100),fast]),fast);
  const releaseQuestion={...candidate('optional',-2,1),releaseValue:()=>-2};
  assert.equal(select([candidate('optional',100,1),candidate('required',100,1),releaseQuestion],0,true),releaseQuestion);
});
test('scheduled priority does not add fictitious economic value or override required work', () => {
  const scheduled=candidate('scheduled',-4,2);
  const required=candidate('required',-10,2);
  assert.equal(select([scheduled,required]),required);
  assert.equal(select([candidate('optional',100,1),scheduled]),scheduled);
  near(scheduled.economicValue(),-4);
});
test('configuration rejects invalid domains and freezes every resolved domain', () => {
  for(const invalid of [{fD:0},{kD:0},{kD:1},{release_rule:'typo'},{thetaR:-1},{betaB:2},{fR:-1},
    {channels:[{cost:0}]},{channels:[{rate:1}]},{CI0:0}]) {
    assert.throws(()=>resolveConfiguration(config(invalid)));
  }
  const input=config({channels:[{cost:2,rate:.2}],examination_trigger:'time',examination_interval:10});
  const resolved=resolveConfiguration(input);
  input.channels[0].cost=99;
  const ch=resolved.detection.channels[Channel.ExistingWhat];
  assert.equal(ch.duration,2);
  for(const domain of [resolved,...Object.values(resolved),resolved.detection.channels,ch,ch.schedule])
    assert.ok(Object.isFrozen(domain));
});
