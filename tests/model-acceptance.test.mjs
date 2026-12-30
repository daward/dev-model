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
const channel=(rate,duration=1)=>{
  const configuration=resolveConfiguration(config()).detection.channels[Channel.ExistingWhat];
  const detection=new DetectionChannel({
    id: Channel.ExistingWhat,
    initial: {scope:1},
    configuration: {...configuration, effectiveness:legacyDetectionEffectiveness(rate),questionComplexity:0,duration},
  });
  detection.attachExecution({state:{resolutionContext:()=>({exposedWork:1,understoodScope:2})}});
  return detection;
};

test('release effort does not force equal confidence targets on an expensive and cheap channel',()=>{
  const expensive=channel(.001),cheap=channel(.5);
  const estimate=combinedDetectionEffort({first:expensive,second:cheap,firstDeficit:.07,secondDeficit:.07,target:goal});
  const cheaperChannelOnly=Math.log(.07/(goal-.07))/.5;
  assert.ok(Math.abs(estimate-cheaperChannelOnly)<1e-10);
});

test('there is no outstanding detection effort for a pair already meeting its combined target',()=>{
  assert.equal(combinedDetectionEffort({first:channel(1),second:channel(1),firstDeficit:.09,secondDeficit:.01,target:goal}),0);
});

test('release effort estimate can use both channels without inventing equal individual targets',()=>{
  const a=channel(1,.25),b=channel(.5,.25);
  const estimated=combinedDetectionEffort({first:a,second:b,firstDeficit:.4,secondDeficit:.3,target:goal});
  const remaining=goal/3;
  const expected=.25*(Math.log(.4/remaining)+Math.log(.3/(goal-remaining))/.5);
  assert.ok(Math.abs(estimated-expected)<1e-10);
});

test('detection effectiveness peaks at four participants without shortening the session',()=>{
  const configuration=resolveConfiguration(config()).detection.channels[Channel.ExistingWhat];
  const restored=[];
  for(const count of [1,2,3,4,5,8]){
    const channel=new DetectionChannel({
      id:Channel.ExistingWhat, initial:{scope:200,confidenceDeficit:1},
      configuration:{...configuration,duration:.125,effectiveness:.25,questionComplexity:.5},
    });
    channel.attachExecution({
      state:{fixedScope:false,resolutionContext:()=>({exposedWork:200,understoodScope:200}),unidentifiedWork:0},
      questionFactory:{discoverQuestion:()=>({})},
      readyForRelease:()=>true,listeners:[],
    });
    let spent=0;
    const context={spend:effort=>spent+=effort,defer:action=>action(),add:()=>{},log:()=>{}};
    for(let person=0;person<count;person++)channel.assign({person});
    for(let interval=0;interval<4;interval++){
      assert.equal(channel.assignedPeople.length,count);
      channel.execute({context});
    }
    assert.equal(channel.assignedPeople.length,0);
    assert.ok(Math.abs(spent-count*.125)<1e-10);
    const effectivePeople=count/(1+(count-1)**2/15);
    assert.ok(Math.abs(channel.confidenceDeficit-.75**effectivePeople)<1e-10);
    restored.push(1-channel.confidenceDeficit);
  }
  assert.ok(restored[0]<restored[1]&&restored[1]<restored[2]&&restored[2]<restored[3]);
  assert.ok(restored[3]>restored[4]&&restored[4]>restored[5]);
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
