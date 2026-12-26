import assert from 'node:assert/strict';
export const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
export const simple={release_rule:'permissive',world_model:"legacy",action_dependent_decay:false,risk_transfer_on_build:false,requirements_complexity:1,code_complexity:1,T0:10,R:5,CG:.7,CI0:.81,CF0:.81,density:0,confidence_decay:0,betaB:0,reviewRequired:true,fDB:.5/16,kDB:5,thetaI:100,thetaF:100};
