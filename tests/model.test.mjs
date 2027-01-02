import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,legacyFeedbackEffectiveness} from '../dist/model.js';
import {resolveConfiguration} from '../dist/model/config.js';
import {legacyDetectionEffectiveness} from '../dist/model/detection/index.js';
import {migrateEnvironment} from '../dist/ui/configuration.js';
import {questionStatistics} from '../dist/model/alignment-needs/index.js';
import {near,simple,createNeedFactory} from './model-fixtures.mjs';

test('repeatable seeded trajectory and accounting',()=>{const p=config({...simple,T0:50});const a=simulate(p,42,{trace:true});assert.deepEqual(a,simulate(p,42,{trace:true}));near(a.expenditure.total,a.expenditure.building+a.expenditure.existingDetection+a.expenditure.futureDetection+a.expenditure.resolution+a.reviews?.effort+a.expenditure.idle);near(a.reviews?.pendingWork,0);near(a.confidence.existing,a.confidence.existingWhat*a.confidence.existingHow);near(a.confidence.future,a.confidence.futureWhat*a.confidence.futureHow);assert.ok(a.confidence.existing>=p.CG-1e-8&&a.confidence.future>=p.CG-1e-8);});

test('optional review and single-person validation',()=>{const p=config({...simple,reviewRequired:false,R:1});const r=simulate(p,1);near(r.expenditure.building,10);assert.ok(r.expenditure.futureDetection>0);assert.equal(r.reviews,undefined);near(r.expenditure.total,r.expenditure.building+r.expenditure.futureDetection+r.expenditure.idle);near(r.days,r.expenditure.total);assert.throws(()=>simulate(config({...simple,R:1}),1),/invalid review configuration/);});

test('event observer and budget failure',()=>{const p=config({...simple});const events=[];const a=simulate(p,42,{trace:true});const b=simulate(p,42,{onEvent:e=>events.push(e)});assert.deepEqual(events,a.events);const {events:ignored,implementation,people,...scalar}=a;const {resolvedStories:ignoredStories,...implementationSummary}=implementation;assert.deepEqual(b,{...scalar,implementation:implementationSummary,people:people.map(({history,...person})=>person)});const partial=[];assert.throws(()=>simulate(p,42,{budget:2,onEvent:e=>partial.push(e)}),/resource limit/);assert.ok(partial.length>0);assert.ok(partial.every(e=>e.expenditure<=2));});

test('wrong what and how decisions invalidate actual work according to their own complexity',()=>{
 const initial={acceptedWork:100,understoodScope:100,hiddenNeeds:[0,0,0,0,0],expenditure:0};
 const base=config({...simple,T0:100,I0:100,reviewRequired:false,release_rule:'strict',CG:.7,betaB:0});
 for(const j of [0,1,2,3,4]){
  const isWhat=j===0||j===1;
  const run=(requirements_complexity,code_complexity)=>simulate(config({...base,requirements_complexity,code_complexity}),42,{snapshot:{...initial,knownNeeds:[{channel:j,resolutionWork:1,scopeCorrection:0,severity:1}]},trace:true});
  const a=run(0,1),b=run(1,0);
  near(a.implementation.invalidatedWork,isWhat?1:100);near(b.implementation.invalidatedWork,isWhat?100:1);
  near(a.expenditure.building,a.implementation.invalidatedWork);near(b.expenditure.building,b.implementation.invalidatedWork);
  near(a.implementation.acceptedWork,100);near(b.implementation.acceptedWork,100);
  near(a.expenditure.total,a.expenditure.building+a.expenditure.resolution+a.expenditure.idle);near(b.expenditure.total,b.expenditure.building+b.expenditure.resolution+b.expenditure.idle);
 }
});

test('expected resolution work is half the complexity-adjusted relevant size',()=>{const resolutionWork=(p,j,size)=>(createNeedFactory(p,0).estimateQuestion({source: j,size}).cost()-p.fR)*p.kR;const p=config({requirements_complexity:0,code_complexity:1});for(const j of [0,1])near(resolutionWork(p,j,100),.5);for(const j of [2,3,4])near(resolutionWork(p,j,100),50);near(resolutionWork(p,3,0),0);near(resolutionWork(config({code_complexity:.5}),3,100),5);const env=migrateEnvironment({c_range:[1,2],c_range_B:[1,2],channels:[{resolution:[1,2]},{},{},{}]});assert.ok(!('c_range' in env)&&!('c_range_B' in env)&&!('channels' in env));});

test('discovered question research work is sampled once independently of severity',()=>{
 const p=config({requirements_complexity:.5,code_complexity:.5,fR:.25,kR:1});
 const factory=createNeedFactory(p,0);
 const make=(severityDraw,difficulty)=>factory.discoverQuestion({
  source:0,
  rng:{random:()=>severityDraw,uniform:(min,max)=>min+(max-min)*difficulty},
  context:{exposedWork:100,understoodScope:100},
 });
 const mild=make(.99,.25),severe=make(.1,.25),difficult=make(.99,.75);
 near(mild.cost(),2.75);
 near(severe.cost(),mild.cost());
 near(difficult.cost(),7.75);
 assert.equal(mild.snapshot().severity,0);
 assert.ok(severe.snapshot().severity>0);
 near(factory.restoreQuestions({snapshots:[difficult.snapshot()]})[0].cost(),difficult.cost());
 near(factory.estimateQuestion({source:0,size:100}).cost(),5.25);
});

test('optional release resolution omits both research and corrective work from postponed expenditure',()=>{
 const context={exposedWork:40,understoodScope:100};
 const question=release_rule=>createNeedFactory(config({
  ...simple,T0:100,requirements_complexity:.4,code_complexity:.4,
  kB:1,kR:1,fR:.25,thetaR:1,release_rule,
 }),0).restoreQuestions({snapshots:[{channel:3,resolutionWork:20,scopeCorrection:0,severity:.1}]})[0];
 const strict=question('strict').remainingExpenditure(context);
 const permissive=question('permissive').remainingExpenditure(context);
 near(strict.now,permissive.now);
 near(strict.later,60+20.25+9+2);
 near(permissive.later,60);
});

test('permissive release makes nonrequired questions unavailable when implementation is complete',()=>{
 let remainingImplementation=1;
 const make=({release_rule,severity,resolutionWork})=>createNeedFactory(config({
  ...simple,T0:100,requirements_complexity:.4,code_complexity:.4,kB:1,kR:1,fR:.25,thetaR:1,release_rule,
 }),0,{resolutionContext:()=>({exposedWork:100-remainingImplementation,understoodScope:100,remainingImplementation})})
  .restoreQuestions({snapshots:[{channel:3,resolutionWork,scopeCorrection:0,severity}]})[0];
 const optional=make({release_rule:'permissive',severity:0,resolutionWork:20});
 const necessary=make({release_rule:'permissive',severity:1,resolutionWork:5});
 const strict=make({release_rule:'strict',severity:0,resolutionWork:20});
 assert.equal(optional.availability(),'optional');
 remainingImplementation=0;
 assert.equal(optional.availability(),'unavailable');
 assert.equal(necessary.availability(),'optional');
 assert.equal(strict.availability(),'optional');
 remainingImplementation=1;
 assert.equal(optional.availability(),'optional');
});

test('one scope magnitude scales expected absolute scope changes in every channel',()=>{for(const j of [0,1,2,3,4]){const normal=questionStatistics({configuration: resolveConfiguration(config({scope_change_magnitude:1})).resolution,source: j}),large=questionStatistics({configuration: resolveConfiguration(config({scope_change_magnitude:2})).resolution,source: j}),zero=questionStatistics({configuration: resolveConfiguration(config({scope_change_magnitude:0})).resolution,source: j});near(large.expectedAbsoluteScopeCorrection,normal.expectedAbsoluteScopeCorrection*2);near(zero.expectedAbsoluteScopeCorrection,0);near(large.consequenceProbability,normal.consequenceProbability);}});

test('release panic measures all expenditure after first implementation completion',()=>{const p=config({...simple,T0:10,confidence_decay:0});const r=simulate(p,1,{trace:true});const first=r.events.find(e=>e.acceptedWork+(e.pendingWork??0)>=e.understoodScope-1e-9);assert.ok(first);near(r.release?.implementationEffort,first.day*p.R);near(r.release?.panicEffort,r.expenditure.total-r.release?.implementationEffort);near(r.release?.panicPercentage,100*(r.expenditure.total-r.release?.implementationEffort)/(p.T0/p.kB));assert.ok(r.release?.panicDays>=0);});

test('actual scope remains fixed across discovery and resolution',()=>{
 const p=config({...simple,T0:104,CI0:1,CF0:.08,scope_change_magnitude:1,density:1,confidence_decay:0,thetaI:1,thetaF:1,thetaR:.1,world_model:'actual_scope',release_rule:'strict',reviewRequired:false});
 const snapshot={acceptedWork:100,understoodScope:100,hiddenNeeds:[0,1.5,0,0,1.5],expenditure:0,knownNeeds:[],totalBuiltUnits:0,nextBuildUnit:1};
 const r=simulate(p,42,{snapshot,trace:true,budget:10000});
 assert.equal(r.implementation.actual?.initialScope,104);
 assert.ok(r.events.some(e=>e.action==='review'));
 assert.ok(r.events.every(e=>e.actualScope===104));
 near(r.implementation.actual?.scope,104);
 near(r.expenditure.total,r.expenditure.building+r.expenditure.existingDetection+r.expenditure.futureDetection+r.expenditure.resolution+r.expenditure.idle);
});

test('future detection commits a fixed duration and detects against actual scope',()=>{
 const snapshot={acceptedWork:50,understoodScope:100,hiddenNeeds:[0,1,0,0,0],
  expenditure:0,elapsedDays:0,knownNeeds:[],totalBuiltUnits:50,nextBuildUnit:51};
 const observe=T0=>{
  const p=config({...simple,R:1,T0,reviewRequired:false,world_model:'actual_scope',
   thetaI:1000,thetaF:.1,fDF:.5});
  const observations=[];
  // Observe eight working intervals before the fixed half-day session completes.
  assert.throws(()=>simulate(p,42,{snapshot,budget:.25,checkpoints:[.125,.25],
   onCheckpoint:(checkpoint,state)=>{
    const progress=state.detectionProgress[1];
    assert.ok(progress);
    observations.push({checkpoint,progress,deficit:state.hiddenNeeds[1]});
   }}),/resource limit/);
  assert.equal(observations.length,2);
  return observations;
 };
 const [knownSetup,knownWorked]=observe(100);
 const [largerSetup,largerWorked]=observe(120);
 near(knownSetup.progress.remainingDuration,largerSetup.progress.remainingDuration);
 near(knownSetup.checkpoint.actualRemainingWork,50);
 near(largerSetup.checkpoint.actualRemainingWork,70);
 near(knownWorked.progress.spent-knownSetup.progress.spent,.125);
 near(largerWorked.progress.spent-largerSetup.progress.spent,.125);
 // Both commitments spend the same effort; detection covers less of a larger actual scope.
 near(knownSetup.progress.remainingDuration-knownWorked.progress.remainingDuration,.125);
 near(largerSetup.progress.remainingDuration-largerWorked.progress.remainingDuration,.125);
 assert.ok(largerWorked.deficit>knownWorked.deficit);
});

test('release sizing uses physical scope consistently and avoids cycling just below the threshold',()=>{
 const p=config({T0:400,R:10,reviewRequired:true,tDB:0,fDB:.25,kDB:legacyFeedbackEffectiveness(5),thetaI:1,thetaF:.1,thetaR:.25,channels:Array.from({length:4},()=>({cost:.25,rate:legacyDetectionEffectiveness(50)})),examination_trigger:'progress',examination_interval:25,world_model:'actual_scope'});
 const r=simulate(p,94007,{budget:20000});
 assert.ok(r.confidence.existing>=p.CG-1e-8&&r.confidence.future>=p.CG-1e-8);
 assert.ok(r.expenditure.total<5000,'acceptance solver should not cycle through confidence thresholds');
});

test('fixed scope: perfect understanding builds exactly the target, without waste',()=>{
 const p=config({T0:200,I0:0,CI0:1,CF0:1,confidence_decay:0,build_variability:0,kB:1});
 const r=simulate(p,42,{trace:true});near(r.expenditure.building,200);near(r.implementation.builtUnits,200);near(r.implementation.actual?.scope,200);near(r.implementation.actual?.usefulWork,200);near(r.implementation.actual?.remainingWork,0);near(r.implementation.actual?.wasteUnits,0);
 assert.ok(r.events.every(e=>e.actualScope===200));
});

test('fixed scope: discoveries only correct the understood estimate; initial existing confidence is complete',()=>{
 const p=config({T0:200,kB:1,confidence_decay:.025,reviewRequired:true,thetaI:.25,thetaF:.25});
 for(const seed of [1,2,42,65]){const r=simulate(p,seed,{trace:true,budget:10000,checkpoints:[10,50],branches:2});
 assert.ok(r.implementation.initialUnderstoodScope<200);assert.ok(r.implementation.understoodScope>=r.implementation.initialUnderstoodScope-1e-8&&r.implementation.understoodScope<=200+1e-8);
 const pre=r.events.slice(0,r.events.findIndex(e=>e.action==='build'));assert.ok(pre.every(e=>e.existingConfidence===1));
 assert.ok(pre.every(e=>e.action!=='review'||![0,3].includes(e.channel)),'no detection of nonexistent implementation');
 assert.ok(r.events.every(e=>e.actualScope===200));assert.ok(r.checkpoints.every(e=>e.actualScope===200));
 near(r.implementation.actual?.usefulWork+r.implementation.actual?.remainingWork,200);near(r.implementation.builtUnits,r.implementation.actual?.usefulWork+r.implementation.actual?.wasteUnits);
 near(r.expenditure.includingRemainingBuild,r.expenditure.total+r.implementation.actual?.remainingWork/p.kB);
 }
});

test('fixed scope: understating and overstating work are both visible in delivery accounting',()=>{
 const p=config({T0:200,thetaI:100,thetaF:100,confidence_decay:0,build_variability:0,CI0:null,CF0:.1});
 const under=simulate({...p,initial_understood_scope:150},42,{budget:10000});
 assert.equal(under.implementation.actual?.scope,200);assert.ok(under.implementation.actual?.remainingWork>0);assert.ok(under.implementation.understoodScope<200);
 const over=simulate({...p,initial_understood_scope:250},42,{budget:10000});
 assert.equal(over.implementation.actual?.scope,200);assert.ok(over.implementation.actual?.unnecessaryWork>0);assert.ok(over.implementation.builtUnits>200);
 for(const r of [under,over]){near(r.implementation.actual?.usefulWork+r.implementation.actual?.remainingWork,200);near(r.implementation.builtUnits,r.implementation.actual?.usefulWork+r.implementation.actual?.wasteUnits);}
});

test('fixed scope: near-perfect detection does not correct scope without resolving a question',()=>{
 const p=config({T0:20,R:2,reviewRequired:false,confidence_decay:0,CI0:null,CF0:.5,
  CG:.99999999999,kD:.95,fD:.125,thetaI:1,thetaF:1,thetaR:1,betaB:0});
 const r=simulate(p,1,{trace:true,budget:2000});
 const understood=20-Math.log(2);
 near(r.implementation.initialUnderstoodScope,understood);
 assert.ok(r.events.some(e=>e.action==='review'));
 assert.ok(r.confidence.existing>1-1e-9&&r.confidence.future>1-1e-9);
 assert.equal(r.alignmentNeeds.existingQuestions+r.alignmentNeeds.futureQuestions,0);
 assert.ok(r.events.every(e=>Math.abs(e.understoodScope-understood)<1e-8));
 near(r.implementation.understoodScope,understood);
 near(r.implementation.actual.scope,20);
 near(r.implementation.actual.remainingWork,20-understood);
 near(r.audit.combined.repair,20-understood);
});

test('fixed scope: resolved corrections leave the reservation ledger and excess accepted work remains waste',()=>{
 const p=config({T0:10,I0:15,initial_understood_scope:15,R:1,reviewRequired:false,
  release_rule:'strict',confidence_decay:0,density:0,CG:.5,fR:.0625,kR:1,thetaR:1});
 const snapshot={acceptedWork:15,understoodScope:15,hiddenNeeds:[0,0,0,0,0],
  expenditure:0,elapsedDays:0,knownNeeds:[
   {channel:0,scopeCorrection:-3,severity:0,resolutionWork:0},
   {channel:1,scopeCorrection:-2,severity:0,resolutionWork:0}]};
 let midway;
 const result=simulate(p,42,{snapshot,trace:true,budget:10,checkpoints:[.03125,.0625,.09375,.125,.15625],
  onCheckpoint:(_,s)=>{
   near(s.understoodScope+s.knownNeeds.reduce((sum,q)=>sum+q.scopeCorrection,0),p.T0);
   near(s.acceptedWork,15);
   if(s.knownNeeds.length===1)midway=s;
  }});
 assert.ok(midway);
 assert.ok(midway.understoodScope<p.I0);
 const resumed=simulate(p,42,{snapshot:JSON.parse(JSON.stringify(midway)),budget:10,trace:true});
 for(const r of [result,resumed]){
  near(r.implementation.understoodScope,10);
  near(r.implementation.actual.scope,10);
  near(r.implementation.actual.unnecessaryWork,5);
  near(r.expenditure.building,0);
  assert.equal(r.alignmentNeeds.openQuestions,0);
 }
});
