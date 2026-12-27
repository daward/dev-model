import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import vm from 'node:vm';
import {isDeepStrictEqual} from 'node:util';
import {pairedDifference} from '../scripts/paired-statistics.mjs';
import * as layout from '../ui/reports/comparison-layout.js';
import {reportTitles} from '../ui/reports/report-titles.js';
import {effectivenessEvidence} from '../ui/reports/detection-effectiveness.js';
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
  const d=fixtures[f];assert.ok(isDeepStrictEqual(compactResult(f.replace(/\.json$/,''),d),d),'noncanonical storage: '+f);
  assert.ok(isDeepStrictEqual(unpackResult(JSON.parse(JSON.stringify(packResult(d)))),d),'codec mismatch: '+f);
  if(d.provenance){const source=manifest.sources?.[f.replace(/\.json$/,'')]??manifest;assert.equal(d.provenance.modelVersion,source.modelVersion);assert.equal(d.provenance.sourceCommit,source.sourceCommit);}
  if(rawDir)assert.ok(isDeepStrictEqual(compactResult(f.replace(/\.json$/,''),read(rawDir,f)),d),'migration mismatch: '+f);
 }
});
async function viewer(file,width,data){
 const source=readFileSync(new URL('../ui/reports/'+file,import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
 const root={clientWidth:width,innerHTML:'',textContent:'',addEventListener(){},querySelector(s){return s==='.report-slide'?{scrollTop:0}:null;}};
 const ctx=vm.createContext({...layout,reportTitles,effectivenessEvidence,document:{querySelector:()=>root},location:{hash:''},window:{addEventListener(){}},ResizeObserver:class{observe(){}},fetch:async url=>({ok:true,json:async()=>data[url.replace('./','')]}),installReportSwipe(){},decorateVocabulary(){},updateComparison(){return false;},evidenceLayout:s=>s});
 await vm.runInContext('(async()=>{'+source+'\nglobalThis.draw=(p)=>{page=p;render();};globalThis.pages=titles.length;})()',ctx);
 assert.equal(root.textContent,'',file);
 return Array.from({length:ctx.pages},(_,p)=>{ctx.draw(p);return root.innerHTML;});
}
for(const width of [370,1100])test('compact data renders every report slide at '+width,async()=>{
 const raw=rawDir?Object.fromEntries(Object.keys(manifest.files).map(f=>[f,read(rawDir,f)])):null;
 for(const file of ['viewer.js','progress-viewer.js','listening-viewer.js','waterfall-viewer.js','batching-viewer.js']){
  const slides=await viewer(file,width,fixtures);
  for(const [i,slide] of slides.entries())assert.ok(slide.length>0&&!/NaN|undefined/.test(slide),'invalid slide: '+file+' '+i);
  if(file==='listening-viewer.js'){
   const questions=slides.map(slide=>slide.match(/<h1>([^<]+)<\/h1>/)?.[1]);
   for(const [i,slide] of slides.entries()){
    if(i>0)assert.match(questions[i],/\?$/);
    const next=slide.match(/class="story-question"><strong>([^<]+)<\/strong>/)?.[1];
    assert.equal(next,questions[i+1],'inquiry must lead to the next slide');
   }
   const d=fixtures['economics-of-listening.json'],baseline=d.sweep[0].find(r=>r.existing===1);
   const points=[...slides[1].matchAll(/<title>([\d.]+)% additional expenditure;/g)].map(m=>Number(m[1]));
   assert.deepEqual(points,d.sweep[0].map(r=>Number((100*(r.effort-baseline.effort)/baseline.effort).toFixed(1))));
   const barValues=slide=>[...slide.matchAll(/class="mobile-bar-heading"><strong>[^<]+<\/strong><span>([^<]+)<\/span>/g)].map(m=>m[1]);
   assert.deepEqual(barValues(slides[4]),d.focus.map(g=>(100*(g[0][1].effort-g[1][1].effort)/g[0][1].effort).toFixed(0)+'%'));
   assert.deepEqual(barValues(slides[5]),['10–12%','19%','1.8–2.0%']);

  }
  if(raw)assert.ok(isDeepStrictEqual(slides,await viewer(file,width,raw)),'render mismatch: '+file);
 }
});

test('paired comparison evidence is retained without redundant telemetry',()=>{
 const audit=fixtures['release-panic-audit.json'];
 const byName=(d,n)=>d.results.find(r=>r.name===n).runs;
 const metrics=[['Agile','Economic Agile',r=>r.effort+r.qa],['Economic Agile','CA',r=>r.panic]];
 for(const [a,b,measure] of metrics){
  const difference=pairedDifference(byName(audit,a),byName(audit,b),measure);
  assert.ok(difference.n>1);
  if(rawDir){const original=read(rawDir,'release-panic-audit.json');assert.ok(isDeepStrictEqual(difference,pairedDifference(byName(original,a),byName(original,b),measure)));}
 }
 const batching=fixtures['economics-of-batching.json'];
 for(const stage of batching.stages)for(const [family,g] of Object.entries(stage.byFamily)){
  const pair=pairedDifference(g.validation.find(r=>r.interval===g.selectedInterval).runs,stage.economic.runs,r=>r.adjusted);
  assert.ok(pair.n>1);
  if(rawDir){const original=read(rawDir,'economics-of-batching.json').stages.find(s=>s.cost===stage.cost&&s.rate===stage.rate);assert.ok(isDeepStrictEqual(pair,pairedDifference(original.byFamily[family].selected.runs,original.economic.runs,r=>r.adjusted)));}
 }
});
