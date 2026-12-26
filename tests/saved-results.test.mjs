import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {engineHash} from '../scripts/engine-provenance.mjs';
import {isDeepStrictEqual} from 'node:util';
import {unpackResult} from '../scripts/compact-report-results.mjs';
import {reportTitles} from '../ui/reports/report-titles.js';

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
   assert.ok(html.includes('Experiment source '+m.sourceCommit.slice(0,7)));
   assert.ok(html.includes('Website revision '));
   assert.ok(html.includes(data.provenance.generatedAt.slice(0,10)));
  }
 }
});


test('presentation links and slide counts use current site and experiment metadata',()=>{
 const m=json('report-results/manifest.json');
 const home=readFileSync('dist/index.html','utf8'), index=readFileSync('dist/reports/index.html','utf8');
 for(const html of [home,index]){
  assert.ok(html.includes(m.sourceCommit+'">Experiment revision'));
  assert.ok(html.includes('">Website revision'));
  assert.ok(html.includes('Reports generated '+json('dist/reports/economics-of-batching.json').provenance.generatedAt.slice(0,10)));
 }
 for(const [i,titles] of Object.values(reportTitles).entries())assert.ok(index.includes('REPORT 0'+(i+1)+' · '+titles.length+' SLIDES'));
 assert.match(readFileSync('dist/playground/index.html','utf8'),/location\.replace\('\.\.\/playground\.html'\+location\.search\+location\.hash\)/);
 assert.ok(readFileSync('dist/playground.html','utf8').includes('/docs/MODEL-v26.md'));
});
