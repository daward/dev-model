import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate} from '../dist/model.js';
import {DetectionChannel, legacyDetectionEffectiveness} from '../dist/model/detection/index.js';
import {combinedDetectionEffort} from '../dist/model/release/index.js';
import {resolveConfiguration} from '../dist/model/config.js';
import {Channel} from '../dist/model.js';
import {defaultJob} from '../dist/ui/presets.js';
import {scenarioConfig} from '../dist/ui/configuration.js';

const goal=-Math.log(.9);
const channel=(rate,setupCost=0)=>{
  const configuration=resolveConfiguration(config()).detection.channels[Channel.ExistingWhat];
  const detection=new DetectionChannel({
    id: Channel.ExistingWhat,
    initial: {scope:1},
    configuration: {...configuration, effectiveness:legacyDetectionEffectiveness(rate),questionComplexity:0,setupCost},
  });
  detection.attachExecution({state:{resolutionContext:()=>({exposedWork:1,understoodScope:2})}});
  return detection;
};

test('release effort does not force equal confidence targets on an expensive and cheap channel',()=>{
  const expensive=channel(.001),cheap=channel(.5);
  const estimate=combinedDetectionEffort({first:expensive,second:cheap,firstHiddenNeeds:.07,secondHiddenNeeds:.07,target:goal});
  const cheaperChannelOnly=Math.log(.07/(goal-.07))/.5;
  assert.ok(Math.abs(estimate-cheaperChannelOnly)<1e-10);
});

test('there is no outstanding detection effort for a pair already meeting its combined target',()=>{
  assert.equal(combinedDetectionEffort({first:channel(1),second:channel(1),firstHiddenNeeds:.09,secondHiddenNeeds:.01,target:goal}),0);
});

test('release effort estimate can use both channels without inventing equal individual targets',()=>{
  const a=channel(1,.25),b=channel(.5,.25);
  const estimated=combinedDetectionEffort({first:a,second:b,firstHiddenNeeds:.4,secondHiddenNeeds:.3,target:goal});
  const remaining=goal/3;
  const expected=.5+Math.log(.4/remaining)+Math.log(.3/(goal-remaining))/.5;
  assert.ok(Math.abs(estimated-expected)<1e-10);
});

test('the ordinary investment queue completes required detection even after implementation is finished',()=>{
  const p=config({T0:50,R:5});
  const result=simulate(p,1,{budget:p.T0*5,trace:true});
  assert.ok(result.confidence.existing>=p.CG-1e-10);
  assert.ok(result.confidence.future>=p.CG-1e-10);
  assert.equal(result.alignmentNeeds.openQuestions,0);
  assert.ok(result.release.panicEffort>0);
});

test('release detection remains available for economic and scheduled processes',()=>{
  const job=defaultJob();
  for(const scenario of job.scenarios){
    const p=scenarioConfig(job,scenario);
    const result=simulate(p,65,{budget:p.T0*5});
    assert.ok(result.confidence.existing>=p.CG-1e-10,scenario.name);
    assert.ok(result.confidence.future>=p.CG-1e-10,scenario.name);
  }
});

test('release does not wait for an assigned detection session, but still resolves required questions',()=>{
  const p=config({T0:10,R:1,reviewRequired:false,confidence_decay:0,CG:.9,fR:1/32});
  const snapshot={
    acceptedWork:10,understoodScope:10,hiddenNeeds:[0,0,0,0,0],
    expenditure:10,elapsedDays:10,knownNeeds:[],totalBuiltUnits:10,nextBuildUnit:11,
    detectionProgress:{[Channel.ExistingWhat]:{setupRemaining:0,effortRemaining:1/32,assignees:[0]}},
  };
  const released=simulate(p,42,{snapshot,trace:true,budget:20});
  assert.equal(released.days,10);
  assert.equal(released.expenditure.total,10);
  assert.equal(released.people[0].active,undefined);
  const unresolved={...snapshot,knownNeeds:[{channel:Channel.ExistingWhat,
    resolutionWork:0,severity:0,scopeCorrection:0}]};
  const resolved=simulate(p,42,{snapshot:unresolved,trace:true,budget:20});
  assert.ok(resolved.days>10);
  assert.equal(resolved.alignmentNeeds.openQuestions,0);
  assert.ok(resolved.events.some(e=>e.action==='resolve'));
});
