// Run the candidate as the economic default in an isolated checkout copy.
// The production source and normal dist directory are not modified.
import {execFileSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const scratch=mkdtempSync(join(tmpdir(),'ca-repeated-reports-'));
const env={...process.env,GITHUB_SHA:process.env.GITHUB_SHA||execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()};
function node(args){execFileSync(process.execPath,args,{cwd:scratch,env,stdio:'inherit'});}
try{
 for(const path of ['model.ts','package.json','tsconfig.json','ui','scripts','tests','research','docs'])cpSync(join(root,path),join(scratch,path),{recursive:true});
 symlinkSync(resolve(root,'node_modules'),join(scratch,'node_modules'),'junction');
 node(['node_modules/typescript/bin/tsc']);
 const engine=join(scratch,'dist/model.js'),source=readFileSync(engine,'utf8');
 const entry='export function simulate(p, seed, o = {}) {';
 if(!source.includes(entry))throw Error('Cannot opt in to candidate: simulate signature changed');
 const optIn="\n    if (p.world_model==='fixed_scope' && (p.examination_trigger??'economic')==='economic' && p.decision_policy==='legacy' && !o.timingAnalytic && !o.timingLookahead) o={...o,timingAnalytic:'repeated'};";
 writeFileSync(engine,source.replace(entry,entry+optIn));
 if(process.argv.includes('--compile-only'))node(['--test','tests/timing-analytic.test.mjs']);
 else {
  node(['scripts/build.mjs']);
  node(['--test','tests/report-claims.test.mjs','tests/model.test.mjs','tests/research.test.mjs','tests/timing-analytic.test.mjs']);
 }
}finally{rmSync(scratch,{recursive:true,force:true});}
