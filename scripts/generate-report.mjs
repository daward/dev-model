// Internal worker: one experiment, independent of HTML packaging.
import {mkdirSync,writeFileSync,readFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {names,sha} from './report-evidence.mjs';
const [name,dir]=process.argv.slice(2);
if(!names.includes(name)||!dir)throw Error('Expected report name and cache directory');
mkdirSync('dist/reports',{recursive:true});mkdirSync(dir,{recursive:true});
if(name==='default-experiment'){
 const {defaultJob}=await import('../dist/ui/presets.js');
 const {executeExperiment}=await import('../dist/ui/experiment.js');
 const job=defaultJob(),rows=[];executeExperiment(job,r=>rows.push(r));
 if(rows.length!==job.runs*job.scenarios.length)throw Error('Incomplete default experiment');
 writeFileSync('dist/reports/'+name+'.json',JSON.stringify({job,rows},(_k,v)=>typeof v==='number'&&!Number.isFinite(v)?{$nonfinite:String(v)}:v));
}else await import('./'+name+(name.endsWith('-audit')?'':'-report')+'.mjs');
const bytes=readFileSync('dist/reports/'+name+'.json'),file=join(dir,name+'.raw.json'),tmp=file+'.tmp';
writeFileSync(tmp,bytes);renameSync(tmp,file);writeFileSync(file+'.sha256',sha(bytes)+'\n');
