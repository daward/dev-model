import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,cpSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readEvidence,evidenceSummary,sha,inputFingerprint} from '../scripts/report-evidence.mjs';
import {rawCacheValid,members} from '../scripts/report-generation.mjs';

test('saved evidence is independently readable and completion totals are recovered',()=>{
 const dir=process.env.CA_REPORT_STORAGE_DIR??'report-results',evidence=readEvidence(dir,{current:false}),s=evidenceSummary(evidence,dir);
 assert.equal(s.sourceCommit,evidence.manifest.sourceCommit);
 for(const [name,r] of Object.entries(s.reports)){assert.equal(r.hash,evidence.manifest.files[name+'.json']);assert.equal(r.coverage.attempted,r.simulations,name);assert.ok(r.coverage.completed<=r.coverage.attempted);}
 assert.match(inputFingerprint(),/^[a-f0-9]{64}$/);
});
test('evidence corruption is detected and per-report checkpoint is verified',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ca-validation-'));
 try{
  cpSync(process.env.CA_REPORT_STORAGE_DIR??'report-results',dir,{recursive:true});
  const f=join(dir,'illusion-of-progress.json');writeFileSync(f,readFileSync(f,'utf8')+' ');
  assert.throws(()=>readEvidence(dir,{current:false}),/digest: illusion-of-progress/);
  const raw=join(dir,'default-experiment.raw.json');writeFileSync(raw,'{}');
  assert.equal(rawCacheValid(dir,'default-experiment'),false);
  writeFileSync(raw+'.sha256',sha('{}')+'\n');
  assert.equal(rawCacheValid(dir,'default-experiment'),true);
  writeFileSync(raw,'[]');assert.equal(rawCacheValid(dir,'default-experiment'),false);
  assert.deepEqual(members('release-panic'),['release-panic','release-panic-audit']);
  assert.deepEqual(members('economics-of-batching'),['economics-of-batching']);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
