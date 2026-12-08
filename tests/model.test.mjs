import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config, simulate } from '../dist/model.js';
test('repeatable seeded trajectory',()=>{const p=config({T0:50});assert.deepEqual(simulate(p,42,{trace:true}),simulate(p,42,{trace:true}));});
test('all illustrative presets deliver and account for effort',()=>{for(const settings of [{thetaI:1,thetaF:.1},{thetaI:.25,thetaF:1},{thetaI:.25,thetaF:1,fD:.25,fR:.05,kD:100,kR:2}]){const p=config({T0:100,...settings});const r=simulate(p,42,{trace:true});assert.ok(r.CI>=p.CG-1e-8&&r.CF>=p.CG-1e-8);assert.ok(Math.abs(r.effort-r.build-r.detect_I-r.detect_F-r.resolution)<1e-6);assert.ok(Number(r.qa_repair)>=0);}});
test('forecast branches and stochastic building',()=>{const r=simulate(config({T0:100,build_variability:.3}),42,{checkpoints:[20],branches:4});assert.equal(r.forecasts.length,1);assert.ok(r.forecasts[0].completion>=0&&r.forecasts[0].completion<=1);});

import { defaultEnvironment, defaultScenarios, scenarioConfig, migrateScenario } from '../dist/ui/configuration.js';
test('environment shared across strategies and capabilities',()=>{const environment={...defaultEnvironment(),CG:.85,story_size:40,density:.04,build_variability:.3};const scenarios=defaultScenarios();const j={environment,scenarios,size:1000,people:10,runs:1,seed:42,checkpoint:100,branches:0};for(const s of scenarios){const p=scenarioConfig(j,s);for(const [k,v] of Object.entries(environment))assert.deepEqual(p[k],v);assert.equal(p.T0,1000);assert.equal(p.R,10);}assert.deepEqual(scenarios[1].strategy,scenarios[2].strategy);assert.equal(scenarioConfig(j,scenarios[1]).kD,50);assert.equal(scenarioConfig(j,scenarios[2]).kD,100);});
test('scenario overrides cannot override environment even from a legacy link',()=>{const s=migrateScenario({name:'legacy',overrides:{CG:.5,density:.9,story_size:99,kD:100,thetaI:.25}});const p=scenarioConfig({environment:defaultEnvironment(),size:200,people:10},s);assert.equal(p.CG,.9);assert.equal(p.density,.025);assert.equal(p.story_size,10);assert.equal(p.kD,100);assert.equal(p.thetaI,.25);assert.equal('CG' in s.strategy,false);});

test('event observer preserves trajectory without changing results',()=>{const p=config({T0:50});const events=[];const a=simulate(p,42,{trace:true});const b=simulate(p,42,{onEvent:e=>events.push(e)});assert.deepEqual(events,a.events);const {events:ignored,story_resolutions:ignoredStories,...scalar}=a;assert.deepEqual(b,scalar);});
test('failed simulation retains observed partial trajectory',()=>{const events=[];assert.throws(()=>simulate(config({T0:50}),42,{budget:20,onEvent:e=>events.push(e)}),/resource limit/);assert.ok(events.length>0);assert.ok(events.every(e=>e.E<=20));});

test('v0.15 matched large-project regression',()=>{for(const [settings,expected] of [[{thetaI:1,thetaF:.1},3060.818],[{thetaI:.25,thetaF:1},2342.599],[{thetaI:.25,thetaF:1,fD:.25,fR:.05,kD:100,kR:2},2166.729]]){let total=0;for(let seed=83000;seed<83024;seed++){const r=simulate(config({T0:1000,CG:.9,...settings}),seed);assert.ok(r.CI>=.9-1e-8&&r.CF>=.9-1e-8);total+=r.effort;}assert.ok(Math.abs(total/24-expected)<.001);}});

import { completionCDF, summarizeFinish } from '../dist/ui/forecast-charts.js';
test('completion CDF includes non-delivery and exact deadline ties',()=>{const samples=[10,20,20,Infinity];assert.deepEqual(completionCDF(samples),[{day:0,probability:0},{day:10,probability:0},{day:10,probability:.25},{day:20,probability:.25},{day:20,probability:.75}]);const s=summarizeFinish(samples,20);assert.equal(s.probability,.75);assert.equal(s.hi,Infinity);assert.equal(s.lo,10);assert.equal(s.mean,50/3);});
test('forecast sample observer does not change results',()=>{const p=config({T0:100}),options={checkpoints:[20],branches:4};let samples;const a=simulate(p,42,options),b=simulate(p,42,{...options,onForecastSamples:(_c,_e,v)=>samples=v});assert.deepEqual(a,b);assert.equal(samples.length,4);assert.equal(samples.filter(Number.isFinite).length/4,b.forecasts[0].completion);});

import { forecastSchedule, forecastEvolution } from '../dist/ui/forecast-charts.js';
test('evolving forecasts use actual observation times and retain non-delivery',()=>{const points=forecastEvolution([{day:0,samples:[20,40,Infinity]},{day:10,samples:[20,25,30]}],25,23);assert.deepEqual(points.map(p=>p.day),[0,10,23]);assert.deepEqual(points.map(p=>p.probability),[1/3,2/3,1]);assert.equal(points[0].hi,Infinity);assert.equal(points[2].mean,23);});
test('forecast schedule starts at zero and bounds long-project sampling',()=>{assert.deepEqual(forecastSchedule(10,1,3),[0,10,20,30]);assert.ok(forecastSchedule(10,1,1000).length<=121);});

import { sensitivityToPriority, priorityToSensitivity } from '../dist/ui/configuration.js';
test('priority display preserves underlying strategy sensitivities',()=>{for(const theta of [.01,.1,.25,1,4,100])assert.ok(Math.abs(priorityToSensitivity(sensitivityToPriority(theta))-theta)<1e-12);assert.equal(sensitivityToPriority(.1),10);assert.equal(sensitivityToPriority(.25),4);});
