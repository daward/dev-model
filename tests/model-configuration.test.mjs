import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,defaults,simulate,legacyFeedbackEffectiveness} from '../dist/model.js';
import {resolveConfiguration} from "../dist/model/config.js";
import {reviewDiscoveryProbability} from "../dist/model/detection/code-review.js";
import {defaultEnvironment,defaultScenarios,scenarioConfig,migrateScenario,migrateEnvironment,newScenario,applyStrategyPreset} from '../dist/ui/configuration.js';
import {sensitivityToPriority,priorityToSensitivity} from '../dist/ui/configuration.js';
import {categories,builtInPresets,values,apply,matchingPreset,presetScenario} from '../dist/ui/presets.js';
import {simple} from './model-fixtures.mjs';

test('neutral era presets and shared environment',()=>{const environment=defaultEnvironment(),scenarios=defaultScenarios();const j={environment,scenarios,size:100,people:5,runs:1,seed:42,checkpoint:10,branches:0};for(const s of scenarios){const p=scenarioConfig(j,s);assert.equal(p.thetaI,1);assert.equal(p.thetaF,1);assert.equal(p.thetaR,1);assert.equal(p.T0,100);assert.equal(p.R,5);assert.equal(p.density,environment.density);assert.equal(p.reviewRequired,true);assert.equal(p.channels.length,4);}const [w,a,c]=scenarios.map(s=>scenarioConfig(j,s));assert.deepEqual(w.channels.map(x=>x.cost),[16,4,16,4]);assert.equal(w.confidence_decay,environment.confidence_decay);assert.equal(a.confidence_decay,w.confidence_decay);assert.equal(c.confidence_decay,w.confidence_decay);assert.deepEqual(a.channels.map(x=>x.cost),Array(4).fill(defaults.fD/2));assert.deepEqual(a.channels.map(x=>x.rate),Array(4).fill(defaults.kD/2));assert.deepEqual(c.channels.map(x=>x.cost),[.25,.25,.25,.25]);assert.equal(c.kR,2);});

test('legacy migration and round trip',()=>{const s=migrateScenario({name:'legacy',overrides:{CG:.5,density:.9,story_size:99,kD:100,thetaI:.25}});const env=migrateEnvironment({CG:.85,density:.04});const p=scenarioConfig({environment:env,size:200,people:10},s);assert.equal(p.CG,.85);assert.equal(p.density,.04);assert.ok(!('story_size' in p));assert.deepEqual(p.channels.map(x=>x.rate),[100,100,100,100]);assert.equal(p.thetaI,.25);const original=newScenario('CA','Balanced','CA');assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(original))),original);assert.deepEqual(JSON.parse(JSON.stringify(migrateEnvironment(JSON.parse(JSON.stringify(env))))),JSON.parse(JSON.stringify(env)));});

test('environment scope magnitude and preset independence',()=>{const env=defaultEnvironment();env.scope_change_magnitude=2;const s=newScenario('CA','Balanced','CA'),t=newScenario('CA','Balanced','CA');s.capabilities.channels[2].rate=77;const p=scenarioConfig({environment:env,size:100,people:5},s);assert.equal(p.channels[2].rate,77);assert.equal(p.scope_change_magnitude,2);assert.equal(t.capabilities.channels[2].rate,100);});

test('priority display preserves underlying strategy sensitivities',()=>{for(const theta of [.01,.1,.25,1,4,100])assert.ok(Math.abs(priorityToSensitivity(sensitivityToPriority(theta))-theta)<1e-12);assert.equal(sensitivityToPriority(.1),10);assert.equal(sensitivityToPriority(.25),4);});

test('activity preset labels are plain names',()=>assert.deepEqual(defaultScenarios().map(s=>s.name),['Waterfall','Agile','CA']));

test('legacy coupling maps to both complexity controls',()=>{
 const env=migrateEnvironment({logical_coupling:.4,rI:[.5,0,.2],valuation_basis:'W'});
 assert.equal(env.requirements_complexity,.4);assert.equal(env.code_complexity,.4);
 assert.ok(!('rI' in env)&&!('valuation_basis' in env)&&!('logical_coupling' in env));
});

test('TSP process preset preserves team effectiveness and shared environment',()=>{const environment=defaultEnvironment();environment.CG=.8;environment.release_rule='strict';const s=newScenario('test'),other=newScenario('other');s.capabilities.kB=3.5;s.capabilities.kR=.7;s.capabilities.kDB=legacyFeedbackEffectiveness(9);s.capabilities.betaB=.12;s.capabilities.channels.forEach((c,i)=>c.rate=i+1);const before=structuredClone(s.capabilities);applyStrategyPreset(s,'TSP');const j={environment,size:200,people:10};const p=scenarioConfig(j,s);assert.deepEqual([p.thetaI,p.thetaF,p.thetaR],[1,.125,.1]);assert.deepEqual([p.CG,p.release_rule],[.9,'strict']);assert.deepEqual([p.reviewRequired,p.tDB,p.fDB,p.fR],[true,0,.155,.5]);assert.deepEqual(p.channels.map(c=>c.cost),[1,2,1,2]);assert.deepEqual(p.channels.map(c=>c.rate),[1,2,3,4]);for(const k of ['kB','kR','kDB','betaB'])assert.equal(p[k],before[k]);assert.equal(p.density,environment.density);assert.deepEqual([environment.CG,environment.release_rule],[.8,'strict']);assert.equal(scenarioConfig(j,other).CG,.8);assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(s))),s);assert.equal(scenarioConfig(j,newScenario('TSP','TSP')).fDB,.155);});

test('empirical Agile process preset preserves team capabilities',()=>{const environment=defaultEnvironment();environment.CG=.8;const s=newScenario('test');s.capabilities.kB=3;s.capabilities.kR=.7;s.capabilities.kDB=legacyFeedbackEffectiveness(9);s.capabilities.betaB=.12;s.capabilities.channels.forEach((c,i)=>c.rate=i+1);applyStrategyPreset(s,'Agile');const p=scenarioConfig({environment,size:200,people:10},s);assert.deepEqual([p.thetaI,p.thetaF,p.thetaR],[1,1,.1]);assert.deepEqual([p.CG,p.release_rule],[.9,'strict']);assert.deepEqual([p.reviewRequired,p.tDB,p.fDB,p.fR],[true,0,.081,1]);assert.deepEqual(p.channels.map(c=>c.cost),[1,4,1,4]);assert.deepEqual(p.channels.map(c=>c.rate),[1,2,3,4]);assert.deepEqual([p.kB,p.kR,p.kDB,p.betaB],[3,.7,legacyFeedbackEffectiveness(9),.12]);assert.equal(environment.CG,.8);assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(s))),s);});

test('four independent playground preset categories round trip and do not change other categories',()=>{const e=defaultEnvironment(),s=presetScenario('test');for(const k of categories){const before=Object.fromEntries(categories.map(c=>[c,values(c,s,e)]));const [name,p]=Object.entries(builtInPresets[k])[0];apply(k,s,p);assert.equal(matchingPreset(k,s,e,builtInPresets),name);for(const c of categories.filter(x=>x!==k))assert.deepEqual(values(c,s,e),before[c]);}const restored=migrateScenario(JSON.parse(JSON.stringify(s)));assert.deepEqual(scenarioConfig({environment:e,size:200,people:10},restored),scenarioConfig({environment:e,size:200,people:10},s));});

test('scenario environment and codebase are independent and project is shared',()=>{const e=defaultEnvironment(),a=presetScenario('a'),b=presetScenario('b');apply('Environment',b,builtInPresets.Environment.Chaotic);apply('Codebase',b,builtInPresets.Codebase['Intricate monolith']);const j={environment:e,size:250,people:8};const pa=scenarioConfig(j,a),pb=scenarioConfig(j,b);assert.equal(pa.confidence_decay,.025);assert.equal(pb.confidence_decay,.1);assert.equal(pa.code_complexity,.4);assert.equal(pa.requirements_complexity,.4);assert.equal(pb.code_complexity,1);assert.equal(pa.T0,pb.T0);assert.equal(pa.R,pb.R);});

test('default codebase matches model defaults while Monolith retains its complexity',()=>{
 const p=config(),environment=defaultEnvironment(),s=presetScenario('Default');
 const cp=scenarioConfig({environment,size:200,people:10},s);
 for(const settings of [p,environment,cp]){
  assert.equal(settings.density,1);
  assert.equal(settings.requirements_complexity,.4);
  assert.equal(settings.code_complexity,.4);
  assert.equal(settings.confidence_decay,.025);
 }
 apply('Codebase',s,builtInPresets.Codebase.Monolith);
 const monolith=scenarioConfig({environment,size:200,people:10},s);
 assert.equal(monolith.requirements_complexity,.5);
 assert.equal(monolith.code_complexity,.5);
});

test('defaults to strict release, fixed scope, action-dependent decay and build risk transfer',()=>{
 const p=config();assert.equal(p.release_rule,'strict');assert.equal(p.world_model,'fixed_scope');assert.equal(p.action_dependent_decay,true);assert.equal(p.risk_transfer_on_build,true);
 const e=defaultEnvironment();
 for(const [name,trigger,interval] of [['Waterfall (25% progress)','progress',25],['Agile (10-day cycle)','time',10]]){
  const s=presetScenario('scheduled',name),j={environment:e,size:100,people:10};
  const c=scenarioConfig(j,s);assert.equal(c.examination_trigger,trigger);assert.equal(c.examination_interval,interval);
  assert.equal(c.world_model,'fixed_scope');assert.equal(c.action_dependent_decay,true);assert.equal(c.risk_transfer_on_build,true);
  assert.deepEqual(scenarioConfig(j,migrateScenario(JSON.parse(JSON.stringify(s)))),c);
  const r=simulate(c,42,{trace:true,budget:5000});assert.ok(r.events.some(e=>e.action==='review'&&e.milestone!==undefined));
 }
 const s=migrateScenario({name:'Historical',strategy:{world_model:'legacy',action_dependent_decay:false,risk_transfer_on_build:false}});
 const c=scenarioConfig({environment:e,size:100,people:10},s);
 assert.equal(c.world_model,'legacy');assert.equal(c.action_dependent_decay,false);assert.equal(c.risk_transfer_on_build,false);
});

test('regular Agile and Waterfall are scheduled; explicitly economic presets remain economic',()=>{
 for(const [name,trigger] of [['Waterfall','progress'],['Agile','time'],['Economic Waterfall','economic'],['Economic Agile','economic']]){
 const s=presetScenario(name,name);assert.equal(s.strategy.examination_trigger??'economic',trigger);
 }
});

test('obsolete ticket size cannot change simulation or configuration',()=>{
 const p=config({...simple,requirements_complexity:.5});
 assert.deepEqual(config({...p,story_size:100}),p);
 assert.deepEqual(simulate(config({...p,story_size:1}),42),simulate(config({...p,story_size:100}),42));
});

test('scheduled Agile defaults to half-duration, half-effectiveness detection',()=>{
 const waterfall=presetScenario('Waterfall','Waterfall'),agile=presetScenario('Agile','Agile');
 const longAgile=presetScenario('Agile','Agile','Senior');
 const {channels:long}=waterfall.capabilities;
 const {channels:previous,...other}=longAgile.capabilities;
 const {channels:short,...agileOther}=agile.capabilities;
 assert.deepEqual(agileOther,other);
 assert.deepEqual(previous,long);
 for(let i=0;i<long.length;i++){
  assert.equal(short[i].cost,long[i].cost/2);
  assert.equal(short[i].rate,long[i].rate/2);
 }
 assert.equal(matchingPreset('Capabilities',agile,defaultEnvironment(),builtInPresets),'Senior (short detection)');
 assert.deepEqual(presetScenario('CA','Economic Agile','Continuously aligned').capabilities.channels,Array(4).fill({cost:.25,rate:.5}));
});

test('fractional feedback preserves old acquisition coefficients and migrates saved scenarios once',()=>{
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
 assert.deepEqual([defaults.thetaI,defaults.thetaF,defaults.thetaR],[1,1,1]);
 const fallback=resolveConfiguration(config());
 near(fallback.codeReview.discoveryRate,5);
 assert.equal(fallback.detection.channels[3].incidentalRate,undefined);
 for(const old of [0,.5,3,5,100]){
  const fraction=legacyFeedbackEffectiveness(old);
  const p=resolveConfiguration(config({kDB:fraction,kB:1,code_complexity:.5}));
  near(p.codeReview.discoveryRate,old);
  near(p.detection.channels[3].incidentalRate,old);
  near(reviewDiscoveryProbability({configuration:p.codeReview,exposedWork:200,opportunities:1}),fraction);
  const saved=newScenario('legacy');
  delete saved.feedbackEffectivenessScale;
  saved.capabilities.kDB=old;
  const migrated=migrateScenario(saved);
  assert.equal(migrated.capabilities.kDB,fraction);
  assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(migrated))),migrated);
 }
 const saturated=legacyFeedbackEffectiveness(1000);
 assert.equal(saturated,1-Number.EPSILON);
 assert.ok(Number.isFinite(resolveConfiguration(config({kDB:saturated})).codeReview.discoveryRate));
 const extreme=newScenario('extreme legacy');
 delete extreme.feedbackEffectivenessScale;
 extreme.capabilities.kDB=1000;
 const migrated=migrateScenario(extreme);
 assert.equal(migrated.capabilities.kDB,saturated);
 assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(migrated))),migrated);
 assert.throws(()=>resolveConfiguration(config({kDB:1})),/feedback effectiveness/);
});
