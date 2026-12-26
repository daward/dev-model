// Run report validation outside the assistant context. Child stdout/stderr go
// directly to disk; only a bounded summary is printed. No implicit regeneration.
import {spawnSync} from 'node:child_process';
import {mkdirSync,openSync,closeSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';

const args=process.argv.slice(2);
if(args.some(a=>!['--refresh','--built'].includes(a))||(args.includes('--refresh')&&args.includes('--built')))
 throw Error('Usage: npm run validate:reports [-- --refresh | --built]');
const dir=process.env.CA_VALIDATION_DIR??'.validation/reports';
mkdirSync(dir,{recursive:true});
const stages=[];
function run(name,command,argv,{test=false}={}){
 const file=join(dir,name+'.log'),fd=openSync(file,'w'),started=Date.now();
 let result;
 try{ result=spawnSync(command,argv,{stdio:['ignore',fd,fd],env:process.env,shell:process.platform==='win32'&&command==='npm'}); }
 finally{closeSync(fd);}
 const log=readFileSync(file,'utf8');
 const counts=Object.fromEntries([...log.matchAll(/^# (tests|pass|fail|skipped) (\d+)$/gm)].map(m=>[m[1],Number(m[2])]));
 const failures=test?log.split('\n').filter(l=>/^not ok \d+ - |^  (error:|code:)/.test(l)).slice(0,12).map(l=>l.trim().slice(0,240)):
  log.split('\n').filter(l=>/Error:|error TS\d+:|npm error/.test(l)).slice(0,5).map(l=>l.trim().slice(0,240));
 const stage={name,ok:result.status===0,exitCode:result.status,elapsedSeconds:Math.round((Date.now()-started)/1000),...counts,failures,log:file};
 if(result.error||result.signal)stage.failures.push(String(result.error??result.signal).slice(0,240));
 stages.push(stage);
 console.log(name+': '+(stage.ok?'PASS':'FAIL')+(counts.tests!=null?' ('+counts.pass+'/'+counts.tests+' tests)':'')+' · '+stage.elapsedSeconds+'s');
 for(const failure of stage.failures)console.log('  '+failure);
 return stage.ok;
}

const built=args.includes('--built'),refresh=args.includes('--refresh');
const ready=built||run(refresh?'refresh':'build','npm',['run',refresh?'validate:full':'build']);
if(ready&&!refresh){
 run('claims',process.execPath,['--test','--test-reporter=tap','tests/report-claims.test.mjs'],{test:true});
 run('storage-and-presentation',process.execPath,['--test','--test-reporter=tap','tests/report-storage.test.mjs','tests/saved-results.test.mjs','tests/batching-presentation.test.mjs','tests/report-swipe.test.mjs'],{test:true});
}
const ok=ready&&stages.every(s=>s.ok),summary={ok,mode:refresh?'refresh':built?'existing build':'cached',stages};
writeFileSync(join(dir,'summary.json'),JSON.stringify(summary,null,2)+'\n');
const markdown=['## Report validation: '+(ok?'PASS':'FAIL'),'','Mode: '+summary.mode,'',...stages.map(s=>'- '+s.name+': '+(s.ok?'PASS':'FAIL')+(s.tests!=null?' ('+s.pass+'/'+s.tests+')':'')+' · '+s.elapsedSeconds+'s'+(s.failures.length?'\n'+s.failures.map(f=>'  - '+f.replaceAll('\n',' ')).join('\n'):'')),'','Detailed logs are retained as an artifact.',''].join('\n');
writeFileSync(join(dir,'summary.md'),markdown);
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,markdown);
console.log('Detailed logs and summary: '+dir);
process.exitCode=ok?0:1;
