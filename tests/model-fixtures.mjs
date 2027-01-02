import {legacyFeedbackEffectiveness} from '../dist/model.js';
import assert from 'node:assert/strict';
import {resolveConfiguration} from '../dist/model/config.js';
import {createNeedFactory as assembleNeedFactory} from '../dist/model/alignment-needs/index.js';
import {createDetectionChannels} from '../dist/model/detection/index.js';
import {ReleasePolicy} from '../dist/model/release/index.js';

export function createNeedFactory(configuration,seed,context={}){
  const {project,implementation,resolution,detection,release}=resolveConfiguration(configuration);
  return assembleNeedFactory({
    configuration:{project,implementation,resolution},seed,
    context:{...context,releasePolicy:new ReleasePolicy({configuration:release}),channels:createDetectionChannels({configuration:detection})},
  });
}

export const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
export const simple={release_rule:'permissive',world_model:"legacy",action_dependent_decay:false,risk_transfer_on_build:false,requirements_complexity:1,code_complexity:1,T0:10,R:5,CG:.7,CI0:.81,CF0:.81,density:1,confidence_decay:0,betaB:0,reviewRequired:true,fDB:.5/16,kDB:legacyFeedbackEffectiveness(5),thetaI:100,thetaF:100,thetaR:.25};
