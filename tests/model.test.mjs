import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config, simulate } from '../dist/model.js';
test('repeatable seeded trajectory',()=>{const p=config({T0:50});assert.deepEqual(simulate(p,42,{trace:true}),simulate(p,42,{trace:true}));});
test('all illustrative presets deliver and account for effort',()=>{for(const settings of [{thetaI:1,thetaF:.1},{thetaI:.25,thetaF:1},{thetaI:.25,thetaF:1,fD:.25,fR:.05,kD:100,kR:2}]){const p=config({T0:100,...settings});const r=simulate(p,42,{trace:true});assert.ok(r.CI>=p.CG-1e-8&&r.CF>=p.CG-1e-8);assert.ok(Math.abs(r.effort-r.build-r.detect_I-r.detect_F-r.resolution)<1e-6);assert.ok(Number(r.qa_repair)>=0);}});
test('forecast branches and stochastic building',()=>{const r=simulate(config({T0:100,build_variability:.3}),42,{checkpoints:[20],branches:4});assert.equal(r.forecasts.length,1);assert.ok(r.forecasts[0].completion>=0&&r.forecasts[0].completion<=1);});
