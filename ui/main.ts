import {parameterLabels,priorityDefinitions,complexityLabels} from './parameter-definitions.js';
import {activities,activityColors,bucketActivity,activeActivityRuns} from './activity.js';
import { defaults, type Config } from '../model.js';
import type { Run } from './worker.js';
import { completionCDF,summarizeFinish,forecastEvolution } from './forecast-charts.js';
import { sensitivityToPriority, priorityToSensitivity, defaultEnvironment, defaultScenarios, newScenario, strategies, applyStrategyPreset, capabilityPresets, defaultCapabilities, migrateScenario, migrateEnvironment, channelNames, type Job, type Scenario, type Environment } from './configuration.js';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const colors=['#a66c2b','#647a96','#167b69','#a25b7b','#82703e','#406c85'];
let environment=defaultEnvironment(),scenarios=defaultScenarios(), rows:Run[]=[], worker:Worker|null=null, lastJob:Job|null=null;
type NumericField=[string,string,number,number];
const environmentFields:NumericField[]=[['CG','Required release confidence',.01,.999],['story_size','Story size',.1,1000],['build_variability','Building variability',0,.99],['density','Question density',0,1],['requirements_complexity',complexityLabels.requirements_complexity,0,1],['code_complexity',complexityLabels.code_complexity,0,1],['decay_external_I','Existing external decay',0,1],['decay_internal_I','Existing per-person decay',0,1],['decay_external_F','Future external decay',0,1],['decay_internal_F','Future per-person decay',0,1],['I0','Initial accepted investment',0,1000]];
const strategyFields:NumericField[]=[['thetaI',priorityDefinitions[0].label,.01,100],['thetaF',priorityDefinitions[1].label,.01,100],['thetaR',priorityDefinitions[2].label,.01,100]];
const capabilityFields:NumericField[]=[['fR',parameterLabels.fR,0,100],['kR',parameterLabels.kR,.01,100],['kB',parameterLabels.kB,.01,100],['betaB',parameterLabels.betaB,0,1],['kDB',parameterLabels.kDB,0,1000],['fDB',parameterLabels.fDB,.000001,100],['tDB',parameterLabels.tDB,0,1000],['futureDecayScale','Future decay multiplier (1 = shared, 0 = stable)',0,10]];
const el=(tag:string,cls='',txt='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=txt;return x};
function numberField(target:object,[key,label,min,max]:NumericField,nullable=false){
 const l=el('label','',label),input=document.createElement('input'),data=target as Record<string,unknown>;
 input.type='number';input.min=String(min);input.max=String(max);input.step='any';input.required=!nullable;input.value=data[key]==null?'':String(data[key]);if(nullable)input.placeholder='Inherited / derived';input.oninput=()=>data[key]=nullable&&input.value===''?null:input.valueAsNumber;l.append(input);return l;
}
function selectField(target:object,key:keyof Config,label:string,values:string[]){
 const l=el('label','',label),sel=document.createElement('select'),data=target as Record<string,unknown>;values.forEach(v=>{const opt=document.createElement('option');opt.value=v;opt.textContent=v.replaceAll('_',' ');sel.append(opt)});sel.value=String(data[key]);sel.onchange=()=>data[key]=sel.value;l.append(sel);return l;
}
function renderEnvironment(){
 const host=$('environment-fields');host.replaceChildren(...environmentFields.filter(f=>['build_variability','density','requirements_complexity','code_complexity'].includes(f[0])).map(f=>numberField(environment,f)));
 const advanced=$('environment-advanced');advanced.replaceChildren(...environmentFields.filter(f=>['I0'].includes(f[0])).map(f=>numberField(environment,f)),numberField(environment,['CI0','Initial existing confidence',.000001,1],true),numberField(environment,['CF0','Initial future confidence',.000001,1],true));$('shared-process-fields').replaceChildren(...environmentFields.filter(f=>['CG','story_size'].includes(f[0])).map(f=>numberField(environment,f)),selectField(environment,'release_rule','Delivery rule',['permissive','strict']));$('shared-environment-fields').replaceChildren(...environmentFields.filter(f=>f[0].startsWith('decay_')).map(f=>numberField(environment,f)));
 const distributions=$('distributions');distributions.replaceChildren();
 type Distribution=[number,number][];
 function distributionEditor(label:string,get:()=>Distribution|undefined,set:(v:Distribution|undefined)=>void,fallback?:()=>Distribution){
  const panel=el('div','distribution-editor'),heading=el('h4','',label);panel.append(heading);
  const body=el('div');panel.append(body);
  function draw(){
   body.replaceChildren();const own=get(),values=own??fallback?.()??[];
   if(!own&&fallback){const inherit=el('p','hint','Inherited: '+values.map(([p,d])=>(p*100).toLocaleString(undefined,{maximumFractionDigits:4})+'% → '+d).join(' · '));const edit=el('button','secondary','Override');edit.onclick=()=>{set(structuredClone(values));draw()};body.append(inherit,edit);return}
   const table=el('div','distribution-table');table.append(el('span','hint','Probability (%)'),el('span','hint','Scope change'),el('span'));
   const total=el('p','hint');const refresh=()=>{const sum=values.reduce((n,[p])=>n+p,0);total.textContent='Total probability: '+(sum*100).toFixed(2)+'%';total.classList.toggle('error',Math.abs(sum-1)>1e-8)};
   values.forEach((pair,i)=>{const p=document.createElement('input'),d=document.createElement('input'),remove=el('button','remove','×');p.type=d.type='number';p.min='0';p.max='100';p.step=d.step='any';p.required=d.required=true;p.value=String(pair[0]*100);d.value=String(pair[1]);p.setAttribute('aria-label',label+' probability '+(i+1));d.setAttribute('aria-label',label+' scope change '+(i+1));p.oninput=()=>{pair[0]=p.valueAsNumber/100;refresh()};d.oninput=()=>{pair[1]=d.valueAsNumber};remove.disabled=values.length<=1;remove.setAttribute('aria-label','Remove outcome');remove.onclick=()=>{values.splice(i,1);draw()};table.append(p,d,remove)});
   const add=el('button','secondary','+ Outcome');add.onclick=()=>{values.push([0,0]);draw()};body.append(table,total,add);if(fallback){const reset=el('button','secondary','Inherit');reset.onclick=()=>{set(undefined);draw()};body.append(reset)}refresh();
  }draw();return panel;
 }
 for(const [key,label] of [['nI','Existing work'],['nF','Future work'],['nB','Code review']] as const)distributions.append(distributionEditor(label,()=>environment[key],v=>{if(v)environment[key]=v}));
 const details=$('channel-environment');details.replaceChildren();
 const decayTable=el('div','decay-overrides');
 for(const [key,label] of [['externalDecay','External decay'],['internalDecay','Per-person decay']] as const){
  const row=el('div','override-row');row.append(el('strong','',label));
  environment.channels.forEach((channel,i)=>{const l=el('label','',channelNames[i]),input=document.createElement('input');input.type='number';input.min='0';input.max='1';input.step='any';input.value=channel[key]==null?'':String(channel[key]);const future=i%2===1,base=key==='externalDecay'?(future?'decay_external_F':'decay_external_I'):(future?'decay_internal_F':'decay_internal_I');input.placeholder=String(environment[base]);input.title='Blank inherits '+base;input.oninput=()=>{if(input.value==='')delete channel[key];else channel[key]=input.valueAsNumber};l.append(input);row.append(l)});decayTable.append(row);
 }
 details.append(decayTable);
 const scope=document.createElement('details');scope.append(el('summary','','Scope overrides by confidence dimension'));const scopeGrid=el('div','environment-grid');
 environment.channels.forEach((channel,i)=>scopeGrid.append(distributionEditor(channelNames[i],()=>channel.scope,v=>{if(v)channel.scope=v;else delete channel.scope},()=>i%2?environment.nF:environment.nI)));scope.append(scopeGrid);details.append(scope);
}
function presetSelect(label:string,values:string[],apply:(v:string)=>void){const l=el('label','',label),sel=document.createElement('select');for(const p of ['Apply preset…',...values]){const o=document.createElement('option');o.textContent=p;sel.append(o)}sel.onchange=()=>{if(values.includes(sel.value))apply(sel.value)};l.append(sel);return l}
const splitParameters=new Set<string>();
function renderScenarios(){
 const host=$('scenarios');host.replaceChildren();
 const cards=el('div','scenario-cards');
 scenarios.forEach((s,i)=>{
  const card=el('article','scenario');card.style.setProperty('--accent',colors[i%colors.length]);
  const head=el('div','scenariohead'),name=document.createElement('input');name.value=s.name;name.setAttribute('aria-label','Scenario name');name.oninput=()=>{s.name=name.value;host.querySelectorAll<HTMLElement>('[data-scenario-name="'+i+'"]').forEach(n=>n.textContent=s.name)};
  const remove=el('button','remove','×');remove.setAttribute('aria-label','Remove scenario');remove.disabled=scenarios.length===1;remove.onclick=()=>{if(scenarios.length>1){scenarios.splice(i,1);renderScenarios()}};head.append(name,remove);card.append(head);
  card.append(presetSelect('Decision priorities preset',Object.keys(strategies),p=>{applyStrategyPreset(s,p);renderScenarios()}),presetSelect('Capability preset',Object.keys(capabilityPresets),p=>{s.capabilities={...defaultCapabilities(),...structuredClone(capabilityPresets[p])};renderScenarios()}));cards.append(card);
 });host.append(cards);
 type Value=number|string|boolean|undefined;
 type Field={id:string;label:string;get:(s:Scenario)=>Value;set:(s:Scenario,v:Value)=>void;min?:number;max?:number;options?:string[];priority?:boolean;inherited?:()=>Value};
 const field=(f:NumericField,area:'strategy'|'capabilities',priority=false):Field=>({id:area+'.'+f[0],label:f[1],min:f[2],max:f[3],priority,get:s=>(s[area] as unknown as Record<string,Value>)[f[0]],set:(s,v)=>{(s[area] as unknown as Record<string,Value>)[f[0]]=v}});
 const cap=(keys:string[])=>capabilityFields.filter(f=>keys.includes(f[0])).map(f=>field(f,'capabilities'));
 const processFields:Field[]=environmentFields.filter(f=>['CG','story_size'].includes(f[0])).map(f=>{const k=f[0] as 'CG'|'story_size';return {id:'process.'+k,label:f[1],min:f[2],max:f[3],get:s=>s.process?.[k],set:(s,v)=>{const p=s.process??(s.process={});if(v===undefined)delete p[k];else p[k]=Number(v)},inherited:()=>environment[k]}});
 processFields.push({id:'process.release_rule',label:'Delivery rule',options:['permissive','strict'],get:s=>s.process?.release_rule,set:(s,v)=>{const p=s.process??(s.process={});if(v===undefined)delete p.release_rule;else p.release_rule=v as 'permissive'|'strict'},inherited:()=>environment.release_rule});
 const review:Field={id:'reviewRequired',label:'Require code review',get:s=>!!s.capabilities.reviewRequired,set:(s,v)=>{s.capabilities.reviewRequired=Boolean(v)}};
 const policy:Field={id:'decision_policy',label:'Decision policy',options:['legacy','efficiency','net_value','exposure','resolution_first','consequence_first'],get:s=>s.strategy.decision_policy,set:(s,v)=>{s.strategy.decision_policy=v as Scenario['strategy']['decision_policy']}};
 function examination(kind:'cost'|'rate',future:boolean):Field[]{
  const a=future?1:0,b=a+2,base=(future?'Future':'Existing')+' '+(kind==='cost'?'examination fixed cost':'examination effectiveness');
  const paired=scenarios.every(s=>s.capabilities.channels[a][kind]===s.capabilities.channels[b][kind]);
  const key='dimension.'+kind+'.'+a;
  const one=(indices:number[],label:string):Field=>({id:'channel.'+kind+'.'+indices.join('-'),label,min:kind==='cost'?0:.01,max:kind==='cost'?100:1000,get:s=>s.capabilities.channels[indices[0]][kind],set:(s,v)=>indices.forEach(i=>{s.capabilities.channels[i][kind]=Number(v)})});
  if(!paired||splitParameters.has(key))return [one([a],base+' · what'),one([b],base+' · how')];
  return [one([a,b],base+' (what & how)')];
 }
 function control(f:Field,targets:Scenario[],label:string){
  const value=f.get(targets[0]),wrap=el('div','parameter-control');
  let input:HTMLInputElement|HTMLSelectElement;
  if(f.options){const sel=document.createElement('select');if(f.inherited){const o=document.createElement('option');o.value='';o.textContent='Shared default';sel.append(o)}for(const v of f.options){const o=document.createElement('option');o.value=v;o.textContent=v.replaceAll('_',' ');sel.append(o)}sel.value=String(value??'');sel.onchange=()=>targets.forEach(s=>f.set(s,sel.value||undefined));input=sel}
  else {const n=document.createElement('input');if(typeof value==='boolean'){n.type='checkbox';n.checked=value;n.onchange=()=>targets.forEach(s=>f.set(s,n.checked))}else{n.type='number';n.step='any';n.min=String(f.min);n.max=String(f.max);n.required=!f.inherited;n.value=value===undefined?'':String(f.priority?sensitivityToPriority(Number(value)):value);if(f.inherited)n.placeholder='Shared default';n.oninput=()=>targets.forEach(s=>f.set(s,n.value===''&&f.inherited?undefined:f.priority?priorityToSensitivity(n.valueAsNumber):n.valueAsNumber))}input=n}
  input.setAttribute('aria-label',f.label+' — '+label);wrap.append(input);return wrap;
 }
 function group(title:string,fields:Field[],advanced=false){
  const box=document.createElement('details');box.className='parameter-group';box.open=!advanced;box.append(el('summary','',title));
  for(const f of fields){
   const row=el('div','parameter-row'),label=el('div','parameter-label',f.label),values=el('div','parameter-values');
   const same=scenarios.every(s=>Object.is(f.get(s),f.get(scenarios[0]))),split=!same||splitParameters.has(f.id);
   if(split){scenarios.forEach((s,i)=>{const cell=el('div','parameter-cell'),n=el('span','parameter-scenario',s.name);n.dataset.scenarioName=String(i);cell.append(n,control(f,[s],s.name));values.append(cell)})}
   else values.append(control(f,scenarios,'All scenarios'),el('span','shared-tag','All scenarios'));
   if(scenarios.length>1){const toggle=el('button','secondary parameter-toggle',split?'Share':'Split');toggle.type='button';toggle.title=split?'Use the first scenario value for all scenarios':'Edit each scenario independently';toggle.onclick=()=>{if(split){if(!same&&!confirm('Use the first scenario value for all scenarios?'))return;const v=f.get(scenarios[0]);scenarios.forEach(s=>f.set(s,v));splitParameters.delete(f.id)}else splitParameters.add(f.id);renderScenarios()};label.append(toggle)}
   row.append(label,values);box.append(row);
  }host.append(box);
 }
 group('Decision priorities',strategyFields.map(f=>field(f,'strategy',true)));
 group('Team effectiveness',[...cap(['kB','betaB','kDB','kR']),...examination('rate',false),...examination('rate',true)]);
 group('Process costs and review',[...cap(['fR','fDB','tDB']),review,...examination('cost',false),...examination('cost',true)]);
 group('Process overrides',processFields,true);
 group('Environment and model settings',[...cap(['futureDecayScale']),policy],true);
 const dimensions=el('div','dimension-actions');
 for(const kind of ['cost','rate'] as const)for(const a of [0,1]){
  const key='dimension.'+kind+'.'+a,paired=scenarios.every(s=>s.capabilities.channels[a][kind]===s.capabilities.channels[a+2][kind]);
  const button=el('button','secondary', (paired&&!splitParameters.has(key)?'Separate ':'Combine ')+(a?'future ':'existing ')+kind+' by what/how');
  button.onclick=()=>{if(paired&&!splitParameters.has(key))splitParameters.add(key);else{if(!paired&&!confirm('Use what values for how in each scenario?'))return;scenarios.forEach(s=>s.capabilities.channels[a+2][kind]=s.capabilities.channels[a][kind]);splitParameters.delete(key)}renderScenarios()};dimensions.append(button);
 }
 const advanced=document.createElement('details');advanced.className='parameter-group';advanced.append(el('summary','','Advanced examination dimensions'),dimensions);host.append(advanced);
}
function readDistributions(){
 const validate=(v:unknown,label:string)=>{if(!Array.isArray(v)||!v.length||!v.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&Number.isFinite(n))&&p[0]>=0)||Math.abs(v.reduce((n,p)=>n+p[0],0)-1)>1e-8)throw Error('Invalid probability distribution: '+label+' (must total 100%).')};
 for(const key of ['nI','nF','nB'] as const)validate(environment[key],key);
 environment.channels.forEach((c,i)=>{if(c.scope!==undefined)validate(c.scope,channelNames[i])});
}
const num=(id:string)=>$(id) instanceof HTMLInputElement?$<HTMLInputElement>(id).valueAsNumber:NaN;
function readJob():Job{
 for(const x of Array.from(document.querySelectorAll<HTMLInputElement>('input[type=number]'))){if(!x.checkValidity()||(x.value!==''&&!Number.isFinite(x.valueAsNumber))||(x.value===''&&x.required))throw Error('Check numeric inputs and their ranges.');}
 readDistributions();
 const j={environment:structuredClone(environment),scenarios:structuredClone(scenarios),size:num('size'),people:num('people'),runs:num('runs'),seed:num('seed'),checkpoint:num('checkpoint'),branches:num('branches'),deadline:num('deadline'),forecastInterval:num('forecast-interval')};
 if(![j.size,j.people,j.runs,j.seed,j.checkpoint,j.branches,j.deadline,j.forecastInterval].every(Number.isFinite)||environment.I0>j.size)throw Error('Check experiment inputs; initial investment cannot exceed project size.');
 if(![j.people,j.runs,j.seed,j.branches].every(Number.isInteger))throw Error('People, replications, seed and continuations must be integers.');
 if(j.people<2&&j.scenarios.some(s=>s.capabilities.reviewRequired))throw Error('Mandatory code review requires at least two people.');
 if(j.branches*(j.runs+121)*j.scenarios.length>30000)throw Error('Use at most 30,000 forecast continuations per experiment; reduce replications or branches.');
 return j;
}
function status(s:string,bad=false){$('status').textContent=s;$('status').classList.toggle('error',bad)}
function setBusy(b:boolean){$<HTMLButtonElement>('run').disabled=b;$('cancel').hidden=!b;$('progress').hidden=!b;for(const x of Array.from(document.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement|HTMLTextAreaElement>('#scenarios input,#scenarios select,#scenarios button,.global input,#environment input,#environment select,#environment textarea,#environment button,#add,#reset,#share')))x.disabled=b;}
function run(){
 let j:Job;try{j=readJob()}catch(e){status(String(e),true);return}
 worker?.terminate();lastJob=j;rows=[];$('results').hidden=true;setBusy(true);
 const progress=$<HTMLProgressElement>('progress');progress.max=j.runs*j.scenarios.length;progress.value=0;
 status('Running simulations…');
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
function renderInvestment(){
 if(!lastJob)return;
 const j=lastJob, byTime=$<HTMLSelectElement>('investment-axis').value==='time', horizontal=(e:import('../model.js').Event)=>byTime?Number(e.day??e.E/j.people):e.E, showScope=$<HTMLInputElement>('investment-scope').checked;
 const series=j.scenarios.map((s,i)=>({name:s.name,color:colors[i%colors.length],run:rows.find(r=>r.scenario===i&&r.seed===j.seed&&r.comparison?.length)})).filter(s=>s.run);
 if(!series.length){$('investment').textContent='No project progress observations available.';return;}
 let xmax=1,ymax=1;
 for(const s of series)for(const e of s.run!.comparison!){xmax=Math.max(xmax,horizontal(e));ymax=Math.max(ymax,e.I+Number(e.P??0),showScope?e.T:0);}
 const x=(v:number)=>58+v/xmax*436,y=(v:number)=>242-v/ymax*204;
 let a=axes(xmax,ymax,byTime?'Elapsed time (days)':'Accumulated expenditure','Useful investment (units)');
 for(const s of series){
  const r=s.run!,events=r.comparison!;
  for(const key of (showScope?['T','IP','I']:['IP','I']) as ('T'|'IP'|'I')[]){
   const path=events.map((e,i)=>(i?'L':'M')+x(horizontal(e)).toFixed(2)+' '+y(key==='IP'?e.I+Number(e.P??0):e[key]).toFixed(2)).join(' ');
   a+='<path d="'+path+'" stroke="'+s.color+'" stroke-width="'+(key==='I'?2:1.4)+'" '+(key==='T'?'stroke-dasharray="5 4" opacity=".65"':key==='IP'?'stroke-dasharray="2 3" opacity=".8"':'')+' fill="none"><title>'+escape(s.name)+' — '+(key==='I'?'accepted investment':key==='IP'?'accepted + pending':'scope')+'</title></path>';
  }
  const end=events[events.length-1];a+='<circle cx="'+x(horizontal(end))+'" cy="'+y(end.I)+'" r="4" stroke="'+s.color+'" stroke-width="2" fill="'+(r.complete?s.color:'white')+'"><title>'+escape(s.name)+': '+fmt(end.I)+' investment at '+fmt(horizontal(end))+(byTime?' days; ':' expenditure; ')+(r.complete?'delivered':escape(r.reason??'incomplete'))+'</title></circle>';
 }
 $('investment').innerHTML=svg(a)+'<div class="legend">'+series.map(s=>'<span><i style="background:'+s.color+'"></i>'+escape(s.name)+(s.run!.complete?'':' (incomplete)')+'</span>').join('')+'</div>';
 $('investment-seed').textContent='Seed '+j.seed+' · Solid: accepted investment · Dotted: accepted + pending'+(showScope?' · Dashed: understood scope':'')+' · Filled endpoint: delivered · Hollow endpoint: incomplete';
}
$('investment-scope').onchange=renderInvestment;
$('investment-axis').onchange=renderInvestment;
function renderFinishCharts(){
 if(!lastJob)return;
 const j=lastJob,conditional=$<HTMLSelectElement>('finish-basis').value==='checkpoint';
 const deadline=j.deadline??30;
 const sets=j.scenarios.map((s,i)=>{
  const runs=rows.filter(r=>r.scenario===i);
  // Use the same first seed across strategies for conditional forecasts.
  const first=runs.find(r=>r.seed===j.seed);
  const samples=conditional?(first?.forecastSamples??[]):runs.map(r=>r.complete?r.days??Infinity:Infinity);
  return {name:s.name,color:colors[i%colors.length],samples,at:first?.forecastAt,summary:summarizeFinish(samples,deadline)};
 });
 const available=sets.filter(s=>s.samples.length);
 const legend='<div class="legend">'+sets.map(s=>'<span><i style="background:'+s.color+'"></i>'+escape(s.name)+'</span>').join('')+'</div>';
 if(!available.length){$('completion-probability').textContent='No samples available. Enable forecast continuations and reach the checkpoint, or choose project start.';$('finish-uncertainty').textContent='No finish-time distribution available.';return}
 let xmax=Math.max(1,deadline);
 for(const s of available)for(const d of s.samples)if(Number.isFinite(d))xmax=Math.max(xmax,d);
 xmax*=1.06;
 const x=(v:number)=>58+Math.max(0,Math.min(v,xmax))/xmax*436,y=(v:number)=>242-v*204;
 let a=axes(xmax,100,'Elapsed time (days)','Probability of delivery (%)');
 const dx=x(deadline);
 a+='<path d="M'+dx+' 38V242" stroke="#b45309" stroke-dasharray="5 4"/>'+text(dx,30,'Deadline: '+fmt(deadline,0),'text-anchor="middle"');
 for(const s of available){
  const p=completionCDF(s.samples);p.push({day:xmax,probability:s.summary.completed/s.summary.n});
  const path=p.map((v,i)=>(i?'L':'M')+x(v.day).toFixed(2)+' '+y(v.probability).toFixed(2)).join(' ');
  a+='<path d="'+path+'" stroke="'+s.color+'" stroke-width="2.5" fill="none"><title>'+escape(s.name)+': '+fmt(s.summary.probability*100,1)+'% by deadline; '+s.summary.completed+'/'+s.summary.n+' delivered</title></path>';
  a+='<circle cx="'+dx+'" cy="'+y(s.summary.probability)+'" r="4" fill="'+s.color+'"/>';
 }
 $('completion-probability').innerHTML=svg(a)+legend;
 const height=78+sets.length*62;
 let f='';
 for(let i=0;i<=4;i++){const day=xmax*i/4,px=x(day);f+='<path d="M'+px+' 25V'+(height-30)+'" stroke="#e2e9e3"/>'+text(px,height-12,fmt(day,0),'text-anchor="middle"');}
 f+='<path d="M'+dx+' 25V'+(height-30)+'" stroke="#b45309" stroke-dasharray="5 4"/>'+text(dx,16,'Deadline','text-anchor="middle"');
 sets.forEach((s,i)=>{
  const yy=45+i*62,q=s.summary;
  f+=text(58,yy-10,escape(s.name));
  if(!q.n){f+=text(58,yy+14,'No forecast samples');return}
  if(Number.isFinite(q.lo)){
   const lo=x(q.lo),hi=x(q.hi);f+='<path d="M'+lo+' '+(yy+9)+'H'+hi+'" stroke="'+s.color+'" stroke-width="5" stroke-linecap="round"/>';
   f+='<path d="M'+lo+' '+(yy+2)+'V'+(yy+16)+'" stroke="'+s.color+'" stroke-width="2"/>';
   if(Number.isFinite(q.hi))f+='<path d="M'+hi+' '+(yy+2)+'V'+(yy+16)+'" stroke="'+s.color+'" stroke-width="2"/>';
   else f+='<path d="M'+(hi-7)+' '+(yy+3)+'L'+hi+' '+(yy+9)+'L'+(hi-7)+' '+(yy+15)+'" stroke="'+s.color+'" fill="none"/>';
  }
  if(Number.isFinite(q.mean))f+='<circle cx="'+x(q.mean)+'" cy="'+(yy+9)+'" r="5" fill="'+s.color+'" stroke="white" stroke-width="1.5"><title>Mean of delivered samples: '+fmt(q.mean)+' days</title></circle>';
  f+=text(58,yy+32,'Mean '+fmt(q.mean)+' d · P10–P90 '+(Number.isFinite(q.lo)?fmt(q.lo):'not reached')+' – '+(Number.isFinite(q.hi)?fmt(q.hi):'not reached')+' · '+fmt(q.probability*100,0)+'% by deadline · '+q.completed+'/'+q.n+' delivered');
 });
 $('finish-uncertainty').innerHTML=svg(f,520,height);
 $('finish-note').textContent=conditional?'Forecasts from the first simulation (random seed '+j.seed+'); actual checkpoint days: '+sets.map(s=>s.name+' '+(s.at===undefined?'not reached':fmt(s.at))).join(', ')+'.':'Empirical distributions from project start, using all completed and non-completed replications.';
}
$('finish-basis').onchange=renderFinishCharts;
function renderEvolution(){
 if(!lastJob)return;
 const j=lastJob,deadline=j.deadline??30;
 const sets=j.scenarios.map((s,i)=>{
  const r=rows.find(r=>r.scenario===i&&r.seed===j.seed);
  return {name:s.name,color:colors[i%colors.length],points:forecastEvolution(r?.evolution??[],deadline,r?.complete?r.days:undefined)};
 });
 const available=sets.filter(s=>s.points.length);
 if(!j.branches||!available.length){$('evolving-finish').textContent='Enable forecast continuations and run the experiment.';$('evolving-deadline').textContent='No evolving forecasts available.';return;}
 const xmax=Math.max(1,...available.flatMap(s=>s.points.map(p=>p.day)))*1.04;
 const ymax=Math.max(1,deadline,xmax,...available.flatMap(s=>s.points.flatMap(p=>[p.mean,p.lo,p.hi].filter(Number.isFinite))))*1.04;
 const x=(v:number)=>58+v/xmax*436,y=(v:number)=>242-v/ymax*204,yp=(v:number)=>242-v*204;
 const legend='<div class="legend">'+sets.map(s=>'<span><i style="background:'+s.color+'"></i>'+escape(s.name)+'</span>').join('')+'</div>';
 let a=axes(xmax,ymax,'Current project day','Projected delivery day'),b=axes(xmax,100,'Current project day','Chance of meeting deadline (%)');
 a+='<path d="M58 '+y(deadline)+'H494" stroke="#b45309" stroke-dasharray="5 4"/>'+text(490,y(deadline)-5,'Deadline','text-anchor="end"');
 a+='<path d="M58 242L'+x(xmax)+' '+y(xmax)+'" stroke="#9ca3af" stroke-dasharray="3 4"/>';
 function path(points:{day:number;v:number}[],scale:(v:number)=>number){
  let d='',started=false;
  for(const p of points){if(!Number.isFinite(p.v)){started=false;continue;}d+=(started?' L':' M')+x(p.day).toFixed(2)+' '+scale(p.v).toFixed(2);started=true;}return d;
 }
 for(const s of available){
  const pts=s.points;
  // Draw only contiguous intervals with finite endpoints; omit unbounded ranges.
  let group:typeof pts=[];
  const flush=()=>{if(group.length>1){const polygon=[...group.map(p=>x(p.day)+','+y(p.hi)),...group.slice().reverse().map(p=>x(p.day)+','+y(p.lo))].join(' ');a+='<polygon points="'+polygon+'" fill="'+s.color+'" opacity=".13"/>';}group=[];};
  for(const p of pts){if(Number.isFinite(p.lo)&&Number.isFinite(p.hi))group.push(p);else flush();}flush();
  a+='<path d="'+path(pts.map(p=>({day:p.day,v:p.mean})),y)+'" stroke="'+s.color+'" stroke-width="2.3" fill="none"/>';
  b+='<path d="'+path(pts.map(p=>({day:p.day,v:p.probability})),yp)+'" stroke="'+s.color+'" stroke-width="2.3" fill="none"/>';
  for(const p of pts){
   const label=escape(s.name)+' · Day '+fmt(p.day)+' · '+fmt(p.probability*100,1)+'% by deadline · '+p.completed+'/'+p.n+' deliveries';
   if(Number.isFinite(p.mean))a+='<circle cx="'+x(p.day)+'" cy="'+y(p.mean)+'" r="2.5" fill="'+s.color+'"><title>'+label+' · mean finish '+fmt(p.mean)+'</title></circle>';
   b+='<circle cx="'+x(p.day)+'" cy="'+yp(p.probability)+'" r="2.5" fill="'+s.color+'"><title>'+label+'</title></circle>';
  }
 }
 $('evolving-finish').innerHTML=svg(a)+legend;$('evolving-deadline').innerHTML=svg(b)+legend;
 $('evolution-note').textContent='Matched seed '+j.seed+' · '+j.branches+' continuations per forecast · deadline day '+deadline+' · requested active-work interval '+(j.forecastInterval??1)+' day(s). Forecasts use effort checkpoints and actual elapsed observation times, including review waits, with an adaptive minimum interval for long projects (at most 121 scheduled samples per scenario, plus the explicit checkpoint). Curves end at actual delivery or the last observed forecast.';
}
function renderActivity(){
 if(!lastJob)return;
 const j=lastJob,average=$<HTMLSelectElement>('activity-mode').value==='average';
 const sets=j.scenarios.map((s,i)=>({name:s.name,runs:rows.filter(r=>r.scenario===i&&(average||r.seed===j.seed)&&r.activity).map(r=>r.activity!)}));
 const maxDay=Math.max(1,...sets.flatMap(s=>s.runs.map(r=>r.end))),count=80;
 const host=$('activity-charts');host.replaceChildren();
 for(const set of sets){
  const panel=el('div','activity-chart');panel.append(el('h4','',set.name));
  if(!set.runs.length){panel.append(el('p','hint','No observed simulation.'));host.append(panel);continue;}
  const vals=bucketActivity(set.runs,maxDay,count,average),width=436/count;
  const active=activeActivityRuns(set.runs,maxDay,count);
  let a=axes(maxDay,100,'Elapsed time (days)','Team capacity (%)');
  vals.forEach((v,i)=>{let base=0;v.forEach((n,k)=>{if(n>1e-9){const h=n*2.04;a+='<rect x="'+(58+i*width)+'" y="'+(242-(base+n)*2.04)+'" width="'+width+'" height="'+h+'" fill="'+activityColors[k]+'"><title>'+escape(activities[k])+': '+fmt(n)+'%'+(average?' · '+active[i]+'/'+set.runs.length+' observed runs active':'')+' · days '+fmt(i*maxDay/count)+'–'+fmt((i+1)*maxDay/count)+'</title></rect>';base+=n;}});});
  const chart=el('div');chart.innerHTML=svg(a);panel.append(chart);
  if(average){
   const activeChart=el('div');
   const y=(n:number)=>48-36*n/set.runs.length;
   let line='<path d="M58 12H494 M58 48H494" stroke="#e2e9e3" fill="none"/>'+text(50,16,String(set.runs.length),'text-anchor="end"')+text(50,52,'0','text-anchor="end"');
   line+='<path d="'+active.map((n,i)=>(i?'L':'M')+(58+i*width)+' '+y(n)+' H'+(58+(i+1)*width)).join(' ')+'" stroke="#586e65" stroke-width="1.6" fill="none"/>';
   active.forEach((n,i)=>{line+='<rect x="'+(58+i*width)+'" y="8" width="'+width+'" height="44" fill="transparent"><title>'+n+' of '+set.runs.length+' observed runs active · days '+fmt(i*maxDay/count)+'–'+fmt((i+1)*maxDay/count)+'</title></rect>';});
   line+=text(276,67,'Observed simulations active in each time bucket','text-anchor="middle"');
   activeChart.innerHTML=svg(line,520,73);panel.append(activeChart);
  }
  panel.append(el('p','hint',set.runs.filter(r=>r.complete).length+' of '+set.runs.length+' simulations delivered'+(average?'':' · '+fmt(set.runs[0].end)+' observed days')));host.append(panel);
 }
 $('activity-legend').innerHTML=activities.map((name,i)=>'<span><i style="background:'+activityColors[i]+'"></i>'+name+'</span>').join('');
 $('activity-note').textContent=average?'Activity shares among observed active simulations, weighted by active time in each bucket. Waiting remains an activity. The lower chart counts runs with any observed active time in each bucket; completed or truncated runs stop contributing. Late estimates may represent very few runs.':'First simulation for each strategy, using the same starting random seed. Blank space after the last observed action is not waiting.';
}
$('activity-mode').onchange=renderActivity;
function renderResults(){
 if(!lastJob)return;const j=lastJob,sets=j.scenarios.map((s,i)=>({name:s.name,color:colors[i%colors.length],all:rows.filter(r=>r.scenario===i),ok:rows.filter(r=>r.scenario===i&&r.complete)}));
 $('results').hidden=false;renderActivity();renderInvestment();renderFinishCharts();renderEvolution();const host=$('summary');host.replaceChildren();
 sets.forEach(s=>{const c=el('div','summarycard');c.style.setProperty('--accent',s.color);c.append(el('small','',s.name),el('strong','',fmt(mean(s.ok,'effort'))),el('small','','Mean expenditure · '+s.ok.length+'/'+s.all.length+' complete'));const reasons=new Map<string,number>();for(const r of s.all.filter(r=>!r.complete)){const reason=r.reason??'Unknown failure';reasons.set(reason,(reasons.get(reason)??0)+1)}for(const [reason,count] of reasons)c.append(el('div','failure-detail',count+' × '+reason));host.append(c)});
 const pts=sets.map(s=>({x:mean(s.ok,'effort'),y:mean(s.ok,'error'),s})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
 if(pts.length){const xmax=Math.max(1,...pts.map(p=>p.x))*1.15,ymax=Math.max(1,...pts.map(p=>p.y))*1.2;let a=axes(xmax,ymax,'Mean total expenditure','Mean absolute forecast error');pts.forEach((p,i)=>{const x=58+p.x/xmax*436,y=242-p.y/ymax*204;a+='<circle cx="'+x+'" cy="'+y+'" r="7" fill="'+p.s.color+'"><title>'+escape(p.s.name)+': '+fmt(p.x)+', '+fmt(p.y)+'</title></circle>'+text(x+10,y-9-i%2*8,escape(p.s.name));});$('scatter').innerHTML=svg(a)}else $('scatter').innerHTML='<div class="empty">No finite forecasts available. Enable continuations or lower the checkpoint.</div>';
 let bars='';const max=Math.max(1,...sets.map(s=>mean(s.ok,'effort')).filter(Number.isFinite));sets.forEach((s,i)=>{const y=20+i*48;bars+=text(5,y+10,escape(s.name));let x=5;for(const [k,c] of [['build','#647a96'],['detection','#188575'],['resolution','#d29a4e'],['reviewEffort','#a25b7b'],['other','#b8b8b8']] as const){const v=mean(s.ok,k),w=Number.isFinite(v)?v/max*440:0;bars+='<rect x="'+x+'" y="'+(y+17)+'" width="'+w+'" height="18" fill="'+c+'"><title>'+k+': '+fmt(v)+'</title></rect>';x+=w}bars+=text(x+5,y+31,fmt(mean(s.ok,'effort')));});$('bars').innerHTML=svg(bars,520,Math.max(90,sets.length*48+30))+'<div class="legend"><span><i style="background:#647a96"></i>Building</span><span><i style="background:#188575"></i>Detection</span><span><i style="background:#d29a4e"></i>Resolution</span><span><i style="background:#a25b7b"></i>Code review</span></div>';
 const cols:[string,keyof Run][]=[['Expenditure','effort'],['Days','days'],['Rework','rework'],['QA repair','qa'],['Reviewer effort','reviewEffort'],['Idle days','idleDays'],['Mean pending','meanPending'],['Open questions','open'],['Discovered questions','questions'],['Examinations','reviews'],['Forecast MAE','error'],['Interval width','width'],['Coverage','coverage'],['Branch completion','branchCompletion']];
 const table=$('metrics');table.replaceChildren();const head=document.createElement('tr');['Scenario','Completed',...cols.map(c=>c[0]),'Finite forecasts'].forEach(t=>head.append(el('th','',t)));table.append(head);sets.forEach(s=>{const tr=document.createElement('tr');tr.append(el('td','',s.name),el('td','',s.ok.length+'/'+s.all.length));cols.forEach(([_,k])=>{const v=mean(s.ok,k);tr.append(el('td','',k==='coverage'||k==='branchCompletion'?(Number.isFinite(v)?fmt(v*100,0)+'%':'—'):fmt(v)))});tr.append(el('td','',String(s.ok.filter(r=>Number.isFinite(r.error)).length)));table.append(tr)});
 const sel=$<HTMLSelectElement>('trace-select');sel.replaceChildren();sets.forEach((s,i)=>{if(s.ok.some(r=>r.events)){const opt=document.createElement('option');opt.value=String(i);opt.textContent=s.name;sel.append(opt)}});renderTrace();
}
function renderTrace(){const idx=Number($<HTMLSelectElement>('trace-select').value),r=rows.find(r=>r.scenario===idx&&r.events);if(!r?.events?.length){$('trace').textContent='No completed simulation.';return}const events=r.events,max=Math.max(1,r.days??1),R=lastJob?.people??1;let a=axes(max,100,'Elapsed time (days)','Confidence (%)');const series=[['CIwhat','#647a96','Existing what'],['CIhow','#a25b7b','Existing how'],['CFwhat','#167b69','Future what'],['CFhow','#a66c2b','Future how']] as const;for(const [key,color] of series){const path=events.map((e,i)=>(i?'L':'M')+(58+Number(e.day??e.E/R)/max*436).toFixed(2)+' '+(242-Number(e[key])*204).toFixed(2)).join(' ');a+='<path d="'+path+'" stroke="'+color+'" stroke-width="2" fill="none"/>';} $('trace').innerHTML=svg(a)+'<div class="legend">'+series.map(([_,color,label])=>'<span><i style="background:'+color+'"></i>'+label+'</span>').join('')+'<span>Seed '+r.seed+'</span></div>'}
$('trace-select').onchange=renderTrace;
$('run').onclick=run;$('cancel').onclick=()=>{worker?.terminate();worker=null;setBusy(false);status('Cancelled. Partial results are shown.');if(rows.length)renderResults()};
$('reset').onclick=()=>{splitParameters.clear();scenarios=defaultScenarios();environment=defaultEnvironment();renderEnvironment();for(const [k,v] of Object.entries({size:200,people:10,runs:24,seed:83000,checkpoint:100,branches:16,deadline:30,'forecast-interval':1}))$<HTMLInputElement>(k).value=String(v);renderScenarios();status('Defaults restored. Run a new experiment to update results.')};
$('add').onclick=()=>{if(scenarios.length>=6){status('Maximum six scenarios.');return}scenarios.push(newScenario('Balanced'));renderScenarios()};
$('share').onclick=()=>{try{const j=readJob();location.hash=encodeURIComponent(JSON.stringify(j));status('Configuration saved in the URL. Copy the browser address to share it.')}catch(e){status(String(e),true)}};
$('csv').onclick=()=>{const keys=['scenario','seed','complete','effort','days','rework','qa','open','questions','reviews','build','detection','resolution','reviewEffort','idleDays','meanPending','error','width','coverage','branchCompletion','reason'] as const;const quote=(v:unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';const csv=[keys.join(','),...rows.map(r=>keys.map(k=>quote(k==='scenario'?lastJob?.scenarios[r.scenario].name:r[k])).join(','))].join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='ca-experiment.csv';a.click();URL.revokeObjectURL(url)};
if(location.hash.length>1){try{const j=JSON.parse(decodeURIComponent(location.hash.slice(1))) as Omit<Job,'scenarios'> & {scenarios:Array<Scenario & {overrides?:Partial<Config>}>};if(Array.isArray(j.scenarios)&&j.scenarios.length>0&&j.scenarios.length<=6&&j.scenarios.every(s=>typeof s.name==='string'&&(s.strategy||s.overrides))){scenarios=j.scenarios.map(migrateScenario);const legacy=j.scenarios[0].overrides??{};const source=j.environment??legacy;environment=migrateEnvironment(source);if('c_range' in source||'c_range_B' in source||source.channels?.some(c=>'resolution' in c))status('Older configuration migrated: resolution work now depends on complexity.');else if('howShare' in source)status('Older configuration migrated: initial uncertainty and decay now use equal what/how weights.');else if(!('requirements_complexity' in source)||!('code_complexity' in source))status('Older configuration migrated to v0.17. Coupling maps to both complexities; former invalidation and valuation settings are removed. Results will differ.');for(const k of ['size','people','runs','seed','checkpoint','branches','deadline'] as const)if(Number.isFinite(j[k]))$<HTMLInputElement>(k).value=String(j[k]);if(Number.isFinite(j.forecastInterval))$<HTMLInputElement>('forecast-interval').value=String(j.forecastInterval);}}catch{status('Could not load shared configuration.',true)}}
renderEnvironment();renderScenarios();
