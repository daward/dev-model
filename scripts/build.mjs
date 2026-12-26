import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, cpSync, rmSync } from 'node:fs';
import {execFileSync} from 'node:child_process';
import { createHash } from 'node:crypto';
import {engineFiles,engineHash} from './engine-provenance.mjs';
import {compactResult,packResult,unpackResult} from './compact-report-results.mjs';
mkdirSync('dist', { recursive: true });
const hash=createHash('sha256');
const inputs=[...engineFiles(),...readdirSync('dist/ui',{recursive:true}).filter(f=>f.endsWith('.js')).sort().map(f=>'dist/ui/'+f),'ui/index.html','ui/style.css'];
for(const f of inputs)hash.update(f).update(readFileSync(f));
const version=hash.digest('hex').slice(0,16);
const root='dist/assets/'+version;
rmSync('dist/assets',{recursive:true,force:true});
mkdirSync(root,{recursive:true});
copyFileSync('dist/model.js',root+'/model.js');
cpSync('dist/model',root+'/model',{recursive:true});
cpSync('dist/ui',root+'/ui',{recursive:true});
copyFileSync('ui/style.css',root+'/style.css');
const modelVersion=JSON.parse(readFileSync('package.json','utf8')).version;
const sourceCommit=process.env.GITHUB_SHA||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const provenance={modelVersion,sourceCommit,engineHash:engineHash(),generatedAt:new Date().toISOString()};
const stamp=s=>s.replaceAll('__MODEL_VERSION__','v'+modelVersion).replaceAll('__SOURCE_COMMIT__',sourceCommit).replaceAll('__GENERATED_DATE__',provenance.generatedAt.slice(0,10));
const html=readFileSync('ui/index.html','utf8').replace(/\.\/ui\/main\.js(?:\?[^"]*)?/,'./assets/'+version+'/ui/main.js').replace('./style.css','./assets/'+version+'/style.css').replaceAll('__MODEL_VERSION__','v'+modelVersion).replaceAll('__SOURCE_COMMIT__',sourceCommit);

const regenerate=process.argv.includes('--regenerate')||process.argv.includes('--save-results');
const save=process.argv.includes('--save-results');
const resultDir='report-results';
const results=['default-experiment','release-panic','release-panic-audit','illusion-of-progress','economics-of-listening','when-waterfall-wins','economics-of-batching'];
const inputFiles=["model.ts","model","scripts/engine-provenance.mjs","tsconfig.json","package-lock.json","ui/configuration.ts","ui/presets.ts","ui/experiment.ts","ui/activity.ts","ui/forecast-charts.ts","scripts/report-configuration.mjs","scripts/listening-experiment.mjs","scripts/paired-statistics.mjs","scripts/release-panic-report.mjs","scripts/release-panic-audit.mjs","scripts/illusion-of-progress-report.mjs","scripts/economics-of-listening-report.mjs","scripts/when-waterfall-wins-report.mjs","scripts/economics-of-batching-report.mjs"];
// A release must never silently use experimental results for a different model.
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const git=commit=>execFileSync('git',['diff','--name-only',commit,'--',...inputFiles],{encoding:'utf8'}).trim();
if(save&&git('HEAD'))throw Error('Commit the model and experiment inputs before saving new results.');
if(!regenerate){
 const saved=JSON.parse(readFileSync(resultDir+'/manifest.json','utf8'));
 if(saved.modelVersion!==modelVersion||saved.engineHash!==provenance.engineHash||git(saved.sourceCommit))throw Error('Saved results do not match the model or experiment inputs. Commit input changes, run npm run refresh:reports, and commit report-results/. Fetch full history if the generating commit is missing.');
 for(const name of results){
  const p=resultDir+'/'+name+'.json';
  if(digest(p)!==saved.files[name+'.json'])throw Error('Saved result digest mismatch: '+name);
  if(name!=='default-experiment'){
   const d=unpackResult(JSON.parse(readFileSync(p,'utf8')));
   if(d.provenance?.sourceCommit!==saved.sourceCommit||d.provenance?.engineHash!==saved.engineHash||d.provenance?.modelVersion!==saved.modelVersion||d.provenance?.worldModel!=='fixed_scope')throw Error('Saved report provenance mismatch: '+name);
  }
 }
 mkdirSync('dist/reports',{recursive:true});
 for(const name of results){
  const data=unpackResult(JSON.parse(readFileSync(resultDir+'/'+name+'.json','utf8')));
  const dest=(name==='default-experiment'?root:'dist/reports')+'/'+name+'.json';
  writeFileSync(dest,JSON.stringify(data));
 }
 console.log('Reused checked-in results from '+saved.sourceCommit.slice(0,7)+'; zero simulations.');
}
if(regenerate){
 if(save&&process.env.CA_REPORT_WORLD_MODEL&&process.env.CA_REPORT_WORLD_MODEL!=='fixed_scope')throw Error('Only current fixed-scope experiments can be saved.');
// Run exactly the same experiment function as the browser worker.
// JSON encodes non-finite values explicitly so failed forecast branches remain failures.
const {defaultJob}=await import('../dist/ui/presets.js');
const {executeExperiment}=await import('../dist/ui/experiment.js');
const job=defaultJob(),rows=[];
executeExperiment(job,row=>rows.push(row));
if(rows.length!==job.runs*job.scenarios.length)throw Error('Incomplete default experiment');
writeFileSync(root+'/default-experiment.json',JSON.stringify({job,rows},(_k,v)=>typeof v==='number'&&!Number.isFinite(v)?{$nonfinite:String(v)}:v));
console.log('Default experiment: '+rows.filter(r=>r.complete).length+'/'+rows.length+' completed');
await import('./release-panic-report.mjs');
await import('./release-panic-audit.mjs');
const reportProvenance={...provenance,worldModel:process.env.CA_REPORT_WORLD_MODEL??'fixed_scope',modelConfiguration:(process.env.CA_REPORT_WORLD_MODEL??'fixed_scope')+', action-dependent decay, risk transfer; strict release except explicitly permissive controls; progress-batched Waterfall (25%), time-based Agile (10 days), and economically triggered CA (repeated expected-expenditure timing); explicit economic controls'};
const auditPath='dist/reports/release-panic-audit.json',audit=JSON.parse(readFileSync(auditPath,'utf8'));
audit.provenance={...reportProvenance,simulations:audit.results.reduce((s,r)=>s+r.attempted,0),reproduction:'https://github.com/daward/dev-model/blob/'+sourceCommit+'/scripts/release-panic-audit.mjs'};
writeFileSync(auditPath,JSON.stringify(audit));

await import('./illusion-of-progress-report.mjs');

await import('./economics-of-listening-report.mjs');

await import('./when-waterfall-wins-report.mjs');
await import('./economics-of-batching-report.mjs');
// Stamp the exact engine and generating revision on every built experiment.
const reports=[['release-panic',d=>audit.provenance.simulations+(d.permissive??[]).reduce((s,r)=>s+r.attempted,0)+(d.mechanism??[]).reduce((s,r)=>s+r.attempted,0)+d.scale.flat().reduce((s,r)=>s+r.attempted,0)+d.qualities.flatMap(q=>q.results.flat()).reduce((s,r)=>s+r.attempted,0)+d.cheaper.flat().reduce((s,r)=>s+r.attempted,0)],['illusion-of-progress',d=>d.runs.length],['economics-of-listening',d=>(d.sweep.flat().length+d.focus.flat(2).length)*d.n],['when-waterfall-wins',d=>d.simulations],['economics-of-batching',d=>d.simulations]];
for(const [name,count] of reports){const p='dist/reports/'+name,d=JSON.parse(readFileSync(p+'.json','utf8'));d.provenance={...reportProvenance,...(name==='economics-of-batching'?{modelConfiguration:'Fixed scope; strict release; identical Agile work organization and Senior build/review/resolution capabilities; neutral examination priority; mandatory one-examination scheduled checkpoints; staged cost and effectiveness sweeps; independently selected schedules and validation runs'}:{}),simulations:count(d),reproduction:'https://github.com/daward/dev-model/blob/'+sourceCommit+'/scripts/'+name+'-report.mjs'};writeFileSync(p+'.json',JSON.stringify(d));}

 if(save)for(const name of results){
  const path=(name==='default-experiment'?root:'dist/reports')+'/'+name+'.json';
  writeFileSync(path,JSON.stringify(compactResult(name,JSON.parse(readFileSync(path,'utf8')))));
 }
 if(save){
  mkdirSync(resultDir,{recursive:true});const files={};
  for(const name of results){
   const path=resultDir+'/'+name+'.json';
   const data=JSON.parse(readFileSync((name==='default-experiment'?root:'dist/reports')+'/'+name+'.json','utf8'));
   writeFileSync(path,JSON.stringify(packResult(data)));
   files[name+'.json']=digest(path);
  }
  writeFileSync(resultDir+'/manifest.json',JSON.stringify({modelVersion,sourceCommit,engineHash:provenance.engineHash,files},null,2)+'\n');
 }
}
writeFileSync('dist/playground.html',html);
writeFileSync('dist/index.html',stamp(readFileSync('ui/home.html','utf8').replace('./style.css','./assets/'+version+'/style.css')));
copyFileSync('ui/style.css','dist/style.css');


mkdirSync('dist/reports',{recursive:true});
cpSync('ui/reports','dist/reports',{recursive:true});
const reportIndexSource=JSON.parse(readFileSync('dist/reports/economics-of-batching.json','utf8')).provenance;
writeFileSync('dist/reports/index.html',readFileSync('ui/reports/index.html','utf8').replaceAll('__MODEL_VERSION__','v'+reportIndexSource.modelVersion).replaceAll('__SOURCE_COMMIT__',reportIndexSource.sourceCommit).replaceAll('__GENERATED_DATE__',reportIndexSource.generatedAt.slice(0,10)));
// Keep the original generation date and source revision on reused experiments.
for(const name of results.filter(n=>n!=='default-experiment'&&n!=='release-panic-audit')){
 const d=JSON.parse(readFileSync('dist/reports/'+name+'.json','utf8'));
 const p=d.provenance;
 const viewer={'release-panic':'viewer.js','illusion-of-progress':'progress-viewer.js','economics-of-listening':'listening-viewer.js','when-waterfall-wins':'waterfall-viewer.js','economics-of-batching':'batching-viewer.js'}[name];
 const js='dist/reports/'+viewer;
 writeFileSync(js,readFileSync(js,'utf8').replaceAll('https://github.com/daward/dev-model/blob/main/scripts/','https://github.com/daward/dev-model/blob/'+p.sourceCommit+'/scripts/'));
 const footer='<footer class="report-provenance">Model v'+p.modelVersion+' · '+(name==='economics-of-listening'?'On-demand detection':'Scheduled and on-demand detection')+' · '+(['release-panic','when-waterfall-wins'].includes(name)?'Strict release and permissive controls':'Strict release')+' · '+p.simulations+' simulations · Generated '+p.generatedAt.slice(0,10)+' UTC · <a href="https://github.com/daward/dev-model/commit/'+p.sourceCommit+'">Source '+p.sourceCommit.slice(0,7)+'</a> · <a href="'+p.reproduction+'">Reproduce</a></footer>';
 const html='dist/reports/'+name+'.html';writeFileSync(html,readFileSync(html,'utf8').replace('</main>',footer+'</main>'));
}


