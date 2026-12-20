import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pairedDifference} from '../scripts/paired-statistics.mjs';
import {simulate} from '../dist/model.js';

// These are the qualitative claims printed in the reports, not golden numbers.
// Run on the freshly generated report data, with the published matched seeds.
// A failure requires investigating the model or revising the claim and test
// explicitly; don't retune parameters or thresholds just to keep a report green.
const engineHash=createHash('sha256').update(readFileSync(new URL('../dist/model.js',import.meta.url))).digest('hex');
const read=name=>{const d=JSON.parse(readFileSync(new URL('../dist/reports/'+name+'.json',import.meta.url),'utf8'));assert.equal(d.provenance?.engineHash,engineHash,'regenerate '+name+' against current engine');assert.equal(d.provenance?.worldModel,'fixed_scope','report must use current default world');return d;};
const all=(rows,n)=>{for(const r of rows)assert.equal(r.completed,n,r.name??JSON.stringify([r.cost,r.existing,r.future,r.decay]));};
const spread=(rows,key='effort')=>Math.max(...rows.map(r=>r[key]))-Math.min(...rows.map(r=>r[key]));
const best=(rows,key)=>rows.reduce((a,b)=>b[key]<a[key]?b:a);
const positive=(a,b,measure,msg)=>{const d=pairedDifference(a,b,measure);assert.ok(d.n>1&&d.lo>0,msg+' '+JSON.stringify({n:d.n,mean:d.mean,lo:d.lo,hi:d.hi}));};
test('Release panic: growing Waterfall projects encounter late work; CA has substantially less late work',()=>{
 const d=read('release-panic'),a=read('release-panic-audit');
 for(const g of d.scale)all(g,16);
 for(let i=1;i<d.scale.length;i++)assert.ok(d.scale[i][0].panicDays>d.scale[i-1][0].panicDays,'Waterfall scale');
 assert.ok(d.scale.at(-1)[0].panicDays>d.scale.at(-1)[1].panicDays);
 assert.ok(d.scale.every(g=>g[2].panicDays<Math.min(g[0].panicDays,g[1].panicDays)),'CA has least late work at every size');
 const rows=['Waterfall','Agile','Economic Agile','CA'].map(n=>a.results.find(r=>r.name===n));
 all(rows,a.job.runs);
 const [w,ag,e,c]=rows;
 assert.ok(w.ci<.9&&ag.ci<.9&&c.ci>Math.max(w.ci,ag.ci),'existing confidence at first completion');
 // Economic timing minimizes expenditure, not specifically late work.
 if(e.mean>ag.mean)positive(ag.runs,e.runs,r=>r.effort+r.qa,'cost advantage despite additional late work');
 positive(e.runs,c.runs,r=>r.panic,'improved capabilities with same examination rule');
 const strict=d.scale.find(g=>g[0].size===400)[0],permissive=d.permissive[0];
 assert.ok(permissive.panicDays<strict.panicDays&&permissive.open>0,'permissive release trades unresolved known uncertainty for less panic');
});
test('Illusion of progress: equivalent apparent progress does not imply equivalent remaining work',()=>{
 const d=read('illusion-of-progress');
 for(const group of d.summaries)for(const r of group)assert.equal(r.delivered,d.n,r.scenario);
 const ninety=d.summaries[d.levels.indexOf(90)],hundred=d.summaries[d.levels.indexOf(100)];
 for(const [w,a,c] of [ninety,hundred]){
  assert.ok(w.median>a.median&&a.median>c.median,'remaining expenditure ordering');
  assert.ok(a.p90-a.p10>c.p90-c.p10,'CA has a narrower remaining-effort range');
 }
 assert.ok(hundred[0].median>0&&hundred[1].median>0,'known implementation completion is not release');
 assert.ok(d.examples[d.levels.indexOf(90)][1].remaining>d.examples[d.levels.indexOf(90)][0].remaining);
});
test('Economics of examination: interior minima, cheaper examination reduces the cost of choosing priorities',()=>{
 const d=read('economics-of-listening');all([...d.sweep.flat(),...d.focus.flat(2)],d.n);
 for(const g of d.sweep)for(const metric of ['effort','adjusted']){
  const m=best(g,metric);
  assert.ok(m!==g[0]&&m!==g.at(-1),'interior minimum, fixed cost '+m.cost+' '+metric);
 }
 for(let i=0;i<d.priorities.length;i++)assert.ok(d.sweep[0][i].effort>d.sweep.at(-1)[i].effort,'cheaper examination lowers tested mean');
 const normal=d.focus[d.decays.indexOf(.025)];
 assert.ok(spread(normal[0])>spread(normal[1]),'priority choice matters less when examination is cheap');
 const savings=d.focus.map(g=>g[0][1].effort-g[1][1].effort);
 assert.ok(savings.every(x=>x>0)&&savings.at(-1)>savings[0]&&savings.at(-1)>savings[1],'cheaper examination saves most in volatile setting');
 // The historical claim that the tested optimum shifts from 2x to .25x is
 // not supported by fixed scope; there is no prescribed optimal priority.
});
test('When Waterfall wins: a credible strict-release cost advantage exists; permissive release is a different outcome',()=>{
 const d=read('when-waterfall-wins');
 const wins=d.grid.flat().filter(p=>p.results.every(r=>r.completed===d.n)&&p.paired.adjusted.hi!=null&&p.paired.adjusted.hi<0);
 assert.ok(wins.length>0,'no scheduled Waterfall wins on delivery + estimated corrective building');
 // Confirm a concrete expensive/stable counterexample on independent seeds.
 const benchmark=d.grid[d.costs.indexOf(16)][d.decays.indexOf(0)];
 const holdout=benchmark.results.map(r=>Array.from({length:96},(_,i)=>{const seed=107000+i;const x=simulate(r.config,seed,{budget:d.limit*r.config.T0/r.config.kB});return {seed,complete:true,adjusted:x.effort+x.qa_build_effort};}));
 positive(holdout[1],holdout[0],r=>r.adjusted,'Waterfall advantage in independent expensive/stable holdout');
 const q=d.releaseComparison.find(x=>x.size===400);
 for(const r of q.results.filter(r=>r.release==='strict'))for(const run of r.runs.filter(r=>r.complete))assert.equal(run.open,0);
 const w=q.results.find(r=>r.name==='Economic Waterfall'&&r.release==='permissive'),s=q.results.find(r=>r.name===w.name&&r.release==='strict');
 assert.ok(w.completed===d.n&&s.completed===d.n&&w.effort<s.effort&&w.open>0,'permissive economic Waterfall trade-off');
});
test('Economics of batching: smaller economically chosen batches emerge as examination overhead falls',()=>{
 const d=read('economics-of-batching');
 const groups=[...d.sweep,...d.scale,...d.effectiveness];
 for(const g of groups){
  for(const r of g){
   assert.equal(r.completed,r.attempted,'all sweep configurations must deliver');
   for(const run of r.runs){
    assert.ok(Math.abs(run.gaps.reduce((a,b)=>a+b,0)-run.build)<1e-6,'gross batch accounting');
    assert.ok(run.gaps.every(x=>x>0),'positive gaps only');
   }
  }
 }
 for(const g of [...d.sweep,...d.scale]){
  assert.ok(g.every((r,i)=>i===0||r.meanGap<g[i-1].meanGap),'batch size shrinks as overhead falls');
  assert.ok(g.at(-1).meanGap<=1.5,'near one-unit batches in the zero-overhead limit');
 }
 for(const [i,g] of d.sweep.entries()){
  for(const c of [0,.015625,.25]){
   const a=g.find(r=>r.cost===c).meanGap,b=d.scale[i].find(r=>r.cost===c).meanGap;
   assert.ok(Math.abs(a-b)/a<.25,'low-overhead batch size similar across tested project sizes');
  }
 }
 assert.ok(d.sweep[1].every((r,i)=>r.meanGap<d.sweep[0][i].meanGap),'more volatile environment has smaller batches');
 for(const c of d.comparisons){
  assert.ok(c.economic.completed===c.economic.attempted);
  for(const s of c.scheduled)assert.ok(s&&s.completed===s.attempted&&s.seed!==c.train[0].seed,'scheduled candidates validated separately');
 }
 assert.ok(d.comparisons.some(c=>c.pairs.some(p=>p.lo<=0&&p.hi>=0)),'not an established universal economic victory');
 for(const g of d.effectiveness)assert.ok(g.every((r,i)=>i===0||(r.meanGap<g[i-1].meanGap&&r.adjusted<g[i-1].adjusted)),'higher effectiveness makes smaller batches and lowers mean adjusted cost in tested regimes');
});
