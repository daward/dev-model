// Prune telemetry after the experiment has produced the statistics. Keep
// exact chart values, reproduction inputs, completion counts and seed-level
// outcomes used by the claim tests. Never round or resample the evidence.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const pick=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
const outcome=['seed','complete','reason'];
function walk(obj,visit){
 if(Array.isArray(obj)){for(const x of obj)walk(x,visit);}
 else if(obj&&typeof obj==='object'){visit(obj);for(const x of Object.values(obj))walk(x,visit);}
}
const discardRuns=d=>walk(d,r=>{if(Array.isArray(r.runs))delete r.runs;});
function prunePairs(d){walk(d,r=>{
 // Bootstrap samples/differences are deterministically recoverable from seed outcomes.
 if(Array.isArray(r.differences)&&Object.hasOwn(r,'lo')&&Object.hasOwn(r,'hi'))delete r.differences;
});}

export function compactResult(name,data){
 const d=structuredClone(data);
 switch(name){
  case 'default-experiment':
   for(const r of d.rows){
    // The confidence graph uses only these four confidence values and its time axis.
    if(r.events)r.events=r.events.map(e=>pick(e,['day','E','CIwhat','CIhow','CFwhat','CFhow','expenditure',
      'existingWhatConfidence','existingHowConfidence','futureWhatConfidence','futureHowConfidence']));
    // The investment graph uses only elapsed time, expenditure, and investment/scope.
    if(r.comparison)r.comparison=r.comparison.map(e=>pick(e,['day','E','I','P','T','expenditure','acceptedWork','pendingWork','understoodScope']));
    // Only the common first seed is shown in the conditional forecast.
    if(r.seed!==d.job.seed){delete r.forecastSamples;delete r.forecastAt;}
   }
   break;
  case 'release-panic':
   // All plotted aggregates remain; paired outcome evidence lives in the audit.
   walk(d,r=>{if(Array.isArray(r.traces))delete r.traces;});
   discardRuns(d);
   break;
  case 'release-panic-audit':
   // The tail and detailed trajectories were exploratory/debug telemetry.
   // Retain numerical outcomes for matched-seed comparisons and audit counts.
   for(const r of d.results){
    if(['Waterfall','Agile','Economic Agile','CA','Expensive all'].includes(r.name))r.runs=r.runs.map(x=>pick(x,[...outcome,'panic','effort','qa','days','first','ci','cf','open']));
    else delete r.runs;
   }
   break;
  case 'illusion-of-progress':
   // Prediction fits, examples, and milestone summaries are already computed.
   // Reproduce the underlying observations with the recorded experiment inputs.
   delete d.runs;
   break;
  case 'economics-of-listening':
   discardRuns(d);
   break;
  case 'when-waterfall-wins':
   // Keep the strict-release per-seed gate evidence; the other comparisons
   // consume their already-computed matched-seed intervals.
   for(const group of d.releaseComparison)for(const r of group.results.filter(r=>r.release==='strict')){
    r.runs=r.runs.map(x=>pick(x,[...outcome,'open']));
   }
   walk(d,r=>{if(Array.isArray(r.runs)&&r.release!=='strict')delete r.runs;});
   prunePairs(d);
   break;
  case 'economics-of-batching':
   for(const s of d.stages){
    const groups=Object.values(s.byFamily);
    for(const g of groups){
     // Selected interval is a reference into the validation rows, not a
     // second copy of all its per-seed outcomes and configuration.
     const selected=g.validation.find(r=>r.interval===g.selectedInterval);
     if(!selected)throw Error('Selected interval missing from validation');
     if(g.selected.runs)assert.deepEqual(g.selected,selected,'Selected validation row differs');
     else for(const k of ['interval','completed','attempted','adjusted'])assert.equal(g.selected[k],selected[k]);
     g.selected=pick(selected,['interval','completed','attempted','adjusted']);
    }
    for(const row of [s.economic,...groups.flatMap(g=>[...g.train,...g.validation])]){
     row.runs=row.runs.map(run=>{
      if(!run.complete)return pick(run,outcome);
      // Preserve sufficient statistics for the gross building-accounting
      // assertions. Verify the original array before throwing it away.
      let gapSum=run.gapSum,gapMin=run.gapMin,gapCount=run.gapCount;
      if(Array.isArray(run.gaps)){
       gapSum=run.gaps.reduce((a,b)=>a+b,0);gapMin=run.gaps.length?run.gaps.reduce((a,b)=>Math.min(a,b),Infinity):null;gapCount=run.gaps.length;
      }
      if(!Number.isFinite(gapSum)||Math.abs(gapSum-run.build)>=1e-6||!Number.isInteger(gapCount)||gapCount<0||(gapCount>0&&!(gapMin>0)))
       throw Error('Invalid gross building gap accounting for seed '+run.seed);
      return {...pick(run,[...outcome,'periods','emptyPeriods','adjusted','build','examinations']),gapSum,gapMin,gapCount};
     });
    }
   }
   prunePairs(d);
   break;
  default:throw Error('Unknown report '+name);
 }
 return d;
}

// Lossless storage layout for repeated records. Published JSON uses the
// normal named-field layout; readers and presentation code do not need to
// understand the on-disk representation.
export function packResult(data){
 const shared=[],index=new Map();
 function encode(v,key){
  if((v&&typeof v==='object'&&!Array.isArray(v)&&key==='config')||(typeof v==='string'&&key==='link')){
   const serialized=JSON.stringify(v);let ix=index.get(serialized);
   if(ix===undefined){ix=shared.length;shared.push(v);index.set(serialized,ix);}
   return {$ref:ix};
  }
  if(Array.isArray(v)){
   const first=v[0],cols=first&&typeof first==='object'&&!Array.isArray(first)?Object.keys(first):[];
   if(v.length>=4&&cols.length>=2&&v.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===cols.length&&cols.every(k=>Object.hasOwn(row,k))))
    return {$columns:cols,$rows:v.map(row=>cols.map(k=>encode(row[k],k)))};
   return v.map(x=>encode(x));
  }
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x,k)]));
  return v;
 }
 return {storageVersion:1,data:encode(data),shared};
}
export function unpackResult(packed){
 if(packed.storageVersion!==1)return packed;
 function decode(v){
  if(Array.isArray(v))return v.map(decode);
  if(v&&typeof v==='object'){
   if(Object.hasOwn(v,'$ref'))return structuredClone(packed.shared[v.$ref]);
   if(Object.hasOwn(v,'$columns'))return v.$rows.map(row=>Object.fromEntries(v.$columns.map((k,i)=>[k,decode(row[i])])));
   return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,decode(x)]));
  }
  return v;
 }
 return decode(packed.data);
}

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
// Migration of existing saved evidence: no engine import, no simulations and
// no change to the generating revision, engine hash, or report version.
export function compactSavedResults(dir){
 const path=resolve(dir,'manifest.json'),m=JSON.parse(readFileSync(path,'utf8'));
 const updates=Object.entries(m.files).map(([file,hash])=>{
  const filename=resolve(dir,file),original=readFileSync(filename);
  if(sha(original)!==hash)throw Error('Saved result digest mismatch: '+file);
  const bytes=Buffer.from(JSON.stringify(packResult(compactResult(file.replace(/\.json$/,''),unpackResult(JSON.parse(original))))));
  return {file,filename,bytes,before:original.length,after:bytes.length};
 });
 for(const {file,filename,bytes,before,after} of updates){
  writeFileSync(filename,bytes);m.files[file]=sha(bytes);
  console.log(file+': '+before+' -> '+after+' bytes');
 }
 writeFileSync(path,JSON.stringify(m,null,2)+'\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))compactSavedResults(process.argv[2]??'report-results');
