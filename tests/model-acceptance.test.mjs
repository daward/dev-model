import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulateProject} from '../dist/model.js';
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
  const result=simulateProject(p,1,{budget:p.T0*5,trace:true});
  assert.ok(result.confidence.existing>=p.CG-1e-10);
  assert.ok(result.confidence.future>=p.CG-1e-10);
  assert.equal(result.alignmentNeeds.openQuestions,0);
  assert.ok(result.release.panicEffort>0);
});

test('release detection remains available for economic and scheduled processes',()=>{
  const job=defaultJob();
  for(const scenario of job.scenarios){
    const p=scenarioConfig(job,scenario);
    const result=simulateProject(p,65,{budget:p.T0*5});
    assert.ok(result.confidence.existing>=p.CG-1e-10,scenario.name);
    assert.ok(result.confidence.future>=p.CG-1e-10,scenario.name);
  }
});
