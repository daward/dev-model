import {parameterLabels,priorityDefinitions,complexityLabels} from './parameter-definitions.js';
import {activities,activityColors,bucketActivity,activeActivityRuns} from './activity.js';
import { defaults, legacyDetectionEffectiveness, type Config } from '../model.js';
import type { Run } from './worker.js';
import { completionCDF,summarizeFinish,forecastEvolution } from './forecast-charts.js';
import { sensitivityToPriority, priorityToSensitivity, defaultEnvironment, defaultScenarios, newScenario, strategies, applyStrategyPreset, capabilityPresets, defaultCapabilities, migrateScenario, migrateEnvironment, channelNames, type Job, type Scenario, type Environment } from './configuration.js';
import {categories,builtInPresets,values,apply,matchingPreset,presetScenario,playgroundScenarios,defaultJob,type Category,type PresetLibrary,type PresetValues} from './presets.js';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const colors=['#a66c2b','#647a96','#167b69','#a25b7b','#82703e','#406c85'];
let environment=defaultEnvironment(),scenarios=playgroundScenarios(), rows:Run[]=[], worker:Worker|null=null, lastJob:Job|null=null;
let resultOrigin='Default experiment', resultState='complete', runGeneration=0;
const fingerprint=(j:Job)=>JSON.stringify(j,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
function refreshResultContext(){const node=$('result-context');if(!lastJob)return;let changed=true;try{changed=fingerprint(readJob())!==fingerprint(lastJob)}catch{}const j=lastJob;node.textContent=resultOrigin+' · '+j.size+' building units · '+j.people+' people · '+j.runs+' simulations per scenario · seed '+j.seed+(resultState==='partial'?' · Partial results':resultState==='running'?' · Running…':'')+(changed?' · Configuration changed; run to update these results.':'');node.classList.toggle('stale',changed);}
type NumericField=[string,string,number,number];
const environmentFields:NumericField[]=[['CG','Required release confidence',.01,.999],['build_variability','Building variability',0,.99],['density','Question density',0,1],['requirements_complexity',complexityLabels.requirements_complexity,0,1],['code_complexity',complexityLabels.code_complexity,0,1],['confidence_decay','Confidence decay rate (per day, 10 people)',0,1],['I0','Initial accepted investment',0,1000]];
const strategyFields:NumericField[]=[...priorityDefinitions.slice(3).map((d):NumericField=>[d.symbol,d.label,.01,100]),['thetaR',priorityDefinitions[2].label,.01,100]];
const capabilityFields:NumericField[]=[['fR',parameterLabels.fR,0,100],['kR',parameterLabels.kR,.01,100],['kB',parameterLabels.kB,.01,100],['betaB',parameterLabels.betaB,0,1],['kDB',parameterLabels.kDB,0,1000],['fDB',parameterLabels.fDB,.000001,100],['tDB',parameterLabels.tDB,0,1000]];
const el=(tag:string,cls='',txt='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=txt;return x};
function numberField(target:object,[key,label,min,max]:NumericField,nullable=false){
 const l=el('label','',label),input=document.createElement('input'),data=target as Record<string,unknown>;
 input.type='number';input.min=String(min);input.max=String(max);input.step='any';input.required=!nullable;input.value=data[key]==null?'':String(data[key]);if(nullable)input.placeholder='Inherited / derived';input.oninput=()=>data[key]=nullable&&input.value===''?null:input.valueAsNumber;l.append(input);return l;
}
function renderEnvironment(){
 $('environment-advanced').replaceChildren(numberField(environment,['I0','Initial accepted investment',0,1000]),numberField(environment,['CI0','Initial existing confidence',.000001,1],true),numberField(environment,['CF0','Initial future confidence',.000001,1],true));
}
const storageKey='ca-custom-presets-v1';
let customPresets:Partial<PresetLibrary>={};
try{customPresets=JSON.parse(localStorage.getItem(storageKey)??'{}');for(const v of Object.values(customPresets.Capabilities??{}))v.team.channels=v.team.channels.map(c=>({...c,rate:c.rate>1?legacyDetectionEffectiveness(c.rate):c.rate}));for(const [name,v] of Object.entries(customPresets.Environment??{})){customPresets.Environment![name]={confidence_decay:v.confidence_decay,scope_change_magnitude:v.scope_change_magnitude??1};}}catch{}
function library():PresetLibrary{return Object.fromEntries(categories.map(k=>[k,{...builtInPresets[k],...customPresets[k]}])) as PresetLibrary;}
function selectField(target:object,key:string,label:string,options:string[]){const l=el('label','',label),input=document.createElement('select'),data=target as Record<string,unknown>;for(const v of options){const o=document.createElement('option');o.value=v;o.textContent=v.replaceAll('_',' ');input.append(o)}input.value=String(data[key]);input.onchange=()=>data[key]=input.value;l.append(input);return l}
function examinationPolicyFields(strategy:Scenario['strategy']):HTMLElement[]{
 const triggerLabel=el('label','','Detection policy'),trigger=document.createElement('select');
 trigger.setAttribute('aria-label','Detection policy');
 for(const [value,label] of [['economic','On demand (economic)'],['progress','Progress-based (required)'],['time','Time-based (required)']]){
  const option=document.createElement('option');option.value=value;option.textContent=label;trigger.append(option);
 }
 trigger.value=strategy.examination_trigger??'economic';triggerLabel.append(trigger);
 const intervalLabel=el('label'),intervalText=el('span'),interval=document.createElement('input');interval.type='number';interval.step='any';interval.min='.01';intervalLabel.append(intervalText,interval);
 const refresh=()=>{const mode=trigger.value;intervalLabel.hidden=mode==='economic';interval.disabled=mode==='economic';interval.required=mode!=='economic';interval.max=mode==='progress'?'100':'50000';intervalText.textContent=mode==='progress'?'Detection interval (% progress)':'Detection interval (days)';interval.setAttribute('aria-label',intervalText.textContent!);interval.value=String(strategy.examination_interval??'');};
 trigger.onchange=()=>{strategy.examination_trigger=trigger.value as Config['examination_trigger'];if(trigger.value==='economic')delete strategy.examination_interval;else strategy.examination_interval=trigger.value==='progress'?25:10;refresh();};
 interval.oninput=()=>{strategy.examination_interval=interval.valueAsNumber;};
 refresh();return [triggerLabel,intervalLabel];
}
const selectedNames=new WeakMap<Scenario,Partial<Record<Category,string>>>();
function selectedPreset(category:Category,s:Scenario,lib:PresetLibrary){
 const preferred=selectedNames.get(s)?.[category];
 if(preferred&&Object.prototype.hasOwnProperty.call(lib[category],preferred)&&matchingPreset(category,s,environment,{...lib,[category]:{[preferred]:lib[category][preferred]}}))return preferred;
 return matchingPreset(category,s,environment,lib);
}
function rememberPreset(s:Scenario,category:Category,name:string){selectedNames.set(s,{...selectedNames.get(s),[category]:name});}
function openPresetDrawer(category:Category,s:Scenario,trigger:HTMLSelectElement){
 const dialog=document.createElement('dialog');dialog.className='preset-drawer';dialog.setAttribute('aria-labelledby','preset-drawer-title');
 const form=document.createElement('form');form.className='preset-drawer-form';
 const header=el('header','preset-drawer-head'),heading=el('h2','','New '+category.toLowerCase()+' preset');heading.id='preset-drawer-title';
 const close=el('button','remove','×') as HTMLButtonElement;close.type='button';close.setAttribute('aria-label','Close preset editor');close.onclick=()=>dialog.close();header.append(heading,close);
 const body=el('div','preset-drawer-body'),nameLabel=el('label','','Preset name'),name=document.createElement('input');name.required=true;name.maxLength=80;name.placeholder='Give your preset a name';name.autocomplete='off';nameLabel.append(name);body.append(nameLabel,el('p','hint','Starting from the current settings for '+s.name+'.'));
 const v=values(category,s,environment),fields=el('div','fields');let controls:HTMLElement[]=[];
    if(category==='Environment'){
     const e=v as PresetValues['Environment'];
     controls=[numberField(e,['confidence_decay','Confidence decay rate (per day, 10 people)',0,1]),numberField(e,['scope_change_magnitude','Scope change magnitude (1 = normal)',0,10])];
    }else if(category==='Codebase'){
     controls=environmentFields.filter(f=>['requirements_complexity','code_complexity','density'].includes(f[0])).map(f=>numberField(v,f));
    }else if(category==='Process'){
     const p=v as PresetValues['Process'];
     controls=strategyFields.map(([key,title,min,max])=>{const data=p.strategy as unknown as Record<string,number>,proxy={value:sensitivityToPriority(data[key]??(key==='thetaIW'||key==='thetaIH'?data.thetaI:data.thetaF))},control=numberField(proxy,['value',title,min,max]);control.querySelector('input')!.oninput=()=>data[key]=priorityToSensitivity(control.querySelector('input')!.valueAsNumber);return control});
     const review=el('label','scope-toggle','Require code review'),check=document.createElement('input');check.type='checkbox';check.checked=!!p.review.reviewRequired;check.onchange=()=>p.review.reviewRequired=check.checked;review.prepend(check);
     const policyFields=examinationPolicyFields(p.strategy);
     const examinationPriorities=controls.slice(0,4);
     const refreshPriorities=()=>{const economic=(p.strategy.examination_trigger??'economic')==='economic';for(const label of examinationPriorities){label.hidden=!economic;label.querySelector('input')!.disabled=!economic;}};
     policyFields[0].querySelector('select')!.addEventListener('change',refreshPriorities);refreshPriorities();
     controls.push(...policyFields,...environmentFields.filter(f=>['CG'].includes(f[0])).map(f=>numberField(p.process,f)),selectField(p.process,'release_rule','Delivery rule',['strict','permissive']),review,...capabilityFields.filter(f=>['fDB','tDB'].includes(f[0])).map(f=>numberField(p.review,f)),selectField(p.strategy,'decision_policy','Release resolution order',['legacy','net_value']));
    }else{
     const c=v as PresetValues['Capabilities'];controls=[...capabilityFields.filter(f=>!['fDB','tDB'].includes(f[0])).map(f=>numberField(c.team,f)),numberField(c,['build_variability','Building variability',0,.99]),...channelNames.flatMap((n,k)=>[numberField(c.team.channels[k],['cost',n+' detection setup cost',0,100]),numberField(c.team.channels[k],['rate',n+' detection effectiveness (0–1)',0,1])])];
    }

 fields.append(...controls);body.append(fields);
 const error=el('p','error');error.setAttribute('role','alert');body.append(error);
 const footer=el('footer','preset-drawer-footer'),cancel=el('button','secondary','Cancel') as HTMLButtonElement,save=el('button','primary','Save and apply') as HTMLButtonElement;
 cancel.type='button';cancel.onclick=()=>dialog.close();save.type='submit';footer.append(cancel,save);form.append(header,body,footer);dialog.append(form);
 form.onsubmit=e=>{e.preventDefault();const key=name.value.trim();if(!key){error.textContent='Enter a preset name.';name.focus();return;}
 if(key.includes('\\u0000')||Object.prototype.hasOwnProperty.call(library()[category],key)||['__proto__','constructor','prototype'].includes(key)){error.textContent='That preset name is already in use. Choose another.';name.focus();return;}
 const next={...customPresets,[category]:{...customPresets[category],[key]:structuredClone(v)}} as Partial<PresetLibrary>;
 try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{error.textContent='Could not save the preset in this browser.';return;}
 customPresets=next;apply(category,s,v);rememberPreset(s,category,key);dialog.close();renderScenarios();status('Preset saved: '+key);
 };
 dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus();});
 document.body.append(dialog);dialog.showModal();name.focus();
}
function renderScenarios(){
 const host=$('scenarios');host.replaceChildren();
 scenarios.forEach((s,i)=>{
  const card=el('article','scenario');card.style.setProperty('--accent',colors[i%colors.length]);
  const head=el('div','scenariohead'),name=document.createElement('input');name.value=s.name;name.setAttribute('aria-label','Scenario name');name.oninput=()=>s.name=name.value;
  const remove=el('button','remove','×') as HTMLButtonElement;remove.setAttribute('aria-label','Remove scenario');remove.disabled=scenarios.length===1;remove.onclick=()=>{scenarios.splice(i,1);renderScenarios()};head.append(name,remove);card.append(head);
  for(const category of categories){
   const group=el('div','preset-group'),label=el('label','',category),select=document.createElement('select');select.setAttribute('aria-label',category+' preset');
   const lib=library(),current=selectedPreset(category,s,lib);
   if(!current){const unnamed=document.createElement('option');unnamed.value='';unnamed.textContent='Unsaved configuration';unnamed.disabled=true;select.append(unnamed);}
   for(const p of Object.keys(lib[category])){const o=document.createElement('option');o.textContent=p;select.append(o)}
   const custom=document.createElement('option');custom.value='\\u0000custom';custom.textContent='Custom…';select.append(custom);
   select.value=current;label.append(select);group.append(label);
   select.onchange=()=>{if(select.value===custom.value){select.value=selectedPreset(category,s,library());openPresetDrawer(category,s,select);}else{apply(category,s,library()[category][select.value]);rememberPreset(s,category,select.value);if(category==='Process')renderScenarios();}};
   if(category==='Process'){const mode=s.strategy.examination_trigger??'economic';const interval=s.strategy.examination_interval;group.append(el('small','hint',mode==='economic'?'Detection: on demand':mode==='progress'?'Scheduled detection: every '+interval+'% progress':'Scheduled detection: every '+interval+' days'));}
   card.append(group);
  }
  host.append(card);
 });
 refreshResultContext();
}
const num=(id:string)=>$(id) instanceof HTMLInputElement?$<HTMLInputElement>(id).valueAsNumber:NaN;
function readJob():Job{
 for(const x of Array.from(document.querySelectorAll<HTMLInputElement>('input[type=number]'))){if(!x.checkValidity()||(x.value!==''&&!Number.isFinite(x.valueAsNumber))||(x.value===''&&x.required))throw Error('Check numeric inputs and their ranges.');}
 for(const x of Array.from(document.querySelectorAll<HTMLTextAreaElement>('#scenarios textarea')))if(!x.checkValidity())throw Error('Check probability distributions.');

 const j={environment:structuredClone(environment),scenarios:structuredClone(scenarios),size:num('size'),people:num('people'),runs:num('runs'),seed:num('seed'),checkpoint:num('checkpoint'),branches:num('branches'),deadline:num('deadline'),forecastInterval:num('forecast-interval'),expenditure_multiplier:num('expenditure-limit')};
 if(![j.size,j.people,j.runs,j.seed,j.checkpoint,j.branches,j.deadline,j.forecastInterval,j.expenditure_multiplier].every(Number.isFinite)||environment.I0>j.size)throw Error('Check experiment inputs; initial investment cannot exceed project size.');
 if(![j.people,j.runs,j.seed,j.branches].every(Number.isInteger))throw Error('People, replications, seed and continuations must be integers.');
 if(j.people<2&&j.scenarios.some(s=>s.capabilities.reviewRequired))throw Error('Mandatory code review requires at least two people.');
 if(j.branches*(j.runs+121)*j.scenarios.length>30000)throw Error('Use at most 30,000 forecast continuations per experiment; reduce replications or branches.');
 return j;
}
function status(s:string,bad=false){$('status').textContent=s;$('status').classList.toggle('error',bad)}
function setBusy(b:boolean){$<HTMLButtonElement>('run').disabled=b;$('cancel').hidden=!b;$('progress').hidden=!b;for(const x of Array.from(document.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement|HTMLTextAreaElement>('#scenarios input,#scenarios select,#scenarios textarea,#scenarios button,.global input,#environment input,#environment select,#environment textarea,#environment button,#add,#reset,#share')))x.disabled=b;}
function run(){
 let j:Job;try{j=readJob()}catch(e){status(String(e),true);return}
 runGeneration++;worker?.terminate();lastJob=j;rows=[];resultOrigin='Current experiment';resultState='running';$('results').hidden=true;$('summary').replaceChildren();$('scatter').textContent='Running simulations…';$('comparison-explanation').textContent='';refreshResultContext();setBusy(true);
 const progress=$<HTMLProgressElement>('progress');progress.max=j.runs*j.scenarios.length;progress.value=0;
 status('Running simulations…');
 worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
 worker.onmessage=e=>{if(e.data.type==='run'){rows.push(e.data.row);progress.value=rows.length;status('Completed '+rows.length+' / '+progress.max+' replications');}else if(e.data.type==='done'){worker?.terminate();worker=null;setBusy(false);resultState='complete';status('Experiment finished. '+rows.filter(r=>r.complete).length+' of '+rows.length+' projects completed.');renderResults();}};
 worker.onerror=e=>{worker?.terminate();worker=null;setBusy(false);resultState='partial';status('Worker error: '+e.message,true);renderResults()};
 worker.postMessage(j);
}
const mean=(rr:Run[],k:keyof Run)=>{const v=rr.map(r=>r[k]).filter((x):x is number=>typeof x==='number'&&Number.isFinite(x));return v.length?v.reduce((a,b)=>a+b,0)/v.length:NaN};
const fmt=(v:number,d=1)=>Number.isFinite(v)?v.toFixed(d):'—';
const svg=(inner:string,w=520,h=290)=>'<svg role="img" viewBox="0 0 '+w+' '+h+'" xmlns="http://www.w3.org/2000/svg">'+inner+'</svg>';
const text=(x:number,y:number,t:string,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="11" fill="#586e65" '+extra+'>'+t+'</text>';
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const axes=(xmax:number,ymax:number,xlabel:string,ylabel:string)=>{let a='';for(let i=0;i<=4;i++){const x=58+i*109,y=242-i*51;a+='<path d="M58 '+y+'H494 M'+x+' 38V242" stroke="#e2e9e3" fill="none"/>'+text(x,258,fmt(xmax*i/4,xmax<4?2:xmax<20?1:0),'text-anchor="middle"')+text(50,y+4,fmt(ymax*i/4,ymax<4?2:ymax<20?1:0),'text-anchor="end"');}return a+text(276,280,xlabel,'text-anchor="middle"')+text(12,140,ylabel,'transform="rotate(-90 12 140)" text-anchor="middle"')};
function renderInvestment(){
 if(!lastJob)return;
 const j=lastJob, byTime=$<HTMLSelectElement>('investment-axis').value==='time', horizontal=(e:import('../model.js').Event)=>byTime?Number(e.day??e.expenditure/j.people):e.expenditure, showScope=$<HTMLInputElement>('investment-scope').checked;
 const series=j.scenarios.map((s,i)=>({name:s.name,color:colors[i%colors.length],run:rows.find(r=>r.scenario===i&&r.seed===j.seed&&r.comparison?.length)})).filter(s=>s.run);
 if(!series.length){$('investment').textContent='No project progress observations available.';return;}
 let xmax=1,ymax=1;
 for(const s of series)for(const e of s.run!.comparison!){xmax=Math.max(xmax,horizontal(e));ymax=Math.max(ymax,e.acceptedWork+Number(e.pendingWork??0),showScope?e.understoodScope:0);}
 const x=(v:number)=>58+v/xmax*436,y=(v:number)=>242-v/ymax*204;
 let a=axes(xmax,ymax,byTime?'Elapsed time (days)':'Accumulated expenditure','Useful investment (units)');
 for(const s of series){
  const r=s.run!,events=r.comparison!;
  for(const key of (showScope?['understoodScope','exposedWork','acceptedWork']:['exposedWork','acceptedWork']) as ('understoodScope'|'exposedWork'|'acceptedWork')[]){
   const path=events.map((e,i)=>(i?'L':'M')+x(horizontal(e)).toFixed(2)+' '+y(key==='exposedWork'?e.acceptedWork+Number(e.pendingWork??0):e[key]).toFixed(2)).join(' ');
   a+='<path d="'+path+'" stroke="'+s.color+'" stroke-width="'+(key==='acceptedWork'?2:1.4)+'" '+(key==='understoodScope'?'stroke-dasharray="5 4" opacity=".65"':key==='exposedWork'?'stroke-dasharray="2 3" opacity=".8"':'')+' fill="none"><title>'+escape(s.name)+' — '+(key==='acceptedWork'?'accepted investment':key==='exposedWork'?'accepted + pending':'scope')+'</title></path>';
  }
  const end=events[events.length-1];a+='<circle cx="'+x(horizontal(end))+'" cy="'+y(end.acceptedWork)+'" r="4" stroke="'+s.color+'" stroke-width="2" fill="'+(r.complete?s.color:'white')+'"><title>'+escape(s.name)+': '+fmt(end.acceptedWork)+' investment at '+fmt(horizontal(end))+(byTime?' days; ':' expenditure; ')+(r.complete?'delivered':escape(r.reason??'incomplete'))+'</title></circle>';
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
 $('evolution-note').textContent='Matched seed '+j.seed+' · '+j.branches+' continuations per forecast · deadline day '+deadline+' · requested active-work interval '+(j.forecastInterval??1)+((j.forecastInterval??1)===1?' day.':' days.')+' Forecasts use effort checkpoints and actual elapsed observation times, including review waits, with an adaptive minimum interval for long projects (at most 121 scheduled samples per scenario, plus the explicit checkpoint). Curves end at actual delivery or the last observed forecast.';
}
const activityLabel=(name:string)=>({'Existing what':'Detection: existing requirements','Existing how':'Detection: existing implementation','Future what':'Detection: future requirements','Future how':'Detection: future design'} as Record<string,string>)[name]??name;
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
  vals.forEach((v,i)=>{let base=0;v.forEach((n,k)=>{if(n>1e-9){const h=n*2.04;a+='<rect x="'+(58+i*width)+'" y="'+(242-(base+n)*2.04)+'" width="'+width+'" height="'+h+'" fill="'+activityColors[k]+'"><title>'+escape(activityLabel(activities[k]))+': '+fmt(n)+'%'+(average?' · '+active[i]+'/'+set.runs.length+' observed runs active':'')+' · days '+fmt(i*maxDay/count)+'–'+fmt((i+1)*maxDay/count)+'</title></rect>';base+=n;}});});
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
 $('activity-legend').innerHTML=activities.map((name,i)=>'<span><i style="background:'+activityColors[i]+'"></i>'+activityLabel(name)+'</span>').join('');
 $('activity-note').textContent=average?'Activity shares among observed active simulations, weighted by active time in each bucket. Waiting remains an activity. The lower chart counts runs with any observed active time in each bucket; completed or truncated runs stop contributing. Late estimates may represent very few runs.':'First simulation for each strategy, using the same starting random seed. Blank space after the last observed action is not waiting.';
}
$('activity-mode').onchange=renderActivity;
function renderResults(){
 if(!lastJob)return;const j=lastJob,sets=j.scenarios.map((s,i)=>({name:s.name,color:colors[i%colors.length],all:rows.filter(r=>r.scenario===i),ok:rows.filter(r=>r.scenario===i&&r.complete)}));
 $('results').hidden=false;renderActivity();renderInvestment();renderFinishCharts();renderEvolution();const host=$('summary');host.replaceChildren();refreshResultContext();
 sets.forEach((s,i)=>{const c=el('div','summarycard');c.style.setProperty('--accent',s.color);c.append(el('b','',s.name),el('strong','',fmt(mean(s.ok,'effort'))),el('small','','Expenditure (person-days)'),el('strong','forecast-metric',fmt(mean(s.ok,'error'))),el('small','','Forecast MAE (person-days)'),el('small','summary-completion',s.ok.length+'/'+s.all.length+' complete'));const scenario=j.scenarios[i];if(scenario){const names=categories.map(k=>k+': '+(matchingPreset(k,scenario,j.environment,builtInPresets)||'Custom'));c.append(el('small','summary-presets',names.join(' · ')));}const reasons=new Map<string,number>();for(const r of s.all.filter(r=>!r.complete)){const reason=r.reason??'Unknown failure';reasons.set(reason,(reasons.get(reason)??0)+1)}for(const [reason,count] of reasons)c.append(el('div','failure-detail',count+' × '+(reason==='resource limit'?'expenditure limit reached ('+(j.expenditure_multiplier??10)+'×)':reason)));host.append(c)});
 const isDefault=fingerprint(j)===fingerprint(defaultJob());$('comparison-explanation').textContent=isDefault?'These are illustrative presets, not a controlled comparison. Waterfall schedules detection at 25% progress milestones, Agile every 10 elapsed days, and CA on demand with improved detection and resolution capabilities. Both detection timing and capabilities differ; the gap cannot be attributed to process alone. Means are conditional on delivery; forecast error requires finite forecasts.':'Means are conditional on delivery; forecast error requires finite forecasts. Presets and project parameters are those used for the displayed run.';
 const pts=sets.map(s=>({x:mean(s.ok,'effort'),y:mean(s.ok,'error'),s})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
 if(pts.length){const xmax=Math.max(1,...pts.map(p=>p.x))*1.15,ymax=Math.max(1,...pts.map(p=>p.y))*1.2;let a=axes(xmax,ymax,'Expenditure (person-days)','Forecast MAE (person-days)');pts.forEach((p,i)=>{const x=58+p.x/xmax*436,y=242-p.y/ymax*204;a+='<circle cx="'+x+'" cy="'+y+'" r="7" fill="'+p.s.color+'"><title>'+escape(p.s.name)+': '+fmt(p.x)+', '+fmt(p.y)+'</title></circle>'+text(x>420?x-10:x+10,y-9-i%2*8,escape(p.s.name),x>420?'text-anchor="end"':'');});$('scatter').innerHTML=svg(a)}else $('scatter').innerHTML='<div class="empty">No finite forecasts available. Enable continuations or lower the checkpoint.</div>';
 let bars='';const max=Math.max(1,...sets.map(s=>mean(s.ok,'effort')).filter(Number.isFinite));sets.forEach((s,i)=>{const y=20+i*48;bars+=text(5,y+10,escape(s.name));let x=5;for(const [k,c] of [['build','#647a96'],['detection','#188575'],['resolution','#d29a4e'],['reviewEffort','#a25b7b'],['idle','#b8b8b8']] as const){const v=mean(s.ok,k),w=Number.isFinite(v)?v/max*440:0;bars+='<rect x="'+x+'" y="'+(y+17)+'" width="'+w+'" height="18" fill="'+c+'"><title>'+k+': '+fmt(v)+'</title></rect>';x+=w}bars+=text(x+5,y+31,fmt(mean(s.ok,'effort')));});$('bars').innerHTML=svg(bars,520,Math.max(90,sets.length*48+30))+'<div class="legend"><span><i style="background:#647a96"></i>Building</span><span><i style="background:#188575"></i>Detection</span><span><i style="background:#d29a4e"></i>Resolution</span><span><i style="background:#a25b7b"></i>Code review</span><span><i style="background:#b8b8b8"></i>Idle capacity</span></div>';
 const cols:[string,keyof Run][]=[['Expenditure (person-days)','effort'],['Elapsed days','days'],['Rework (building units)','rework'],['QA repair (building units)','qa'],['Reviewer effort (person-days)','reviewEffort'],['Idle capacity (person-days)','idle'],['Fully idle days','idleDays'],['Mean pending work','meanPending'],['Open questions','open'],['Questions discovered','questions'],['Detection sessions','reviews'],['Forecast MAE (person-days)','error'],['Interval width (person-days)','width'],['Coverage','coverage'],['Branch completion','branchCompletion']];
 const table=$('metrics');table.replaceChildren();const head=document.createElement('tr');['Scenario','Completed',...cols.map(c=>c[0]),'Finite forecasts'].forEach(t=>head.append(el('th','',t)));table.append(head);sets.forEach(s=>{const tr=document.createElement('tr');tr.append(el('td','',s.name),el('td','',s.ok.length+'/'+s.all.length));cols.forEach(([_,k])=>{const v=mean(s.ok,k);tr.append(el('td','',k==='coverage'||k==='branchCompletion'?(Number.isFinite(v)?fmt(v*100,0)+'%':'—'):fmt(v)))});tr.append(el('td','',String(s.ok.filter(r=>Number.isFinite(r.error)).length)));table.append(tr)});
 const sel=$<HTMLSelectElement>('trace-select');sel.replaceChildren();sets.forEach((s,i)=>{if(s.ok.some(r=>r.events)){const opt=document.createElement('option');opt.value=String(i);opt.textContent=s.name;sel.append(opt)}});renderTrace();
}
function renderTrace(){const idx=Number($<HTMLSelectElement>('trace-select').value),r=rows.find(r=>r.scenario===idx&&r.events);if(!r?.events?.length){$('trace').textContent='No completed simulation.';return}const events=r.events,max=Math.max(1,r.days??1),R=lastJob?.people??1;let a=axes(max,100,'Elapsed time (days)','Confidence (%)');const series=[['existingWhatConfidence','#647a96','Existing what'],['existingHowConfidence','#a25b7b','Existing how'],['futureWhatConfidence','#167b69','Future what'],['futureHowConfidence','#a66c2b','Future how']] as const;for(const [key,color] of series){const path=events.map((e,i)=>(i?'L':'M')+(58+Number(e.day??e.expenditure/R)/max*436).toFixed(2)+' '+(242-Number(e[key])*204).toFixed(2)).join(' ');a+='<path d="'+path+'" stroke="'+color+'" stroke-width="2" fill="none"/>';} $('trace').innerHTML=svg(a)+'<div class="legend">'+series.map(([_,color,label])=>'<span><i style="background:'+color+'"></i>'+label+'</span>').join('')+'<span>Seed '+r.seed+'</span></div>'}
$('trace-select').onchange=renderTrace;
$('run').onclick=run;$('cancel').onclick=()=>{worker?.terminate();worker=null;setBusy(false);resultState='partial';status('Cancelled. Partial results are shown.');renderResults()};
$('reset').onclick=()=>{scenarios=playgroundScenarios();environment=defaultEnvironment();renderEnvironment();for(const [k,v] of Object.entries({size:200,people:10,runs:24,seed:83000,checkpoint:100,branches:16,deadline:30,'forecast-interval':1,'expenditure-limit':10}))$<HTMLInputElement>(k).value=String(v);renderScenarios();status('Defaults restored. Run a new experiment to update results.')};
$('add').onclick=()=>{if(scenarios.length>=6){status('Maximum six scenarios.');return}scenarios.push(presetScenario('Scenario '+(scenarios.length+1)));renderScenarios()};
$('share').onclick=()=>{try{const j=readJob();location.hash=encodeURIComponent(JSON.stringify(j));status('Configuration saved in the URL. Copy the browser address to share it.')}catch(e){status(String(e),true)}};
$('csv').onclick=()=>{const keys=['scenario','seed','complete','effort','days','rework','qa','open','questions','reviews','build','detection','resolution','reviewEffort','idleDays','meanPending','error','width','coverage','branchCompletion','reason'] as const;const quote=(v:unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';const csv=[keys.join(','),...rows.map(r=>keys.map(k=>quote(k==='scenario'?lastJob?.scenarios[r.scenario].name:r[k])).join(','))].join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='ca-experiment.csv';a.click();URL.revokeObjectURL(url)};
if(location.hash.length>1){try{const j=JSON.parse(decodeURIComponent(location.hash.slice(1))) as Omit<Job,'scenarios'> & {scenarios:Array<Scenario & {overrides?:Partial<Config>}>};if(Array.isArray(j.scenarios)&&j.scenarios.length>0&&j.scenarios.length<=6&&j.scenarios.every(s=>typeof s.name==='string'&&(s.strategy||s.overrides))){scenarios=j.scenarios.map(migrateScenario);const legacy=j.scenarios[0].overrides??{};const source=j.environment??legacy;environment=migrateEnvironment(source);if('c_range' in source||'c_range_B' in source)status('Older configuration migrated: resolution work now depends on complexity.');else if('nI' in source||'nF' in source||'nB' in source||'channels' in source)status('Older scope distributions replaced by the normal scope change magnitude; results may differ.');else if('howShare' in source)status('Older configuration migrated: initial uncertainty and decay now use equal what/how weights.');else if(!('requirements_complexity' in source)||!('code_complexity' in source))status('Older configuration migrated to v0.17. Coupling maps to both complexities; former invalidation and valuation settings are removed. Results will differ.');for(const k of ['size','people','runs','seed','checkpoint','branches','deadline'] as const)if(Number.isFinite(j[k]))$<HTMLInputElement>(k).value=String(j[k]);if(Number.isFinite(j.expenditure_multiplier))$<HTMLInputElement>('expenditure-limit').value=String(j.expenditure_multiplier);if(Number.isFinite(j.forecastInterval))$<HTMLInputElement>('forecast-interval').value=String(j.forecastInterval);}}catch{status('Could not load shared configuration.',true)}}
renderEnvironment();renderScenarios();

// The immutable, versioned preview is generated by the same executor as live runs.
// A shared configuration is run instead of showing unrelated default results.
document.addEventListener('input',refreshResultContext);
document.addEventListener('change',refreshResultContext);
// Historical preview files use the event names of their generating model.
const previewEventFields: Record<string, string> = {
  E: 'expenditure',
  I: 'acceptedWork',
  T: 'understoodScope',
  P: 'pendingWork',
  CI: 'existingConfidence',
  CF: 'futureConfidence',
  CIwhat: 'existingWhatConfidence',
  CIhow: 'existingHowConfidence',
  CFwhat: 'futureWhatConfidence',
  CFhow: 'futureHowConfidence',
};

function readPreviewEvents(events: import('../model.js').Event[]) {
  return events.map(event => Object.fromEntries(
    Object.entries(event).map(([name, value]) =>
      [previewEventFields[name] ?? name, value]),
  ) as import('../model.js').Event);
}

async function loadInitialExperiment(){
 if(location.hash.length>1){run();return;}
 const generation=runGeneration;
 try{
  const response=await fetch(new URL('../default-experiment.json',import.meta.url));if(!response.ok)throw Error('Preview unavailable');
  const data=JSON.parse(await response.text(),(_k,v)=>v&&typeof v==='object'&&'$nonfinite' in v?Number(v.$nonfinite):v) as {job:Job,rows:Run[],provenance?:{modelVersion:string}};
  if(generation!==runGeneration)return;
  if(fingerprint(data.job)!==fingerprint(defaultJob())||data.rows.length!==data.job.runs*data.job.scenarios.length)throw Error('Preview configuration mismatch');
  lastJob=data.job;
  rows=data.rows.map(row=>({
    ...row,
    ...(row.events?{events:readPreviewEvents(row.events)}:{}),
    ...(row.comparison?{comparison:readPreviewEvents(row.comparison)}:{}),
  }));resultOrigin='Default experiment'+(data.provenance?' (model v'+data.provenance.modelVersion+')':'');resultState='complete';renderResults();
 }catch{if(generation===runGeneration)run();}
}
void loadInitialExperiment();


