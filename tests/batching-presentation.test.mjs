import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {reportTitles} from '../ui/reports/report-titles.js';
import {vocabulary,reportFrame,storyFocal,storyQuestion,storyMethod,reportTabs} from '../ui/reports/comparison-layout.js';

// Use existing report data; no simulations run. The browser smoke test
// additionally checks actual label geometry and vocabulary interactions.
const fixture=JSON.parse(readFileSync(process.env.CA_BATCHING_DATA??new URL('../dist/reports/economics-of-batching.json',import.meta.url),'utf8'));
const source=readFileSync(new URL('../ui/reports/batching-viewer.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
async function renderer(width){
 const root={clientWidth:width,innerHTML:'',addEventListener(){},querySelector(){return null;}};
 const ctx=vm.createContext({reportTitles,document:{querySelector:()=>root},location:{hash:''},window:{addEventListener(){}},ResizeObserver:class{observe(){}},fetch:async()=>({ok:true,json:async()=>fixture}),installReportSwipe(){},decorateVocabulary(){},evidenceLayout:s=>s,reportFrame,storyFocal,storyQuestion,storyMethod,reportTabs});
 await vm.runInContext('(async()=>{'+source+'\nglobalThis.draw=(p,f)=>{page=p;family=f;render();};})()',ctx);
 return (p,f='progress')=>{ctx.draw(p,f);return root.innerHTML;};
}
const attr=(markup,name)=>[...markup.matchAll(new RegExp(name+'="([^"]+)"','g'))].map(m=>Number(m[1]));
for(const width of [370,1100])test('batching presentation contract at width '+width,async()=>{
 const draw=await renderer(width);
 const stages=[...fixture.stages].sort((a,b)=>a.cost-b.cost||a.rate-b.rate);
 for(const f of ['progress','time'])for(const p of [1,2,3,4,5,6]){
  const resolved=p===1?'progress':p===2?'time':f,html=draw(p,f);
  assert.match(html,/<header class="story-hero"><div class="story-heading"><button id="prev"[^>]*>[^<]*<\/button><h1>/);
  assert.match(html,/<header class="story-hero">[\s\S]*?<strong class="story-number">[^<]+<\/strong>[\s\S]*?<\/header>/);
  if(p===4)assert.doesNotMatch(html,/class="story-takeaway"/);else assert.match(html,/class="story-takeaway"/);
  assert.match(html,/class="story-disclosures"/);
  assert.match(html,/<div class="story-question">/);
  assert.match(html,/<figcaption class="chart-title">[^<]+<\/figcaption>/);
  assert.match(html,/<text class="chart-y-title"[^>]*transform="rotate\(-90 [^"]+"[^>]*>[^<]+<\/text>/);
  assert.match(html,/<\/svg><div class="chart-axis-title chart-x-title">[^<]+<\/div>/);
  assert.match(html,/<div class="chart-legend-title">[^<]+<\/div>/);
  if(p<=4){
   assert.match(html,/Fixed setup effort per detection session/);
   if(resolved==='time')assert.match(html,/Scheduled interval between detection sessions \(elapsed days\)/);
   const intervals=[...fixture.families[resolved]].sort((a,b)=>a-b);
   assert.deepEqual(attr(html,'data-x-value'),intervals);
   assert.match(html,/logarithmic scale/);
   const first=[0,0,0,0,2][p];
   const rows=intervals.map(v=>fixture.stages[first].byFamily[resolved].validation.find(r=>r.interval===v));
   const points=[...html.matchAll(/<circle[^>]*><title>[^<]*: ([\d.]+)<\/title>/g)].map(m=>Number(m[1]));
   assert.deepEqual(points.slice(0,intervals.length),rows.map(r=>Number(r.adjusted.toFixed(1))));
  }else{
   assert.deepEqual(attr(html,'data-stage-cost'),stages.map(s=>s.cost));
   if(p===6){const points=[...html.matchAll(/<circle[^>]*><title>[^<]*: ([\d.]+)<\/title>/g)].map(m=>Number(m[1]));assert.deepEqual(points,stages.map(s=>Number(s.economic.meanGap.toFixed(1))));}
  }
  if(p===4||p===5)assert.match(html,/Y-axis starts at 300/);
  assert.doesNotMatch(html,/NaN|Infinity|undefined/);
  assert.doesNotMatch(html,/\bPD\b/);
  assert.doesNotMatch(html,/\bexamin(?:ation|ations|e|es|ing)\b/i);
  if(p===4)assert.match(html,/class="story-number">[\d.]+<\/strong><div><strong>[^<]+\(person-days\)/);
  if(p===5){assert.match(html,/class="story-comparison-unit">Total work \(person-days\)/);assert.match(html,/class="story-comparison-baseline"/);assert.match(html,/person-days less work/);assert.equal((html.match(/stroke-width="3"><title>/g)||[]).length,2);}
 }
 assert.match(draw(2),/When detection is scheduled every 40 days, the project requires an average of/);
 assert.match(draw(0),/<details class="story-method"><summary>Experiment methodology<\/summary>/);
 assert.match(draw(7),/<h1>What did we learn\?<\/h1>/);
 assert.match(draw(7),/Batching is rational when detection is expensive/);
});


test('glossary includes only domain terminology and a consolidated confidence entry',()=>{
 const titles=vocabulary.map(row=>row[0]);
 assert.equal(titles.length,22);
 assert.deepEqual(titles.filter(t=>/confidence/i.test(t)),['Confidence decay','Confidence']);
 for(const t of ['Person-days','Existing work','Future work','Team capacity','Median','Matched seeds','Paired interval','Percentile range','Conditional on delivery'])assert.ok(!titles.includes(t));
 assert.ok(!vocabulary.flatMap(row=>row[1]).includes('implementation milestone'));
 const confidence=vocabulary.find(row=>row[0]==='Confidence');
 for(const term of ['existing what','existing how','future what','future how'])assert.ok(confidence[1].includes(term)&&confidence[2].includes(term));
});


test('alignment needs include implementation and are not synonymous with known questions',()=>{
 const need=vocabulary.find(row=>row[0]==='Alignment need');
 assert.match(need[2],/writing code/);
 assert.match(need[2],/fixing a bug/);
 assert.match(need[2],/known implementation work separately from known questions/);
 assert.ok(!need[1].includes('open questions'));
 const resolution=vocabulary.find(row=>row[0]==='Resolution');
 assert.match(resolution[2],/accounted for as building/);
});
