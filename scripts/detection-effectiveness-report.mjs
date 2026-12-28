// Reproduce the supplementary detection effectiveness experiment after building the saved reports.
import {readFileSync,writeFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
const d=JSON.parse(readFileSync('dist/reports/economics-of-listening.json','utf8'));
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const run=config=>Array.from({length:d.n},(_,i)=>simulate(config,d.seed+i,{budget:d.limit*config.T0/config.kB}).expenditure.total);
const base=d.focus[1][0][0],baselineCheck=mean(run(base.config));
if(Math.abs(baselineCheck-base.effort)>1e-8)throw Error('Saved baseline does not match engine');
const cells=d.focus[1].flat().map(r=>{
 const config={...r.config,channels:r.config.channels.map(c=>({...c,rate:Math.min(1,c.rate*2)}))};
 const efforts=run(config);
 return {cost:r.cost,existing:r.existing,future:r.future,attempted:d.n,completed:efforts.length,baseline:r.effort,mean:mean(efforts),efforts};
});
const evidence={engineRevision:d.provenance.sourceCommit,modelVersion:d.provenance.modelVersion,seed:d.seed,n:d.n,baselineCheck,cells};
writeFileSync('ui/reports/detection-effectiveness.js','export const effectivenessEvidence='+JSON.stringify(evidence)+';\\n'.replace('\\n','\n'));
console.log('Completed '+cells.reduce((sum,c)=>sum+c.completed,0)+' additional effectiveness simulations');
