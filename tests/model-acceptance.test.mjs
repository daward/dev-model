import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulateProject} from '../dist/model.js';
import {DetectionProjection} from '../dist/model/detection/projection.js';
import {defaultJob} from '../dist/ui/presets.js';
import {scenarioConfig} from '../dist/ui/configuration.js';

const goal=-Math.log(.9);
const projection=(rate,setupCost=0,dailyDecay=0)=>new DetectionProjection({
  size:1,rate,setupCost,dailyDecay,capacity:10,
});

test('release effort does not force equal confidence targets on an expensive and cheap channel',()=>{
  const expensive=projection(.001),cheap=projection(.5);
  const estimate=expensive.combinedEffortToReach({hiddenNeeds: .07,other: cheap,otherHiddenNeeds: .07,target: goal});
  const cheaperChannelOnly=Math.log(.07/(goal-.07))/.5;
  assert.ok(Math.abs(estimate-cheaperChannelOnly)<1e-10);
});

test('there is no outstanding detection effort for a pair already meeting its combined target',()=>{
  assert.equal(projection(1).combinedEffortToReach({hiddenNeeds: .09,other: projection(1),otherHiddenNeeds: .01,target: goal}),0);
});

test('release effort estimate can use both channels without inventing equal individual targets',()=>{
  const a=projection(1,.25),b=projection(.5,.25);
  const estimated=a.combinedEffortToReach({hiddenNeeds: .4,other: b,otherHiddenNeeds: .3,target: goal});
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
