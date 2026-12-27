// Manual reproduction of the 144 supplemental runs. Not part of build or deployment.
import {readFileSync,writeFileSync} from 'node:fs';
import {simulate} from '../dist/model.js';
const saved=JSON.parse(readFileSync('ui/reports/detection-supplement.json','utf8'));
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
const run=config=>Array.from({length:saved.n},(_,i)=>{
 const seed=saved.seed+i,r=simulate(config,seed,{budget:saved.limit*config.T0/config.kB});
 return {seed,complete:true,effort:r.effort,examination:r.detect_I+r.detect_F,resolution:r.resolution};
});
const priority=saved.priority.map(cell=>{
 const runs=run(cell.config);
 return {...cell,runs,completed:runs.length,effort:mean(runs.map(r=>r.effort)),examination:mean(runs.map(r=>r.examination)),resolution:mean(runs.map(r=>r.resolution))};
});
const cells=saved.effectiveness.cells.map(cell=>{
 const efforts=run(cell.config).map(r=>r.effort);
 return {...cell,efforts,completed:efforts.length,mean:mean(efforts)};
});
const output={...saved,priority,effectiveness:{...saved.effectiveness,cells}};
writeFileSync('dist/reports/detection-supplement-reproduced.json',JSON.stringify(output,null,2)+'\n');
console.log('Reproduced '+(priority.reduce((a,c)=>a+c.completed,0)+cells.reduce((a,c)=>a+c.completed,0))+' supplemental runs.');
