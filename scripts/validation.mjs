// Tiered report validation. All verbose work is file-backed.
import {spawnSync,execFileSync} from 'node:child_process';
import {mkdirSync,openSync,closeSync,readFileSync,writeFileSync,existsSync,appendFileSync,cpSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {readEvidence,evidenceSummary,inputFingerprint,cleanInputs,writeEvidence,sha,names} from './report-evidence.mjs';
import {generate,identity,cacheDir,reportNames,members} from './report-generation.mjs';

const [tier,...args]=process.argv.slice(2),start=Date.now(),root='.validation',logs=join(root,'logs',new Date().toISOString().replaceAll(':','-'));
mkdirSync(logs,{recursive:true});
const stages=[],summary={tier,status:'PASS',simulationsRun:0,simulationsCached:0,stages,logs,notes:[],deltas:[]};
const historical=args.includes('--historical');
const baselinePath='report-results/claim-baseline.json';
const baseline=existsSync(baselinePath)?JSON.parse(readFileSync(baselinePath,'utf8')):null;
const testPaths=['tests/report-claims.test.mjs','scripts/report-evidence.mjs','scripts/compact-report-results.mjs','scripts/report-generation.mjs','scripts/validation.mjs','scripts/generate-report.mjs','tests/report-storage.test.mjs','tests/validation-tooling.test.mjs'];
const validationHash=()=>sha([...testPaths,baselinePath].filter(existsSync).map(p=>sha(readFileSync(p))).join(':'));
const holdouts=r=>r.lines.reduce((n,l)=>n+Number(l.match(/Independent holdout simulations: (\d+)/)?.[1]??0),0);
function command(name,cmd,argv,env={},test=false){
 const file=join(logs,name+'.log'),fd=openSync(file,'w'),t=Date.now();
 let r;try{r=spawnSync(cmd,argv,{stdio:['ignore',fd,fd],env:{...process.env,...env},shell:process.platform==='win32'&&cmd==='npm'});}finally{closeSync(fd);}
 const lines=readFileSync(file,'utf8').split('\n'),count=Object.fromEntries(lines.map(l=>l.match(/^# (tests|pass|fail|skipped) (\d+)$/)).filter(Boolean).map(m=>[m[1],+m[2]]));
 const failures=lines.map((l,i)=>({l,i})).filter(({l})=>/^(not ok \d+ - |  error:|FAIL )|Error:|error TS\d+:/.test(l)).slice(0,8).map(({l,i})=>({line:i+1,message:l.trim().slice(0,220)}));
 const stage={name,ok:r.status===0,seconds:Math.round((Date.now()-t)/1000),...count,failures,log:file};stages.push(stage);
 if(!stage.ok)summary.status='FAIL';
 return {ok:stage.ok,lines};
}
const node=(name,argv,env={},test=false)=>command(name,process.execPath,argv,env,test);
const tests=(name,files,env={})=>node(name,['--test','--test-reporter=tap',...files],env,true);
const compile=()=>command('compile','npm',['exec','--','tsc']).ok;
function compare(current){
 if(!baseline)return;
 const flatten=(x,p='',out={})=>{if(typeof x==='number'&&Number.isFinite(x))out[p]=x;else if(x&&typeof x==='object')for(const [k,v] of Object.entries(x))flatten(v,p?p+'.'+k:k,out);return out;};
 const before=flatten(Object.fromEntries(Object.entries(baseline.reports).map(([k,v])=>[k,{metrics:v.metrics,coverage:v.coverage}]))),after=flatten(Object.fromEntries(Object.entries(current.reports).map(([k,v])=>[k,{metrics:v.metrics,coverage:v.coverage}])));
 const changes=Object.entries(after).filter(([k,v])=>Number.isFinite(before[k])&&Math.abs(v-before[k])>1e-7).map(([metric,now])=>({metric,before:before[metric],now,delta:now-before[metric]}));
 changes.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));summary.deltas=changes.slice(0,12);
 writeFileSync(join(logs,'all-deltas.json'),JSON.stringify(changes,null,2));
 const drops=changes.filter(x=>/\.(completed|delivered|completeGridCells)$/.test(x.metric)&&x.delta<0);
 if(drops.length){summary.status='FAIL';summary.notes.push('Completion decreased in '+drops.length+' baseline metrics; see all-deltas.json.');}
 writeFileSync(join(logs,'claim-summary.json'),JSON.stringify(current,null,2));
}
function readSaved(current=true){return readEvidence('report-results',{current});}
function fastPlan(){
 const i=args.indexOf('--base'),base=i>=0?args[i+1]:'origin/main';
 let files=[];
 try{files=[...new Set([...execFileSync('git',['diff','--name-only',base,'--'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().split('\n'),...execFileSync('git',['ls-files','--others','--exclude-standard'],{encoding:'utf8'}).trim().split('\n')])].filter(Boolean);}
 catch{summary.notes.push('Base unavailable: conservatively run all sentinels.');files=['model/engine.ts'];}
 const behavior=new Set(),reports=new Set();let presentation=false;
 const add=(t,r)=>{t.forEach(x=>behavior.add('tests/'+x));r.forEach(x=>reports.add(x));};
 const allTests=['model.test.mjs','model-confidence.test.mjs','model-scheduling.test.mjs','model-review.test.mjs','model-acceptance.test.mjs','model-detection-loop.test.mjs','model-forecast.test.mjs','model-configuration.test.mjs'];
 for(const f of files){
  if(f==='model/economics.ts')add(['model-confidence.test.mjs','model-detection-loop.test.mjs'],['economics-of-listening','economics-of-batching','release-panic']);
  else if(f==='model/timing.ts')add(['timing-analytic.test.mjs','model-detection-loop.test.mjs'],['economics-of-batching','economics-of-listening','when-waterfall-wins']);
  else if(f==='model/acceptance.ts')add(['model-acceptance.test.mjs'],['release-panic','economics-of-listening','economics-of-batching','when-waterfall-wins']);
  else if(f==='model/forecast.ts')add(['model-forecast.test.mjs'],['illusion-of-progress','default']);
  else if(f==='model/result.ts')add(['model.test.mjs'],['release-panic','when-waterfall-wins']);
  else if(f==='model.ts'||f.startsWith('model/')||/ui\/(presets|configuration|experiment|activity|forecast-charts)\.ts/.test(f)||['package-lock.json','tsconfig.json'].includes(f))add(allTests,['all']);
  else if(/^scripts\/(release-panic-report|release-panic-audit|illusion-of-progress-report|economics-of-listening-report|when-waterfall-wins-report|economics-of-batching-report|report-configuration|listening-experiment|paired-statistics)\.mjs$/.test(f)){const n=f.split('/').at(-1).replace(/-report\.mjs$|\.mjs$/,'');add([],[n==='release-panic-audit'?'release-panic':reportNames.includes(n)?n:'all']);summary.notes.push('Report-script or configuration inputs changed; pinned sentinels may not reflect the new experiment. Run the affected report in full.');}
  else if(f.startsWith('ui/')||f.startsWith('report-results/')||/compact-report-results|report-evidence|report-generation|validation\.mjs|generate-report\.mjs|build\.mjs/.test(f))presentation=true;
 }
 summary.notes.push('Fast impact: '+files.length+' changed paths; full schedule selection, complete sweeps and independent holdouts deferred.');
 return {behavior:[...behavior],reports:[...reports],presentation};
}
async function main(){
 if(tier==='evidence'){
  const evidence=readSaved(!historical);compare(evidenceSummary(evidence));
  summary.notes.push(historical?'Archived evidence only; current model identity not established.':'Saved evidence identity and manifest verified.');
  if(args.includes('--holdouts')){
   if(historical)throw Error('Independent holdouts require current evidence, not --historical');
   if(compile()){summary.simulationsRun+=holdouts(tests('claims-with-holdouts',['tests/report-claims.test.mjs'],{CA_REPORT_TEST_DIR:'report-results'}));}
  }else{tests('saved-claims',['tests/report-claims.test.mjs'],{CA_REPORT_EVIDENCE_ONLY:'1',CA_REPORT_HISTORICAL:historical?'1':'0',CA_REPORT_TEST_DIR:'report-results'});summary.notes.push('Independent holdouts deferred (zero simulations).');}
  return;
 }
 if(tier==='fast'){
  const plan=fastPlan();readSaved(false); // digest and provenance even when the new engine is intentionally different
  if(plan.behavior.length||plan.reports.length){
   if(!compile())return;
   if(plan.behavior.length)tests('behavior',plan.behavior);
   if(plan.reports.length){
    summary.notes.push('Preset and generator changes require a full affected report; fixed-config sentinel cells do not reselect schedules.');
    const result=node('sentinels',['scripts/report-sentinels.mjs',...plan.reports]);
    summary.sentinelDeltas=result.lines.filter(l=>l.startsWith('DELTA ')).slice(0,20);
    summary.simulationsRun=Number(result.lines.find(l=>l.startsWith('Sentinel simulations:'))?.match(/\d+/)?.[0]??0);
    summary.notes.push('Sentinels use pinned saved configurations and seeds; not a merge gate.');
   }
  }
  if(plan.presentation)tests('storage-and-rendering',['tests/validation-tooling.test.mjs','tests/report-storage.test.mjs','tests/report-swipe.test.mjs']);
  if(!plan.behavior.length&&!plan.reports.length&&!plan.presentation)summary.notes.push('No recognized simulation or presentation change.');
  return;
 }
 if(tier==='presentation'){
  if(!command('build','npm',['run','build']).ok)return;
  tests('storage-and-presentation',['tests/report-storage.test.mjs','tests/saved-results.test.mjs','tests/batching-presentation.test.mjs','tests/report-swipe.test.mjs']);
  return;
 }
 if(!['report','full','refresh'].includes(tier))throw Error('Expected evidence, fast, report, full, refresh or presentation');
 const report=tier==='report'?args[0]:'all';
 if(report!=='all'&&!reportNames.includes(report))throw Error('Unknown report: '+report);
 if(!compile())return;
 const ident=identity(),dir=cacheDir(ident),receipt=join(dir,'validated.json'),candidate=join(dir,'candidate');
 if(tier==='refresh'){
  if(!cleanInputs())throw Error('Commit model and experiment inputs before saving results');
  if(!existsSync(receipt))throw Error('No passing full-validation cache. Run npm run validate:full first.');
  const r=JSON.parse(readFileSync(receipt,'utf8'));
  if(r.key!==ident.key||r.validationHash!==validationHash()||r.manifestHash!==sha(readFileSync(join(candidate,'manifest.json'))))throw Error('Validation cache changed; rerun validate:full (completed generation will be reused).');
  const saved=readEvidence(candidate,{current:false});if(saved.manifest.inputFingerprint!==ident.inputFingerprint)throw Error('Validated inputs changed');
  const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),old=saved.manifest.sourceCommit;
  for(const v of Object.values(saved.data))if(v.provenance){v.provenance.sourceCommit=sourceCommit;v.provenance.reproduction=v.provenance.reproduction.replace(old,sourceCommit);}
  writeEvidence('report-results',saved.data,{modelVersion:ident.modelVersion,engineHash:ident.engineHash,inputFingerprint:ident.inputFingerprint,sourceCommit});
  summary.simulationsCached=r.simulations;
  summary.notes.push('Saved validated report results without simulations. Review claim deltas before updating claim-baseline.json.');
  compare(evidenceSummary(readSaved()));return;
 }
 // Remove any previous receipt before re-running tests; failed validation can
 // never leave an apparently successful receipt for these inputs.
 if(tier==='full'&&existsSync(receipt)){
  const r=JSON.parse(readFileSync(receipt,'utf8'));
  if(r.key===ident.key&&r.validationHash===validationHash()&&existsSync(join(candidate,'manifest.json'))&&r.manifestHash===sha(readFileSync(join(candidate,'manifest.json')))){
   const saved=readEvidence(candidate,{current:false});compare(evidenceSummary(saved,candidate));summary.simulationsCached=r.simulations;summary.notes.push('Reused passing full-validation receipt for identical experiment and claim inputs.');return;
  }
 }
 if(tier==='full')rmSync(receipt,{force:true});
 const generated=await generate(report,ident,logs);
 summary.simulationsRun=generated.simulationsRun;summary.simulationsCached=generated.simulationsCached;
 if(report==='all'||report==='default'){
  const d=generated.data['default-experiment'];
  const completed=d.rows.filter(r=>r.complete).length;
  if(completed!==d.rows.length){summary.status='FAIL';summary.notes.push('Default experiment completed '+completed+'/'+d.rows.length);}
 }
 if(report!=='default'){
  summary.simulationsRun+=holdouts(tests('claims',['tests/report-claims.test.mjs'],{CA_REPORT_TEST_DIR:dir,CA_REPORT_NAME:report==='all'?'':report}));
 }
 if(report==='all'){
  const {modelVersion,sourceCommit,engineHash}=generated.provenance;
  writeEvidence(candidate,generated.data,{modelVersion,sourceCommit,engineHash,inputFingerprint:ident.inputFingerprint});
  compare(evidenceSummary(readEvidence(candidate,{current:false}),candidate));
  tests('storage-and-rendering',['tests/validation-tooling.test.mjs','tests/report-storage.test.mjs'],{CA_REPORT_STORAGE_DIR:candidate});
  // Candidate and its digest are available even on failure, but only passing
  // full validation produces a receipt permitting refresh.
  mkdirSync(join(root,'candidate'),{recursive:true});cpSync(candidate,join(root,'candidate'),{recursive:true});
  if(summary.status==='PASS')writeFileSync(receipt,JSON.stringify({key:ident.key,validationHash:validationHash(),manifestHash:sha(readFileSync(join(candidate,'manifest.json'))),simulations:Object.values(generated.counts).reduce((a,b)=>a+b,0)},null,2));
 }else{
  summary.notes.push('Single report validated; other reports and full release gate deferred.');
  // Compare only generated metrics against the archived baseline, without
  // treating unrelated cached data as freshly validated.
  const old=readSaved(false),combined={...old,data:{...old.data,...generated.data}};
  const s=evidenceSummary(combined);for(const name of Object.keys(s.reports))if(!members(report).includes(name))delete s.reports[name];compare(s);
 }
}
try{await main();}catch(e){summary.status='FAIL';summary.notes.push(String(e.message).slice(0,500));}
summary.seconds=Math.round((Date.now()-start)/1000);
const lines=['## '+tier+' validation: '+summary.status,'Simulations generated: '+summary.simulationsRun+'; reused: '+summary.simulationsCached+' (behavior-test simulations not counted). Runtime: '+summary.seconds+'s.'];
for(const s of stages){lines.push('- '+s.name+': '+(s.ok?'PASS':'FAIL')+(s.tests!=null?' ('+s.pass+'/'+s.tests+' tests, '+(s.skipped??0)+' skipped)':'')+' · '+s.seconds+'s');for(const f of s.failures.slice(0,5))lines.push('  - '+f.message+' ('+s.log+':'+f.line+')');}
for(const change of (summary.sentinelDeltas??[]).slice(0,5))lines.push('- '+change.slice(0,200));
for(const note of summary.notes.slice(0,8))lines.push('- '+note.slice(0,350));
for(const x of summary.deltas.slice(0,8))lines.push('- Δ '+x.metric+': '+x.before.toFixed(2)+' → '+x.now.toFixed(2));
lines.push('Next: '+(summary.status==='FAIL'?'Inspect named failure; do not refresh or deploy.':tier==='full'?'npm run refresh:reports':tier==='fast'?'npm run validate:report -- <name> or validate:full':tier==='report'?'npm run validate:full':'Review summary before proceeding.'));
lines.push('Logs: '+logs);
const md=lines.slice(0,58).join('\n')+'\n';
writeFileSync(join(root,'summary.json'),JSON.stringify(summary,null,2)+'\n');writeFileSync(join(root,'summary.md'),md);writeFileSync(join(logs,'summary.md'),md);
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);console.log(md);process.exitCode=summary.status==='PASS'?0:1;
