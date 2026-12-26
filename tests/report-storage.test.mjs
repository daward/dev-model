import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import vm from 'node:vm';
import * as layout from '../ui/reports/comparison-layout.js';
import {compactResult,packResult,unpackResult} from '../scripts/compact-report-results.mjs';

const dir=process.env.CA_REPORT_STORAGE_DIR??'report-results';
const rawDir=process.env.CA_RAW_REPORT_STORAGE_DIR;
const read=(d,f)=>JSON.parse(readFileSync(join(d,f),'utf8'));
const manifest=read(dir,'manifest.json');
const fixtures=Object.fromEntries(Object.keys(manifest.files).map(f=>[f,unpackResult(read(dir,f))]));
test('storage codec preserves all JSON fields and values',()=>{
 const config={channels:[1,2],value:null};
 const data={rows:Array.from({length:5},(_,i)=>({seed:i,test:i===2?null:i/3,config,link:'https://example.org',reason:'Infinity'})),varying:[{x:1},{x:1,y:null}],config};
 assert.deepEqual(unpackResult(JSON.parse(JSON.stringify(packResult(data)))),data);
 assert.deepEqual(unpackResult(data),data);
});
test('saved evidence retains hashes, provenance, and stable compact representation',()=>{
 for(const [f,hash] of Object.entries(manifest.files)){
  const bytes=readFileSync(join(dir,f));assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,f);
  const d=fixtures[f];assert.deepEqual(compactResult(f.replace(/\.json$/,''),d),d,f);
  assert.deepEqual(unpackResult(JSON.parse(JSON.stringify(packResult(d)))),d,f);
  if(d.provenance){assert.equal(d.provenance.modelVersion,manifest.modelVersion);assert.equal(d.provenance.sourceCommit,manifest.sourceCommit);}
  if(rawDir)assert.deepEqual(compactResult(f.replace(/\.json$/,''),read(rawDir,f)),d,f);
 }
});
async function viewer(file,width,data){
 const source=readFileSync(new URL('../ui/reports/'+file,import.meta.url),'utf8').replace(/^import .*;\n/,'');
 const root={clientWidth:width,innerHTML:'',textContent:'',addEventListener(){},querySelector(s){return s==='.report-slide'?{scrollTop:0}:null;}};
 const ctx=vm.createContext({...layout,document:{querySelector:()=>root},location:{hash:''},window:{addEventListener(){}},ResizeObserver:class{observe(){}},fetch:async url=>({ok:true,json:async()=>data[url.replace('./','')]}),installReportSwipe(){},decorateVocabulary(){},updateComparison(){return false;},evidenceLayout:s=>s});
 await vm.runInContext('(async()=>{'+source+'\nglobalThis.draw=(p)=>{page=p;render();};globalThis.pages=titles.length;})()',ctx);
 assert.equal(root.textContent,'',file);
 return Array.from({length:ctx.pages},(_,p)=>{ctx.draw(p);return root.innerHTML;});
}
if(rawDir)for(const width of [370,1100])test('all report slides render identically with compact data at '+width,async()=>{
 const raw=Object.fromEntries(Object.keys(manifest.files).map(f=>[f,read(rawDir,f)]));
 for(const file of ['viewer.js','progress-viewer.js','listening-viewer.js','waterfall-viewer.js','batching-viewer.js']){
  assert.deepEqual(await viewer(file,width,fixtures),await viewer(file,width,raw),file);
 }
});
