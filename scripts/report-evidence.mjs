import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pairedDifference} from './paired-statistics.mjs';
import {unpackResult,packResult,compactResult} from './compact-report-results.mjs';

export const names=['default-experiment','release-panic','release-panic-audit','illusion-of-progress','economics-of-listening','when-waterfall-wins','economics-of-batching'];
export const inputFiles=['model.ts','model','scripts/engine-provenance.mjs','tsconfig.json','package-lock.json','ui/configuration.ts','ui/presets.ts','ui/experiment.ts','ui/activity.ts','ui/forecast-charts.ts','scripts/report-configuration.mjs','scripts/listening-experiment.mjs','scripts/paired-statistics.mjs',...names.slice(1).map(n=>'scripts/'+n+(n.endsWith('-audit')?'':'-report')+'.mjs')];
export const sha=b=>createHash('sha256').update(b).digest('hex');
export const modelVersion=()=>JSON.parse(readFileSync('package.json','utf8')).version;
export function inputFingerprint(){
 const hash=createHash('sha256');hash.update(modelVersion());
 const visit=p=>{if(statSync(p).isDirectory()){for(const f of readdirSync(p).sort())visit(join(p,f));}else hash.update(p.replaceAll('\\','/')).update('\0').update(readFileSync(p)).update('\0');};
 for(const f of inputFiles)visit(f);
 return hash.digest('hex');
}
export function cleanInputs(){return !execFileSync('git',['status','--porcelain','--',...inputFiles],{encoding:'utf8'}).trim();}
export function readEvidence(dir='report-results',{current=true}={}){
 const manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8')),data={};
 if(manifest.sourceCommit===null)assert.match(manifest.localSourceHash,/^[a-f0-9]{64}$/);
 else assert.match(manifest.sourceCommit,/^[a-f0-9]{40}$/);
 assert.match(manifest.engineHash,/^[a-f0-9]{64}$/);
 assert.deepEqual(Object.keys(manifest.files).sort(),names.map(n=>n+'.json').sort());
 for(const n of names){
  const f=n+'.json',bytes=readFileSync(join(dir,f));assert.equal(sha(bytes),manifest.files[f],'digest: '+f);
  const d=unpackResult(JSON.parse(bytes));data[n]=d;
  if(n!=='default-experiment'){
   const source=manifest.sources?.[n]??manifest;
   for(const k of ['sourceCommit','engineHash','modelVersion'])assert.equal(d.provenance?.[k],source[k],n+': '+k);
   assert.equal(d.provenance?.worldModel,'fixed_scope',n+': world model');
  }
 }
 if(current){
  assert.equal(manifest.modelVersion,modelVersion(),'saved model version differs');
  if(manifest.inputFingerprint)assert.equal(manifest.inputFingerprint,inputFingerprint(),'saved inputs differ');
  else {
   let diff;try{diff=execFileSync('git',['diff','--name-only',manifest.sourceCommit,'--',...inputFiles],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}
   catch{throw Error('Generating revision unavailable; fetch full history (or use --historical to audit only the archived evidence)');}
   assert.equal(diff,'','saved experiment inputs differ');
   assert.ok(!execFileSync('git',['ls-files','--others','--exclude-standard','--',...inputFiles],{encoding:'utf8'}).trim(),'untracked experiment inputs');
  }
 }
 return {manifest,data};
}
export function writeEvidence(dir,generated,provenance){
 mkdirSync(dir,{recursive:true});const files={};
 for(const n of names){const f=n+'.json',bytes=JSON.stringify(packResult(compactResult(n,generated[n])));writeFileSync(join(dir,f),bytes);files[f]=sha(bytes);}
 const manifest={...provenance,files};writeFileSync(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');return manifest;
}
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const row=r=>({completed:r.completed??r.delivered,attempted:r.attempted,effort:r.effort,adjusted:r.adjusted});
const stats=(rows)=>({completed:rows.reduce((a,r)=>a+(r.completed??0),0),attempted:rows.reduce((a,r)=>a+(r.attempted??r.completed??0),0)});
const paired=p=>p?{mean:p.mean,lo:p.lo,hi:p.hi,n:p.n}:null;
export function evidenceSummary({manifest,data},dir='report-results'){
 const d=data,release=d['release-panic'],audit=d['release-panic-audit'],progress=d['illusion-of-progress'],listening=d['economics-of-listening'],waterfall=d['when-waterfall-wins'],batch=d['economics-of-batching'];
 const summary={modelVersion:manifest.modelVersion,sourceCommit:manifest.sourceCommit,engineHash:manifest.engineHash,referenceStatus:'observed evidence; not a passing-claims certificate',reports:{}};
 const set=(n,metrics,coverage)=>{const x=d[n];summary.reports[n]={simulations:x.provenance?.simulations??x.rows.length,evidenceBytes:existsSync(join(dir,n+'.json'))?statSync(join(dir,n+'.json')).size:null,hash:manifest.files?.[n+'.json']??null,coverage,metrics};};
 const preview=d['default-experiment'];set('default-experiment',Object.fromEntries(preview.job.scenarios.map((s,i)=>{const a=preview.rows.filter(r=>r.scenario===i&&r.complete);return[s.name,{completed:a.length,attempted:preview.job.runs,effort:mean(a.map(r=>r.effort)),days:mean(a.map(r=>r.days))}];})),{completed:preview.rows.filter(r=>r.complete).length,attempted:preview.rows.length});
 set('release-panic',Object.fromEntries(release.scale.flat().map(r=>[r.name+' '+r.size,{panicDays:r.panicDays,completed:r.completed,effort:r.effort}])),stats([...release.scale.flat(),...(release.mechanism??[]),...release.permissive,...(release.qualities??[]).flatMap(q=>q.results.flat()),...(release.cheaper??[]).flat(),...audit.results]));
 const byName=n=>audit.results.find(r=>r.name===n).runs;
 set('release-panic-audit',{...Object.fromEntries(audit.results.map(r=>[r.name,{panicDays:r.mean,effort:r.effort,qa:r.qa,ci:r.ci,completed:r.completed}])),costAdvantage:paired(pairedDifference(byName('Agile'),byName('Economic Agile'),r=>r.effort+r.qa)),panicAdvantage:paired(pairedDifference(byName('Economic Agile'),byName('CA'),r=>r.panic))},stats(audit.results));
 set('illusion-of-progress',Object.fromEntries([90,100].map(p=>[p,Object.fromEntries(progress.summaries[progress.levels.indexOf(p)].map(r=>[r.scenario,{median:r.median,p10:r.p10,p90:r.p90,delivered:r.delivered,attempted:r.attempted}]))])),{completed:progress.summaries[0].reduce((a,r)=>a+r.delivered,0),attempted:progress.n*progress.summaries[0].length});
 set('economics-of-listening',{...Object.fromEntries(listening.sweep.map(g=>[g[0].cost,{lowestEffort:Math.min(...g.map(r=>r.effort)),lowestPriority:g.reduce((a,b)=>a.effort<=b.effort?a:b).existing}])),normalPrioritySpread:listening.focus[listening.decays.indexOf(.025)].map(g=>Math.max(...g.map(r=>r.effort))-Math.min(...g.map(r=>r.effort))),environmentSavings:listening.focus.map(g=>g[0][1].effort-g[1][1].effort)},stats([...listening.sweep.flat(),...listening.focus.flat(2),...(listening.reciprocal??[]).filter(r=>!listening.sweep[0].some(b=>b.existing===r.existing)),...(listening.effectiveness?.cells??[])]));
 const uniquePairs=new Map();for(const [mode,grid] of [['scheduled',waterfall.grid],['economic',waterfall.economicGrid],['scheduled',waterfall.sizeGrid],['scheduled',waterfall.complexityGrid]])for(const p of grid.flat())uniquePairs.set(JSON.stringify([mode,p.size,p.cost,p.decay,p.complexity]),p);
 set('when-waterfall-wins',{completeGridCells:waterfall.grid.flat().filter(p=>p.results.every(r=>r.completed===waterfall.n)).length,waterfallWins:waterfall.grid.flat().filter(p=>p.results.every(r=>r.completed===waterfall.n)&&p.paired.adjusted.hi<0).length,stable400:waterfall.sizeGrid[waterfall.sizes.indexOf(400)][waterfall.costs.indexOf(16)].results.map(row),stable400Paired:paired(waterfall.sizeGrid[waterfall.sizes.indexOf(400)][waterfall.costs.indexOf(16)].paired.adjusted)},stats([...uniquePairs.values()].flatMap(p=>p.results.map(r=>({...r,attempted:waterfall.n}))).concat(waterfall.releaseComparison.flatMap(p=>p.results.map(r=>({...r,attempted:waterfall.n}))))));
 set('economics-of-batching',Object.fromEntries(batch.stages.map(s=>[s.cost+'/'+s.rate,{onDemand:s.economic.adjusted,meanGap:s.economic.meanGap,selected:Object.fromEntries(Object.entries(s.byFamily).map(([f,g])=>[f,{interval:g.selectedInterval,adjusted:g.selected.adjusted,paired:paired(s.pairs[f])}]))}])),stats(batch.stages.flatMap(s=>[s.economic,...Object.values(s.byFamily).flatMap(g=>[...g.train,...g.validation])])));
 return summary;
}
