import {simulate} from '../dist/model.js';
import {scenarioConfig} from '../dist/ui/configuration.js';
import {listeningJob} from './listening-experiment.mjs';
import {pairedDifference} from './paired-statistics.mjs';
const regimes=[{cost:4,decay:.025,requirements:.5,code:.5,challengers:[[4,1],[1,.5]]},{cost:.25,decay:.025,requirements:.5,code:.5,challengers:[[.25,.25],[.5,1]]},{cost:4,decay:.05,requirements:.65,code:.35,challengers:[[4,1],[1,4]]},{cost:.25,decay:.05,requirements:.2,code:.2,challengers:[[.5,.5],[.25,.5]]}];
const idx=Number(process.argv[2]),r=regimes[idx],n=24,seed=163000+idx*n;
function run(e,f){const j=listeningJob({cost:r.cost,existing:e,future:f,decay:r.decay,n,seed,limit:50});Object.assign(j.environment,{requirements_complexity:r.requirements,code_complexity:r.code});const p=scenarioConfig(j,j.scenarios[0]);const rows=Array.from({length:n},(_,i)=>{const x=simulate(p,seed+i,{budget:10000,timingAnalytic:'resolution-aware'});return {seed:seed+i,complete:true,adjusted:x.delivery_plus_remaining_build_effort};});return {e,f,rows,mean:rows.reduce((v,x)=>v+x.adjusted,0)/n};}
const a=run(1,1);const b=r.challengers.map(p=>run(...p));console.log(JSON.stringify({r,neutral:a.mean,challengers:b.map(x=>({e:x.e,f:x.f,mean:x.mean,diff:pairedDifference(x.rows,a.rows,r=>r.adjusted)}))}));
