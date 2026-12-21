import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, cpSync, rmSync } from 'node:fs';
import {execFileSync} from 'node:child_process';
import { createHash } from 'node:crypto';
mkdirSync('dist', { recursive: true });
const hash=createHash('sha256');
const inputs=['dist/model.js',...readdirSync('dist/ui',{recursive:true}).filter(f=>f.endsWith('.js')).sort().map(f=>'dist/ui/'+f),'ui/index.html','ui/style.css'];
for(const f of inputs)hash.update(f).update(readFileSync(f));
const version=hash.digest('hex').slice(0,16);
const root='dist/assets/'+version;
rmSync('dist/assets',{recursive:true,force:true});
mkdirSync(root,{recursive:true});
copyFileSync('dist/model.js',root+'/model.js');
cpSync('dist/ui',root+'/ui',{recursive:true});
copyFileSync('ui/style.css',root+'/style.css');
const modelVersion=JSON.parse(readFileSync('package.json','utf8')).version;
const sourceCommit=process.env.GITHUB_SHA||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const provenance={modelVersion,sourceCommit,engineHash:createHash('sha256').update(readFileSync('dist/model.js')).digest('hex'),generatedAt:new Date().toISOString()};
const stamp=s=>s.replaceAll('__MODEL_VERSION__','v'+modelVersion).replaceAll('__SOURCE_COMMIT__',sourceCommit).replaceAll('__GENERATED_DATE__',provenance.generatedAt.slice(0,10));
const html=readFileSync('ui/index.html','utf8').replace(/\.\/ui\/main\.js(?:\?[^"]*)?/,'./assets/'+version+'/ui/main.js').replace('./style.css','./assets/'+version+'/style.css').replaceAll('__MODEL_VERSION__','v'+modelVersion).replaceAll('__SOURCE_COMMIT__',sourceCommit);
// Run exactly the same experiment function as the browser worker.
// JSON encodes non-finite values explicitly so failed forecast branches remain failures.
const {defaultJob}=await import('../dist/ui/presets.js');
const {executeExperiment}=await import('../dist/ui/experiment.js');
const job=defaultJob(),rows=[];
executeExperiment(job,row=>rows.push(row));
if(rows.length!==job.runs*job.scenarios.length)throw Error('Incomplete default experiment');
writeFileSync(root+'/default-experiment.json',JSON.stringify({job,rows},(_k,v)=>typeof v==='number'&&!Number.isFinite(v)?{$nonfinite:String(v)}:v));
console.log('Default experiment: '+rows.filter(r=>r.complete).length+'/'+rows.length+' completed');
writeFileSync('dist/playground.html',html);
writeFileSync('dist/index.html',stamp(readFileSync('ui/home.html','utf8').replace('./style.css','./assets/'+version+'/style.css')));
copyFileSync('ui/style.css','dist/style.css');

await import('./release-panic-report.mjs');
await import('./release-panic-audit.mjs');
const reportProvenance={...provenance,economicTiming:'repeated',matchedSeeds:'Common seeds, not identical realized question lists',worldModel:process.env.CA_REPORT_WORLD_MODEL??'fixed_scope',modelConfiguration:(process.env.CA_REPORT_WORLD_MODEL??'fixed_scope')+', action-dependent decay, risk transfer; strict release except explicitly permissive controls; progress-batched Waterfall (25%), time-based Agile (10 days), and economically triggered CA (repeated expected-expenditure timing); explicit economic controls'};
const auditPath='dist/reports/release-panic-audit.json',audit=JSON.parse(readFileSync(auditPath,'utf8'));
audit.provenance={...reportProvenance,simulations:audit.results.reduce((s,r)=>s+r.attempted,0),reproduction:'https://github.com/daward/dev-model/blob/'+sourceCommit+'/scripts/release-panic-audit.mjs'};
writeFileSync(auditPath,JSON.stringify(audit));

await import('./illusion-of-progress-report.mjs');

await import('./economics-of-listening-report.mjs');

await import('./when-waterfall-wins-report.mjs');
await import('./economics-of-batching-report.mjs');
writeFileSync('dist/reports/index.html',stamp(readFileSync('ui/reports/index.html','utf8')));
// The in-slide reproduction links must address the exact code that was run.
for(const name of ['viewer.js','progress-viewer.js','listening-viewer.js','waterfall-viewer.js','batching-viewer.js']){
 const p='dist/reports/'+name;
 writeFileSync(p,readFileSync(p,'utf8').replaceAll('https://github.com/daward/dev-model/blob/main/scripts/','https://github.com/daward/dev-model/blob/'+sourceCommit+'/scripts/'));
}

// Stamp the exact engine and generating revision on every built experiment.
const reports=[['release-panic',d=>audit.provenance.simulations+(d.permissive??[]).reduce((s,r)=>s+r.attempted,0)+(d.mechanism??[]).reduce((s,r)=>s+r.attempted,0)+d.scale.flat().reduce((s,r)=>s+r.attempted,0)+d.qualities.flatMap(q=>q.results.flat()).reduce((s,r)=>s+r.attempted,0)+d.cheaper.flat().reduce((s,r)=>s+r.attempted,0)],['illusion-of-progress',d=>d.runs.length],['economics-of-listening',d=>(d.sweep.flat().length+d.focus.flat(2).length)*d.n],['when-waterfall-wins',d=>d.simulations],['economics-of-batching',d=>d.simulations]];
for(const [name,count] of reports){const p='dist/reports/'+name,d=JSON.parse(readFileSync(p+'.json','utf8'));d.provenance={...reportProvenance,...(name==='economics-of-batching'?{modelConfiguration:'Fixed scope; strict release; identical Agile work organization and Senior build/review/resolution capabilities; economic timing: repeated; neutral examination priority; mandatory one-examination scheduled checkpoints; staged cost and effectiveness sweeps; independently selected schedules and validation runs'}:{}),simulations:count(d),reproduction:'https://github.com/daward/dev-model/blob/'+sourceCommit+'/scripts/'+name+'-report.mjs'};writeFileSync(p+'.json',JSON.stringify(d));const footer='<footer class="report-provenance">Model v'+modelVersion+' · '+(name==='economics-of-listening'?'Economic examination (repeated timing)':'Scheduled and economic examination (repeated timing)')+' · '+(['release-panic','when-waterfall-wins'].includes(name)?'Strict release and permissive controls':'Strict release')+' · '+count(d)+' simulations · Generated '+provenance.generatedAt.slice(0,10)+' UTC · <a href="https://github.com/daward/dev-model/commit/'+sourceCommit+'">Source '+sourceCommit.slice(0,7)+'</a> · <a href="'+d.provenance.reproduction+'">Reproduce</a></footer>';writeFileSync(p+'.html',readFileSync(p+'.html','utf8').replace('</main>',footer+'</main>'));}
