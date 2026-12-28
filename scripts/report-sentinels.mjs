// Fast early-warning cells use the saved report's original configuration and
// seed block. They are not a replacement for schedule selection or full claims.
import {readEvidence} from './report-evidence.mjs';
import {pairedDifference} from './paired-statistics.mjs';
import {simulate} from '../dist/model.js';
import {scenarioConfig} from '../dist/ui/configuration.js';
const {data:d}=readEvidence('report-results',{current:false});
const wanted=new Set(process.argv.slice(2)),all=wanted.has('all');
let simulations=0,failures=0;
const mean=(r,k)=>r.length?r.reduce((s,x)=>s+x[k],0)/r.length:null;
const fmt=x=>x==null?'n/a':x.toFixed(1);
const check=(ok,msg)=>{if(!ok)failures++;console.log((ok?'PASS ':'FAIL ')+msg);};
const jobOf=r=>JSON.parse(decodeURIComponent(r.link.split('#')[1]));
function cell(p,seed,n,limit,observe){
 const rows=[];
 for(let i=0;i<n;i++){
  simulations++;const checkpoints={},options={budget:limit*p.T0/p.kB};
  if(observe)options.onEvent=e=>observe(e,checkpoints);
  try{const r=simulate(p,seed+i,options);rows.push({seed:seed+i,complete:true,effort:r.expenditure.total,days:r.days,adjusted:r.expenditure.includingRemainingBuild,panic:r.release?.panicEffort/p.R,open:r.alignmentNeeds.openQuestions,remaining90:r.expenditure.total-checkpoints[90],remaining100:r.expenditure.total-checkpoints[100],...checkpoints});}
  catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;rows.push({seed:seed+i,complete:false});}
 }
 const ok=rows.filter(r=>r.complete);return {rows,ok,completed:ok.length,n,effort:mean(ok,'effort'),adjusted:mean(ok,'adjusted'),panic:mean(ok,'panic')};
}
function full(r,label,reference){check(r.completed===r.n,label+' completed '+r.completed+'/'+r.n);if(reference)for(const k of ['effort','adjusted'])if(Number.isFinite(reference[k])&&Number.isFinite(r[k]))console.log('DELTA '+label+' '+k+': '+fmt(reference[k])+' → '+fmt(r[k]));return r;}
function pair(a,b,metric,label,required=true){const p=pairedDifference(a.rows,b.rows,r=>r[metric]);check(!required||p.lo>0,label+' paired difference '+fmt(p.mean)+' ['+fmt(p.lo)+', '+fmt(p.hi)+']');return p;}
const wants=n=>all||wanted.has(n);
if(wants('release-panic')){
 const a=d['release-panic'],j=jobOf(a.scale.at(-1)[0]),rows=j.scenarios.map(s=>full(cell(scenarioConfig(j,s),j.seed,j.runs,j.expenditure_multiplier),'Release scale '+s.name,a.scale.at(-1).find(x=>x.name===s.name)));
 check(rows[0].panic>rows[1].panic&&rows[1].panic>rows[2].panic,'Release panic ordering '+rows.map(r=>fmt(r.panic)).join(' / '));
 const audit=d['release-panic-audit'],map={};for(const n of ['Waterfall','Agile','Economic Agile','CA']){const r=audit.results.find(x=>x.name===n);map[n]=full(cell(r.config,audit.job.seed,r.attempted,audit.job.expenditure_multiplier),'Release audit '+n,r);}
 pair(map['Economic Agile'],map.CA,'panic','Improved capabilities reduce late work');
 pair(map['Economic Agile'],map.Agile,'panic','On-demand alone increases late work');
}
if(wants('illusion-of-progress')){
 const a=d['illusion-of-progress'],j=jobOf(a),r=j.scenarios.map(s=>full(cell(scenarioConfig(j,s),j.seed,j.runs,j.expenditure_multiplier,(e,c)=>{const p=e.understoodScope>0?100*(e.acceptedWork+(Number(e.pendingWork)||0))/e.understoodScope:100;for(const level of [90,100])if(c[level]===undefined&&p>=level-1e-7)c[level]=e.expenditure;}),'Progress '+s.name));
 const quant=(rows,k,p)=>{const v=rows.map(x=>x[k]).filter(Number.isFinite).sort((a,b)=>a-b),i=(v.length-1)*p,j=Math.floor(i);return v.length?v[j]+(v[Math.min(j+1,v.length-1)]-v[j])*(i-j):null;};
 for(const level of [90,100]){const k='remaining'+level,m=r.map(x=>quant(x.ok,k,.5)),w=r.map(x=>quant(x.ok,k,.9)-quant(x.ok,k,.1));check(m.every(Number.isFinite)&&m[0]>m[1]&&m[1]>m[2]&&w[1]>w[2],level+'% remaining medians '+m.map(fmt).join(' / ')+'; Agile/CA widths '+w.slice(1).map(fmt).join(' / '));}
}
if(wants('economics-of-listening')){
 const a=d['economics-of-listening'],r=a.sweep.filter((g,i)=>i===0||i===a.sweep.length-1).map(g=>g.map(x=>cell(x.config,a.seed,x.attempted,a.limit)));
 for(const [i,g] of r.entries()){
  check(g.every(x=>x.completed===x.n),'Detection sweep '+i+' all complete');
  for(const k of ['effort','adjusted']){const values=g.map(x=>x[k]),m=values.indexOf(Math.min(...values));check(m>0&&m<g.length-1,'Detection '+i+' '+k+' interior minimum '+fmt(values[m]));}
 }
 check(r[0].every((x,i)=>x.effort>r[1][i].effort),'Cheaper detection reduces each tested priority cost');
}
if(wants('when-waterfall-wins')){
 const a=d['when-waterfall-wins'],p=a.sizeGrid[a.sizes.indexOf(400)][a.costs.indexOf(16)],r=p.results.map(x=>full(cell(x.config,a.seed,a.n,a.limit),'Stable 400-unit '+x.name,x));
 pair(r[1],r[0],'adjusted','Expensive stable Waterfall advantage');
}
if(wants('economics-of-batching')){
 const a=d['economics-of-batching'];
 for(const [i,s] of a.stages.entries()){
  if(![0,1,a.stages.length-1].includes(i))continue;
  const e=full(cell(s.economic.config,a.validationSeed,a.validationN,a.limit),'Batching stage '+i+' on-demand',s.economic);
  for(const [family,g] of Object.entries(s.byFamily)){
   const v=g.validation.find(r=>r.interval===g.selectedInterval),r=full(cell(v.config,a.validationSeed,a.validationN,a.limit),'Batching stage '+i+' '+family,v);
   if(i===0){const p=pairedDifference(r.rows,e.rows,x=>x.adjusted);check(p.lo<=0&&p.hi>=0,'High-cost '+family+' paired interval ['+fmt(p.lo)+', '+fmt(p.hi)+']');}
   else if(i===1)pair(r,e,'adjusted','Intermediate-cost '+family+' observed difference (not a dominance claim)',false);
   else pair(r,e,'adjusted','Lower-cost '+family+' advantage');
  }
 }
}
if(wants('default')){
 const j=d['default-experiment'].job;
 for(const s of j.scenarios){const r=full(cell(scenarioConfig(j,s),j.seed,j.runs,j.expenditure_multiplier),'Default '+s.name);console.log('  mean delivery effort '+fmt(r.effort));}
}
console.log('Sentinel simulations: '+simulations+'; failures: '+failures);
process.exitCode=failures?1:0;
