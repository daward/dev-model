// File-backed direct experiment runner; preserves canonical script provenance.
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,openSync,closeSync,existsSync} from 'node:fs';
import {join,basename} from 'node:path';

const [script,...args]=process.argv.slice(2);
if(!script||basename(script)!==script||!/^[a-zA-Z0-9_-]+\.mjs$/.test(script)||!existsSync(join('scripts',script))){
 console.error('Usage: npm run experiment -- <script-name.mjs> [args]');
 process.exit(2);
}
if(script==='quiet-experiment.mjs'){console.error('Cannot invoke the runner recursively.');process.exit(2);}
const start=Date.now(),verbose=process.env.CA_VERBOSE==='1';
let fd,log,result;
try{
 if(!verbose){
  mkdirSync('.validation/logs',{recursive:true});
  log=join(mkdtempSync(join('.validation/logs','experiment-')),script+'.log');
  fd=openSync(log,'w');
 }
 result=spawnSync(process.execPath,[join('scripts',script),...args],{stdio:verbose?'inherit':['ignore',fd,fd],env:process.env});
}finally{if(fd!==undefined)closeSync(fd);}
const ok=result.status===0;
console.log(script+': '+(ok?'PASS':'FAIL')+' · '+Math.round((Date.now()-start)/1000)+'s'+(log?' · '+log:'')+(result.error?' · '+result.error.message.slice(0,160):''));
process.exitCode=ok?0:result.status??1;
