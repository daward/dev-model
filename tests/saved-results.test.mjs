import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {engineHash} from '../scripts/engine-provenance.mjs';
import {isDeepStrictEqual} from 'node:util';
import {unpackResult} from '../scripts/compact-report-results.mjs';

const json=p=>JSON.parse(readFileSync(p,'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
test('presentation build retains every saved experiment and generating revision',()=>{
 const m=json('report-results/manifest.json');
 assert.equal(m.engineHash,engineHash());
 const page=readFileSync('dist/playground.html','utf8');
 const asset=page.match(/assets\/[a-f0-9]+\/ui\/main\.js/)[0].replace('/ui/main.js','');
 for(const [name,hash] of Object.entries(m.files)){
  const saved=readFileSync('report-results/'+name);
  const built=readFileSync((name==='default-experiment.json'?'dist/'+asset:'dist/reports')+'/'+name);
  assert.equal(sha(saved),hash);
  assert.ok(isDeepStrictEqual(JSON.parse(built),unpackResult(JSON.parse(saved))),'build changed saved result '+name);
  if(name!=='default-experiment.json'&&name!=='release-panic-audit.json'){
   const data=unpackResult(JSON.parse(saved)),html=readFileSync('dist/reports/'+name.replace('.json','.html'),'utf8');
   assert.ok(html.includes('Source '+m.sourceCommit.slice(0,7)));
   assert.ok(html.includes(data.provenance.generatedAt.slice(0,10)));
  }
 }
});

