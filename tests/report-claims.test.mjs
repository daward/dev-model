import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {engineHash as hashEngine} from '../scripts/engine-provenance.mjs';
import {pairedDifference} from '../scripts/paired-statistics.mjs';
import {join} from 'node:path';
import {unpackResult} from '../scripts/compact-report-results.mjs';
import {readEvidence} from '../scripts/report-evidence.mjs';

// These are the qualitative claims printed in the reports, not golden numbers.
// Run on the freshly generated report data, with the published matched seeds.
// A failure requires investigating the model or revising the claim and test
// explicitly; don't retune parameters or thresholds just to keep a report green.
const evidenceOnly=process.env.CA_REPORT_EVIDENCE_ONLY==='1';
const sourceDir=process.env.CA_REPORT_TEST_DIR;
const evidence=evidenceOnly?readEvidence(sourceDir??'report-results',{current:process.env.CA_REPORT_HISTORICAL!=='1'}):null;
const engineHash=evidenceOnly?evidence.manifest.engineHash:hashEngine(fileURLToPath(new URL('../dist',import.meta.url)));
const simulate=evidenceOnly?null:(await import('../dist/model.js')).simulate;
const read=name=>{const d=evidence?evidence.data[name]:unpackResult(JSON.parse(readFileSync(sourceDir?join(sourceDir,name+'.json'):new URL('../dist/reports/'+name+'.json',import.meta.url),'utf8')));assert.equal(d.provenance?.engineHash,engineHash,'regenerate '+name+' against current engine');assert.equal(d.provenance?.worldModel,'fixed_scope','report must use current default world');return d;};
const reportTest=(id,title,fn)=>test(title,{skip:!!process.env.CA_REPORT_NAME&&process.env.CA_REPORT_NAME!==id},fn);
const all=(rows,n)=>{for(const r of rows)assert.equal(r.completed,n,r.name??JSON.stringify([r.cost,r.existing,r.future,r.decay]));};
const spread=(rows,key='effort')=>Math.max(...rows.map(r=>r[key]))-Math.min(...rows.map(r=>r[key]));
const best=(rows,key)=>rows.reduce((a,b)=>b[key]<a[key]?b:a);
const selected=g=>g.validation.find(r=>r.interval===g.selectedInterval);
const checkGaps=run=>{
 const sum=run.gaps?run.gaps.reduce((a,b)=>a+b,0):run.gapSum;
 assert.ok(Math.abs(sum-run.build)<1e-6,'gross batch accounting');
 // Compact evidence records the original positive-gap check and exact sum
 // during generation, before discarding the individual intervals.
 assert.ok(run.gaps?run.gaps.every(x=>x>0):Number.isInteger(run.gapCount)&&run.gapCount>=0&&(run.gapCount===0||run.gapMin>0));
};
const positive=(a,b,measure,msg)=>{const d=pairedDifference(a,b,measure);assert.ok(d.n>1&&d.lo>0,msg+' '+JSON.stringify({n:d.n,mean:d.mean,lo:d.lo,hi:d.hi}));};
reportTest('release-panic','Release panic: growing Waterfall projects encounter late work; CA has substantially less late work',()=>{
 const d=read('release-panic'),a=read('release-panic-audit');
 for(const g of d.scale)all(g,16);
 for(let i=1;i<d.scale.length;i++)assert.ok(d.scale[i][0].panicDays>d.scale[i-1][0].panicDays,'Waterfall scale');
 assert.ok(d.scale.at(-1)[0].panicDays>d.scale.at(-1)[1].panicDays);
 assert.ok(d.scale.every(g=>g[2].panicDays<Math.min(g[0].panicDays,g[1].panicDays)),'CA has least late work at every size');
 const rows=['Waterfall','Agile','Economic Agile','CA'].map(n=>a.results.find(r=>r.name===n));
 all(rows,a.job.runs);
 const [w,ag,e,c]=rows;
 assert.ok(w.ci<.9&&ag.ci<.9&&c.ci>Math.max(w.ci,ag.ci),'existing confidence at first completion');
 // Changing policy alone does not improve release readiness at these capabilities.
 positive(e.runs,ag.runs,r=>r.panic,'on-demand detection alone increases late work at unchanged capabilities');
 positive(e.runs,c.runs,r=>r.panic,'improved capabilities with same examination rule');
 const strict=d.scale.find(g=>g[0].size===400)[0],permissive=d.permissive[0];
 assert.ok(permissive.panicDays<strict.panicDays&&permissive.open>0,'permissive release trades unresolved known uncertainty for less panic');
});
reportTest('illusion-of-progress','Illusion of progress: equivalent apparent progress does not imply equivalent remaining work',()=>{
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
reportTest('economics-of-listening','Economics of examination: interior minima, cheaper examination reduces the cost of choosing priorities',()=>{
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
reportTest('when-waterfall-wins','When Waterfall wins: a credible strict-release cost advantage exists; permissive release is a different outcome',()=>{
 const d=read('when-waterfall-wins');
 const wins=d.grid.flat().filter(p=>p.results.every(r=>r.completed===d.n)&&p.paired.adjusted.hi!=null&&p.paired.adjusted.hi<0);
 assert.ok(wins.length>0,'no scheduled Waterfall wins on delivery + estimated corrective building');
 // Confirm a concrete expensive/stable counterexample on independent seeds.
 if(!evidenceOnly){
 let holdoutCount=0;
 try{
 const benchmark=d.sizeGrid[d.sizes.indexOf(400)][d.costs.indexOf(16)];
 const holdout=benchmark.results.map(r=>Array.from({length:96},(_,i)=>{const seed=107000+i;holdoutCount++;const x=simulate(r.config,seed,{budget:d.limit*r.config.T0/r.config.kB});return {seed,complete:true,adjusted:x.expenditure.total+x.audit?.repairEffort};}));
 positive(holdout[1],holdout[0],r=>r.adjusted,'Waterfall advantage in independent expensive/stable 400-unit holdout');
 const smaller=d.grid[d.costs.indexOf(16)][d.decays.indexOf(0)];
 const smallHoldout=smaller.results.map(r=>Array.from({length:96},(_,i)=>{const seed=107000+i;holdoutCount++;const x=simulate(r.config,seed,{budget:d.limit*r.config.T0/r.config.kB});return {seed,complete:true,adjusted:x.expenditure.total+x.audit?.repairEffort};}));
 // The 200-unit outcome is inconclusive in v0.26. Test the size effect,
 // rather than demanding a particular winner in both sizes.
 const contrast=rows=>rows[0].map((w,i)=>({seed:w.seed,complete:true,adjusted:w.adjusted-rows[1][i].adjusted}));
 positive(contrast(smallHoldout),contrast(holdout),r=>r.adjusted,'expensive/stable Waterfall relative cost decreases as project size increases');
 }finally{console.log('Independent holdout simulations: '+holdoutCount);}
 }
 const q=d.releaseComparison.find(x=>x.size===400);
 for(const r of q.results.filter(r=>r.release==='strict'))for(const run of r.runs.filter(r=>r.complete))assert.equal(run.open,0);
 const w=q.results.find(r=>r.name==='Economic Waterfall'&&r.release==='permissive'),s=q.results.find(r=>r.name===w.name&&r.release==='strict');
 assert.ok(w.completed===d.n&&s.completed===d.n&&w.effort<s.effort&&w.open>0,'permissive economic Waterfall trade-off');
});
reportTest('economics-of-batching','Economics of batching: isolate schedule, cost, effectiveness and economically triggered examination',()=>{
 const d=read('economics-of-batching');
 assert.deepEqual(d.stages.map(s=>[s.cost,s.rate]),[[4,50],[1,50],[.25,50],[.25,100],[.015625,100]]);
 const [a,b,c,e,f]=d.stages, metric=r=>r.adjusted;
 const configs=[];
 for(const s of d.stages){
  assert.equal(s.economic.completed,d.validationN);
  assert.equal(s.economic.seed,d.validationSeed);
  for(const [family,g] of Object.entries(s.byFamily)){
   assert.deepEqual(g.validation.map(r=>r.interval),d.families[family]);
   assert.deepEqual(g.train.map(r=>r.interval),d.families[family]);
   all(g.train,d.trainingN);all(g.validation,d.validationN);
   assert.ok(g.train.every(r=>r.seed===d.trainingSeed)&&g.validation.every(r=>r.seed===d.validationSeed));
   assert.equal(g.selectedInterval,best(g.train,'adjusted').interval,'select on training only');
   if(g.selected.runs)assert.deepEqual(g.selected,selected(g));
   for(const field of ['interval','attempted','completed','adjusted'])assert.equal(g.selected[field],selected(g)[field],'selected validation summary');
   for(const r of [...g.train,...g.validation]){for(const run of r.runs){assert.equal(run.emptyPeriods,0,'all checkpoints execute examinations');assert.ok(run.examinations>=run.periods);checkGaps(run);}}
   configs.push(...g.validation.map(r=>r.config));
  }
  configs.push(s.economic.config);
  for(const run of s.economic.runs){
   checkGaps(run);
  }
 }
 // Verify the isolated intervention rather than silently altering model parameters.
 const constant=p=>{const {channels,examination_trigger,examination_interval,...rest}=p;return rest;};
 for(const p of configs)assert.deepEqual(constant(p),constant(configs[0]));
 for(const family of Object.keys(d.families)){
  const chosen=s=>selected(s.byFamily[family]);
  const baseline=a.byFamily[family].validation;
  assert.ok(baseline.at(-1).adjusted>1.5*baseline[0].adjusted,'excessively frequent mandatory examinations consume effort');
  assert.ok(baseline.at(-1).examinations>5*baseline[0].examinations,'the schedule must actually change examination behavior');
  assert.ok(baseline.at(-1).examinationEffort>baseline[0].examinationEffort,'additional examination expenditure explains cost');
  assert.ok(best(c.byFamily[family].validation,'adjusted').interval<best(baseline,'adjusted').interval,'cheaper examination favors a smaller observed batch');
  assert.ok(chosen(a).adjusted>chosen(b).adjusted&&chosen(b).adjusted>chosen(c).adjusted,'cheaper acquisition reduces measured cost');
  assert.ok(best(c.byFamily[family].validation,'adjusted').adjusted>best(e.byFamily[family].validation,'adjusted').adjusted&&best(e.byFamily[family].validation,'adjusted').adjusted>best(f.byFamily[family].validation,'adjusted').adjusted,'more effective and further cheaper acquisition reduce lowest observed mean');
  const optimum=best(baseline,'adjusted');assert.ok(optimum!==baseline[0]&&optimum!==baseline.at(-1),'expensive scheduled examination has an interior minimum');
  const atHighCost=pairedDifference(chosen(a).runs,a.economic.runs,metric);
  assert.ok(atHighCost.lo<=0&&atHighCost.hi>=0,'high-cost comparison has no clear advantage');
  // At one person-day the observed advantage is inconclusive; cheaper settings establish it.
  for(const s of [c,e,f])positive(chosen(s).runs,s.economic.runs,metric,'cheap on-demand wins against separately selected '+family);
 }
 assert.ok(d.stages.every((s,i)=>i===0||s.economic.meanGap<d.stages[i-1].economic.meanGap),'emergent batch sizes decrease');
});

