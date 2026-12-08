import { defaults, type Config } from '../model.js';
import type { Job, Run, Scenario } from './worker.js';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const colors=['#a66c2b','#647a96','#167b69','#a25b7b','#82703e','#406c85'];
const presets:Record<string,Partial<Config>>={Waterfall:{thetaI:1,thetaF:.1},Agile:{thetaI:.25,thetaF:1},Balanced:{thetaI:1,thetaF:1},CA:{thetaI:.25,thetaF:1,fD:.25,fR:.05,kD:100,kR:2}};
const newScenario=(name:string):Scenario=>({name,overrides:{...defaults,...presets[name]}});
let scenarios:Scenario[]=['Waterfall','Agile','CA'].map(newScenario), rows:Run[]=[], worker:Worker|null=null, lastJob:Job|null=null;
const nfields:[keyof Config,string,number,number,number][]=[['thetaF','Future sensitivity',.01,100,.05],['thetaI','Existing sensitivity',.01,100,.05],['thetaR','Resolution sensitivity',.01,100,.25],['CG','Release confidence',.01,.999,.01],['fD','Detection fixed cost',0,100,.25],['kD','Detection effectiveness',.01,1000,1],['fR','Resolution fixed cost',0,100,.05],['kR','Resolution effectiveness',.01,100,.25],['kB','Building effectiveness',.01,100,.1],['story_size','Story size',.1,1000,1],['build_variability','Building variability',0,.99,.05],['betaB','Incidental detection',0,1,.01],['density','Question density',0,1,.005],['decay_external_I','Existing external decay',0,1,.005],['decay_internal_I','Existing per-person decay',0,1,.001],['decay_external_F','Future external decay',0,1,.005],['decay_internal_F','Future per-person decay',0,1,.001]];
const selects:[keyof Config,string,string[]][]=[['decision_policy','Decision policy',['legacy','efficiency','net_value','exposure','resolution_first','consequence_first']],['valuation_basis','Valuation basis',['T','W']],['release_rule','Delivery rule',['permissive','strict']]];
const el=(tag:string,cls='',txt='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=txt;return x};
function renderScenarios(){
 const host=$('scenarios');host.replaceChildren();
 scenarios.forEach((s,i)=>{
  const card=el('article','scenario');card.style.setProperty('--accent',colors[i%colors.length]);
  const head=el('div','scenariohead'),name=document.createElement('input');name.value=s.name;name.setAttribute('aria-label','Scenario name');name.oninput=()=>s.name=name.value;
  const remove=el('button','remove','×');remove.setAttribute('aria-label','Remove scenario');remove.onclick=()=>{if(scenarios.length>1){scenarios.splice(i,1);renderScenarios()}};head.append(name,remove);card.append(head);
  const preset=document.createElement('select');preset.setAttribute('aria-label','Apply preset');for(const p of ['Apply preset…',...Object.keys(presets)]){const o=document.createElement('option');o.textContent=p;preset.append(o)}preset.onchange=()=>{if(presets[preset.value]){scenarios[i]=newScenario(preset.value);renderScenarios()}};card.append(preset);
  const main=el('div','fields');main.style.marginTop='12px';const more=document.createElement('details');more.append(el('summary','','Advanced parameters'));const adv=el('div','fields');
  nfields.forEach(([key,label,min,max,step],idx)=>{const l=el('label','',label),input=document.createElement('input');input.type='number';input.min=String(min);input.max=String(max);input.step='any';input.value=String(s.overrides[key]??defaults[key]);input.dataset.step=String(step);input.oninput=()=>{(s.overrides as Record<string,unknown>)[key]=input.valueAsNumber};l.append(input);(idx<8?main:adv).append(l)});
  selects.forEach(([key,label,values])=>{const l=el('label','',label),sel=document.createElement('select');values.forEach(v=>{const opt=document.createElement('option');opt.value=v;opt.textContent=v.replaceAll('_',' ');sel.append(opt)});sel.value=String(s.overrides[key]??defaults[key]);sel.onchange=()=>{(s.overrides as Record<string,unknown>)[key]=sel.value};l.append(sel);adv.append(l)});
  more.append(adv);card.append(main,more);host.append(card);
 });
}
const num=(id:string)=>$(id) instanceof HTMLInputElement?$<HTMLInputElement>(id).valueAsNumber:NaN;
function readJob():Job{
 for(const x of Array.from(document.querySelectorAll<HTMLInputElement>('input[type=number]'))){if(!x.checkValidity()||!Number.isFinite(x.valueAsNumber))throw Error('Check numeric inputs and their ranges.');}
 const j={scenarios:structuredClone(scenarios),size:num('size'),people:num('people'),runs:num('runs'),seed:num('seed'),checkpoint:num('checkpoint'),branches:num('branches')};
 if(![j.people,j.runs,j.seed,j.branches].every(Number.isInteger))throw Error('People, replications, seed and continuations must be integers.');
 if(j.branches*j.runs*j.scenarios.length>15000)throw Error('Use at most 15,000 forecast continuations per experiment.');
 return j;
}
function status(s:string,bad=false){$('status').textContent=s;$('status').classList.toggle('error',bad)}
function setBusy(b:boolean){$<HTMLButtonElement>('run').disabled=b;$('cancel').hidden=!b;$('progress').hidden=!b;for(const x of Array.from(document.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('#scenarios input,#scenarios select,#scenarios button,.global input,#add,#reset,#share')))x.disabled=b;}
function run(){
 let j:Job;try{j=readJob()}catch(e){status(String(e),true);return}
 worker?.terminate();lastJob=j;rows=[];$('results').hidden=true;setBusy(true);
 const progress=$<HTMLProgressElement>('progress');progress.max=j.runs*j.scenarios.length;progress.value=0;
 status('Running matched-seed simulations…');
 worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
 worker.onmessage=e=>{if(e.data.type==='run'){rows.push(e.data.row);progress.value=rows.length;status('Completed '+rows.length+' / '+progress.max+' replications');}else if(e.data.type==='done'){worker?.terminate();worker=null;setBusy(false);status('Experiment finished. '+rows.filter(r=>r.complete).length+' of '+rows.length+' projects completed.');renderResults();}};
 worker.onerror=e=>{worker?.terminate();worker=null;setBusy(false);status('Worker error: '+e.message,true);if(rows.length)renderResults()};
 worker.postMessage(j);
}
const mean=(rr:Run[],k:keyof Run)=>{const v=rr.map(r=>r[k]).filter((x):x is number=>typeof x==='number'&&Number.isFinite(x));return v.length?v.reduce((a,b)=>a+b,0)/v.length:NaN};
const fmt=(v:number,d=1)=>Number.isFinite(v)?v.toFixed(d):'—';
const svg=(inner:string,w=520,h=290)=>'<svg role="img" viewBox="0 0 '+w+' '+h+'" xmlns="http://www.w3.org/2000/svg">'+inner+'</svg>';
const text=(x:number,y:number,t:string,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="11" fill="#586e65" '+extra+'>'+t+'</text>';
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const axes=(xmax:number,ymax:number,xlabel:string,ylabel:string)=>{let a='';for(let i=0;i<=4;i++){const x=58+i*109,y=242-i*51;a+='<path d="M58 '+y+'H494 M'+x+' 38V242" stroke="#e2e9e3" fill="none"/>'+text(x,258,fmt(xmax*i/4,0),'text-anchor="middle"')+text(50,y+4,fmt(ymax*i/4,0),'text-anchor="end"');}return a+text(276,280,xlabel,'text-anchor="middle"')+text(12,140,ylabel,'transform="rotate(-90 12 140)" text-anchor="middle"')};
function renderResults(){
 if(!lastJob)return;const j=lastJob,sets=j.scenarios.map((s,i)=>({name:s.name,color:colors[i%colors.length],all:rows.filter(r=>r.scenario===i),ok:rows.filter(r=>r.scenario===i&&r.complete)}));
 $('results').hidden=false;const host=$('summary');host.replaceChildren();
 sets.forEach(s=>{const c=el('div','summarycard');c.style.setProperty('--accent',s.color);c.append(el('small','',s.name),el('strong','',fmt(mean(s.ok,'effort'))),el('small','','Mean expenditure · '+s.ok.length+'/'+s.all.length+' complete'));host.append(c)});
 const pts=sets.map(s=>({x:mean(s.ok,'effort'),y:mean(s.ok,'error'),s})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
 if(pts.length){const xmax=Math.max(1,...pts.map(p=>p.x))*1.15,ymax=Math.max(1,...pts.map(p=>p.y))*1.2;let a=axes(xmax,ymax,'Mean total expenditure','Mean absolute forecast error');pts.forEach((p,i)=>{const x=58+p.x/xmax*436,y=242-p.y/ymax*204;a+='<circle cx="'+x+'" cy="'+y+'" r="7" fill="'+p.s.color+'"><title>'+escape(p.s.name)+': '+fmt(p.x)+', '+fmt(p.y)+'</title></circle>'+text(x+10,y-9-i%2*8,escape(p.s.name));});$('scatter').innerHTML=svg(a)}else $('scatter').innerHTML='<div class="empty">No finite forecasts available. Enable continuations or lower the checkpoint.</div>';
 let bars='';const max=Math.max(1,...sets.map(s=>mean(s.ok,'effort')).filter(Number.isFinite));sets.forEach((s,i)=>{const y=20+i*48;bars+=text(5,y+10,escape(s.name));let x=5;for(const [k,c] of [['build','#647a96'],['detection','#188575'],['resolution','#d29a4e'],['other','#b8b8b8']] as const){const v=mean(s.ok,k),w=Number.isFinite(v)?v/max*440:0;bars+='<rect x="'+x+'" y="'+(y+17)+'" width="'+w+'" height="18" fill="'+c+'"><title>'+k+': '+fmt(v)+'</title></rect>';x+=w}bars+=text(x+5,y+31,fmt(mean(s.ok,'effort')));});$('bars').innerHTML=svg(bars,520,Math.max(90,sets.length*48+30))+'<div class="legend"><span><i style="background:#647a96"></i>Building</span><span><i style="background:#188575"></i>Detection</span><span><i style="background:#d29a4e"></i>Resolution</span></div>';
 const cols:[string,keyof Run][]=[['Expenditure','effort'],['Days','days'],['Rework','rework'],['QA repair','qa'],['Open questions','open'],['Discovered questions','questions'],['Examinations','reviews'],['Forecast MAE','error'],['Interval width','width'],['Coverage','coverage'],['Branch completion','branchCompletion']];
 const table=$('metrics');table.replaceChildren();const head=document.createElement('tr');['Scenario','Completed',...cols.map(c=>c[0]),'Finite forecasts'].forEach(t=>head.append(el('th','',t)));table.append(head);sets.forEach(s=>{const tr=document.createElement('tr');tr.append(el('td','',s.name),el('td','',s.ok.length+'/'+s.all.length));cols.forEach(([_,k])=>{const v=mean(s.ok,k);tr.append(el('td','',k==='coverage'||k==='branchCompletion'?(Number.isFinite(v)?fmt(v*100,0)+'%':'—'):fmt(v)))});tr.append(el('td','',String(s.ok.filter(r=>Number.isFinite(r.error)).length)));table.append(tr)});
 const sel=$<HTMLSelectElement>('trace-select');sel.replaceChildren();sets.forEach((s,i)=>{if(s.ok.some(r=>r.events)){const opt=document.createElement('option');opt.value=String(i);opt.textContent=s.name;sel.append(opt)}});renderTrace();
}
function renderTrace(){const idx=Number($<HTMLSelectElement>('trace-select').value),r=rows.find(r=>r.scenario===idx&&r.events);if(!r?.events?.length){$('trace').textContent='No completed trajectory.';return}const events=r.events,max=Math.max(1,r.effort??1);let a=axes(max,100,'Accumulated expenditure','Confidence (%)');for(const [key,color] of [['CI','#647a96'],['CF','#167b69']] as const){const path=events.map((e,i)=>(i?'L':'M')+(58+e.E/max*436).toFixed(2)+' '+(242-e[key]*204).toFixed(2)).join(' ');a+='<path d="'+path+'" stroke="'+color+'" stroke-width="2" fill="none"/>';} $('trace').innerHTML=svg(a)+'<div class="legend"><span><i style="background:#647a96"></i>Existing investment</span><span><i style="background:#167b69"></i>Future work</span><span>Seed '+r.seed+'</span></div>'}
$('trace-select').onchange=renderTrace;
$('run').onclick=run;$('cancel').onclick=()=>{worker?.terminate();worker=null;setBusy(false);status('Cancelled. Partial results are shown.');if(rows.length)renderResults()};
$('reset').onclick=()=>{scenarios=['Waterfall','Agile','CA'].map(newScenario);for(const [k,v] of Object.entries({size:200,people:10,runs:24,seed:83000,checkpoint:100,branches:16}))$<HTMLInputElement>(k).value=String(v);renderScenarios();status('Defaults restored. Run a new experiment to update results.')};
$('add').onclick=()=>{if(scenarios.length>=6){status('Maximum six scenarios.');return}scenarios.push(newScenario('Balanced'));renderScenarios()};
$('share').onclick=()=>{try{const j=readJob();location.hash=encodeURIComponent(JSON.stringify(j));status('Configuration saved in the URL. Copy the browser address to share it.')}catch(e){status(String(e),true)}};
$('csv').onclick=()=>{const keys=['scenario','seed','complete','effort','days','rework','qa','open','questions','reviews','build','detection','resolution','error','width','coverage','branchCompletion','reason'] as const;const quote=(v:unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';const csv=[keys.join(','),...rows.map(r=>keys.map(k=>quote(k==='scenario'?lastJob?.scenarios[r.scenario].name:r[k])).join(','))].join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='ca-experiment.csv';a.click();URL.revokeObjectURL(url)};
if(location.hash.length>1){try{const j=JSON.parse(decodeURIComponent(location.hash.slice(1))) as Job;if(Array.isArray(j.scenarios)&&j.scenarios.length>0&&j.scenarios.length<=6&&j.scenarios.every(s=>typeof s.name==='string'&&s.overrides&&typeof s.overrides==='object')){scenarios=j.scenarios.map(s=>({name:s.name,overrides:{...defaults,...s.overrides}}));for(const k of ['size','people','runs','seed','checkpoint','branches'] as const)if(Number.isFinite(j[k]))$<HTMLInputElement>(k).value=String(j[k]);}}catch{status('Could not load shared configuration.',true)}}
renderScenarios();
