import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,openSync,closeSync,existsSync,statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {names,sha,inputFingerprint,modelVersion} from './report-evidence.mjs';
import {engineHash} from './engine-provenance.mjs';
import {compactResult,packResult} from './compact-report-results.mjs';
export const reportNames=['default','release-panic','illusion-of-progress','economics-of-listening','when-waterfall-wins','economics-of-batching'];
export const members=name=>name==='all'?names:name==='default'?['default-experiment']:name==='release-panic'?['release-panic','release-panic-audit']:[name];
export function identity(){
 const inputs=inputFingerprint(),engine=engineHash(),worker=sha(readFileSync('scripts/generate-report.mjs'));
 return {modelVersion:modelVersion(),engineHash:engine,inputFingerprint:inputs,key:sha([inputs,engine,worker,'fixed_scope'].join(':'))};
}
export const cacheDir=i=>join('.validation','cache',i.key);
export function rawCacheValid(dir,n){
 try{return sha(readFileSync(join(dir,n+'.raw.json')))===readFileSync(join(dir,n+'.raw.json.sha256'),'utf8').trim();}catch{return false;}
}
const count=(n,d,all)=>{
 if(n==='default-experiment')return d.rows.length;
 if(n==='release-panic-audit')return d.results.reduce((s,r)=>s+r.attempted,0);
 if(n==='release-panic')return count('release-panic-audit',all['release-panic-audit'],all)+(d.permissive??[]).reduce((s,r)=>s+r.attempted,0)+(d.mechanism??[]).reduce((s,r)=>s+r.attempted,0)+d.scale.flat().reduce((s,r)=>s+r.attempted,0)+d.qualities.flatMap(q=>q.results.flat()).reduce((s,r)=>s+r.attempted,0)+d.cheaper.flat().reduce((s,r)=>s+r.attempted,0);
 if(n==='illusion-of-progress')return d.runs.length;
 if(n==='economics-of-listening')return (d.sweep.flat().length+d.focus.flat(2).length+(d.reciprocal??[]).filter(r=>!d.sweep[0].some(b=>b.existing===r.existing)).length+(d.effectiveness?.cells.length??0))*d.n;
 return d.simulations;
};
export async function generate(name,i,logs,{jobs=2}={}){
 const dir=cacheDir(i),selected=members(name),pending=[],cached=[];
 mkdirSync(dir,{recursive:true});mkdirSync(logs,{recursive:true});
 for(const n of selected)(rawCacheValid(dir,n)?cached:pending).push(n);
 const failures=[];
 async function worker(){
  for(;;){const n=pending.shift();if(!n)return;const logfile=join(logs,n+'.log'),fd=openSync(logfile,'w');
   try{
    await new Promise((resolve,reject)=>{const p=spawn(process.execPath,['scripts/generate-report.mjs',n,dir],{stdio:['ignore',fd,fd],env:{...process.env,CA_REPORT_WORLD_MODEL:'fixed_scope'}});p.on('error',reject);p.on('exit',c=>c===0?resolve():reject(Error('exit '+c)));});
   }catch(e){failures.push(n+' ('+e.message+'); see '+logfile);}
   finally{closeSync(fd);}
  }
 }
 await Promise.all(Array.from({length:Math.min(jobs,pending.length)},worker));
 if(failures.length)throw Error(failures.join('; '));
 const raw=Object.fromEntries(selected.map(n=>[n,JSON.parse(readFileSync(join(dir,n+'.raw.json'),'utf8'))]));
 const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 const provenance={modelVersion:i.modelVersion,sourceCommit,engineHash:i.engineHash,generatedAt:new Date().toISOString(),worldModel:'fixed_scope',modelConfiguration:'Current fixed-scope canonical report configurations; see saved configuration and reproduction script.'};
 const data={},counts={};
 for(const n of selected){
  const r=raw[n];counts[n]=count(n,r,raw);
  if(n!=='default-experiment')r.provenance={...provenance,generatedAt:statSync(join(dir,n+'.raw.json')).mtime.toISOString(),simulations:counts[n],reproduction:'https://github.com/daward/dev-model/blob/'+sourceCommit+'/scripts/'+n+(n.endsWith('-audit')?'':'-report')+'.mjs'};
  data[n]=compactResult(n,r);
  writeFileSync(join(dir,n+'.json'),JSON.stringify(packResult(data[n])));
 }
 // Release panic's published count includes its separate audit. Count each
 // worker exactly once in run/cache accounting.
 if(selected.includes('release-panic')&&selected.includes('release-panic-audit'))counts['release-panic']-=counts['release-panic-audit'];
 return {dir,data,provenance,counts,simulationsRun:selected.filter(n=>!cached.includes(n)).reduce((s,n)=>s+counts[n],0),simulationsCached:cached.reduce((s,n)=>s+counts[n],0)};
}
