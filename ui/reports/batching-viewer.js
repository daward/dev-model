import {decorateVocabulary,compactChart,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
const titles=['The economics of batching','How far can Waterfall go?','How far can Agile go?','Make examination cheaper','Make examination more effective','Remove the schedule','What we learned'];
const stagesColors=['#697f92','#ba7843','#397eb2','#247d70','#7056a1'];
const policyColors=['#397eb2','#ba7843','#247d70'];
const fmt=(v,d=1)=>v==null?'—':Number(v).toFixed(d);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const familyNames={progress:'Waterfall-style gates',time:'Agile-style cycles'};
const shortNames={progress:'Progress gates',time:'Time cycles'};
const unit={progress:'%',time:' d'};
const costLabel=c=>({4:'4 PD',1:'1 PD',.25:'2 h',.015625:'7.5 min'})[c]??String(c)+' PD';
const stageLabel=s=>costLabel(s.cost)+' / rate '+s.rate;
const costText=s=>costLabel(s.cost)+' fixed overhead, rate '+s.rate;
const table=(headers,rows)=>'<div class="tablewrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const note=s=>'<p class="hint">'+s+'</p>';
const legend=series=>'<div class="legend">'+series.map(s=>'<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>').join('')+'</div>';
let data,page=0,family='progress';
const fromHash=()=>{const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;};
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const text=(x,y,s,extra='')=>'<text x="'+x+'" y="'+y+'" fill="#425e58" font-size="12" '+extra+'>'+esc(s)+'</text>';
const line=(x1,y1,x2,y2,extra='')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" '+extra+'/>';
const complete=r=>r.completed===r.attempted;
const value=r=>complete(r)?r.adjusted:null;
const minrow=rows=>rows.filter(complete).reduce((a,b)=>!a||b.adjusted<a.adjusted?b:a,null);
const maxrow=rows=>rows.filter(complete).reduce((a,b)=>!a||b.adjusted>a.adjusted?b:a,null);
function plot(labels,series,axis,{min,max,ticks=4,yTitle='Mean delivery + estimated corrective building (PD)',labelLines=false}={}){
 const w=root.clientWidth<=780?Math.max(250,root.clientWidth-50):820,h=w<500?250:310;
 const l=w<500?42:55,r=w-(labelLines?30:18),t=16,b=h-(labelLines?52:32);
 const vals=series.flatMap(s=>s.values).filter(Number.isFinite);
 if(min==null)min=Math.floor(Math.min(...vals)/10)*10;
 if(max==null)max=Math.ceil(Math.max(...vals)/10)*10;
 if(max<=min)max=min+10;
 const x=i=>l+5+i*(r-l-10)/Math.max(1,labels.length-1),y=v=>b-(v-min)/(max-min)*(b-t);
 let svg='';
 for(let i=0;i<=ticks;i++){const v=min+(max-min)*i/ticks;svg+=line(l,y(v),r,y(v),'stroke="#dce6e2"')+text(l-6,y(v)+4,fmt(v,v<10?1:0),'text-anchor="end"');}
 labels.forEach((label,i)=>{
  const lines=labelLines?label.split(' / '):[label];
  lines.forEach((str,j)=>svg+=text(x(i),b+18+j*14,str,'text-anchor="middle"'+(w<500?' style="font-size:10px"':'')));
 });
 series.forEach(s=>{let prev=null;s.values.forEach((v,i)=>{
  if(v==null){prev=null;return;}const cx=x(i),cy=y(v);
  if(prev)svg+=line(...prev,cx,cy,'stroke="'+s.color+'" stroke-width="2.5"');
  svg+='<circle cx="'+cx+'" cy="'+cy+'" r="4" fill="'+s.color+'"><title>'+esc(s.name+', '+labels[i]+': '+fmt(v))+'</title></circle>';
  prev=[cx,cy];
 });if(s.selected!=null&&s.values[s.selected]!=null){svg+='<circle cx="'+x(s.selected)+'" cy="'+y(s.values[s.selected])+'" r="8" fill="none" stroke="'+s.color+'" stroke-width="1.6"><title>Selected using independent training seeds</title></circle>';}});
 return compactChart(svg,yTitle,w,h,axis,yTitle)+legend(series);
}
const domain=()=>{const a=data.stages.flatMap(s=>[value(s.economic),...Object.values(s.byFamily).flatMap(g=>g.validation.map(value))]).filter(Number.isFinite);return {min:Math.floor(Math.min(...a)/20)*20,max:Math.ceil(Math.max(...a)/20)*20};};
const tabs=()=>'<div class="report-tabs" role="tablist" aria-label="Scheduled examination family">'+Object.entries(familyNames).map(([f,n])=>'<button role="tab" data-family="'+f+'" aria-selected="'+(family===f)+'">'+n+'</button>').join('')+'</div>';
function curves(f,indices){
 const labels=data.families[f].map(x=>x+unit[f]);
 const series=indices.map(i=>{const s=data.stages[i],g=s.byFamily[f];return {name:stageLabel(s),color:stagesColors[i],values:g.validation.map(value),selected:g.validation.findIndex(r=>r.interval===g.selectedInterval)};});
 return plot(labels,series,f==='progress'?'Progress between scheduled examination opportunities':'Elapsed days between scheduled examination opportunities',domain())+
 note('Outlined circles mark schedules selected on '+data.trainingN+' separate training seeds; all plotted means use '+data.validationN+' matched validation seeds. Smaller intervals run left to right.')+
 table(['Interval',...indices.map(i=>stageLabel(data.stages[i]))],labels.map((label,j)=>[label,...indices.map(i=>{const r=data.stages[i].byFamily[f].validation[j];return complete(r)?fmt(r.adjusted):r.completed+'/'+r.attempted;})]));
}
const selected=(s,f)=>s.byFamily[f].selected;
const spread=(s,f)=>maxrow(s.byFamily[f].validation).adjusted-minrow(s.byFamily[f].validation).adjusted;
const interval=(s,f)=>s.byFamily[f].selectedInterval+unit[f];
const paired=(s,f)=>{const p=s.pairs[f];return fmt(p.mean)+' ['+fmt(p.lo)+', '+fmt(p.hi)+']';};
function render(){
 const a=data.stages[0],b=data.stages[1],c=data.stages[2],d=data.stages[3],e=data.stages[4];
 let body='';
 if(page===0)body='<div class="intro"><p>Waterfall and Agile both batch the work of finding mistakes and misunderstandings. If examination is expensive, there is good reason not to interrupt building every time there might be something to learn. But how far can we improve the economics by changing the size of the batch?</p><p>We start with progress-based gates, then time-based iterations. We make examination cheaper and more effective, keeping the project and the team’s other capabilities unchanged. Finally we remove the schedule entirely and compare with the best screened schedules at the same examination capabilities.</p></div><div class="formula"><strong>What we measure:</strong> delivery expenditure plus estimated remaining corrective building effort. Lower is better. This is not a full lifecycle cost.</div>'+note(data.size+' true building units · '+data.people+' people · strict release · normal environment · neutral examination priority · Senior build, code review and resolution capabilities throughout. We isolate gate timing, so both scheduled families use the same underlying work organization and story size; these are Waterfall- and Agile-style examination policies, not full process presets.');
 if(page===1)body='<p>Start with a Waterfall-style gate at 100% of understood implementation progress, then open examination opportunities more frequently. Fixed examination overhead is '+costLabel(a.cost)+' and effectiveness is '+a.rate+'. Across the entire tested range, mean expenditure varies by only <strong>'+fmt(spread(a,'progress'))+' person-days</strong>.</p>'+curves('progress',[0])+'<p>Making the gates smaller is not enough: an open gate does not require an examination if its expected benefit does not justify its cost.</p>';
 if(page===2)body='<p>Now replace progress gates with the time-based reviews characteristic of Agile. All other parameters are identical. Across intervals from 40 days to 0.1 days, mean expenditure varies by only <strong>'+fmt(spread(a,'time'))+' person-days</strong>.</p>'+curves('time',[0])+'<p>The schedule determines when the team may examine. It does not make expensive examination economical.</p>';
 if(page===3)body='<p>Instead of making the team interrupt building more often, make the interruption less expensive. We reduce fixed examination overhead from 4 person-days to 1 person-day and then 2 person-hours. Examination effectiveness stays at 50.</p>'+tabs()+curves(family,[0,1,2])+'<p>On the independently selected '+shortNames[family].toLowerCase()+', mean expenditure falls from <strong>'+fmt(selected(a,family).adjusted)+' to '+fmt(selected(c,family).adjusted)+' PD</strong>. Changing the cost of obtaining knowledge matters much more here than changing the original cadence.</p>';
 if(page===4)body='<p>With the same 2-hour fixed examination overhead, double the examination rate from 50 to 100. Then make the more effective examination cheaper still, at 7.5 person-minutes of fixed overhead. Resolution and building capabilities have not changed.</p>'+tabs()+curves(family,[2,3,4])+'<p>The selected schedules cost '+fmt(selected(c,family).adjusted)+', '+fmt(selected(d,family).adjusted)+' and '+fmt(selected(e,family).adjusted)+' PD respectively. The curves now show a greater consequence of letting work accumulate in long batches, and the smallest tested intervals are not necessarily best.</p>';
 if(page===5){
  const keys=['progress','time'];
  const series=[...keys.map((f,i)=>({name:shortNames[f]+' (selected)',color:policyColors[i],values:data.stages.map(s=>value(selected(s,f)))})),{name:'On-demand examination',color:policyColors[2],values:data.stages.map(s=>value(s.economic))}];
  body='<p>Now remove the schedule. The economic rule chooses when to examine, using the same examination capabilities as each scheduled control. At high cost it loses; at the lower tested costs it spends less than either screened schedule.</p>'+plot(data.stages.map(stageLabel),series,'Fixed overhead / examination rate',{...domain(),labelLines:true})+
 table(['Fixed overhead / rate','Progress gate','Time cycle','On demand (PD)','Progress − on demand (95% interval)','Time − on demand (95% interval)'],data.stages.map(s=>[stageLabel(s),interval(s,'progress')+' · '+fmt(selected(s,'progress').adjusted)+' PD',interval(s,'time')+' · '+fmt(selected(s,'time').adjusted)+' PD',fmt(s.economic.adjusted),paired(s,'progress'),paired(s,'time')]))+
 note('All schedules selected on training seeds, compared on separate matched validation seeds. Positive paired differences favor on demand; 95% bootstrap intervals quantify Monte Carlo variation, not real-world uncertainty. The scheduled and on-demand policies also use different internal examination decision rules in v0.24, so this compares complete policies, not timing alone.');
 }
 if(page===6){
  const series=[{name:'On-demand examination',color:policyColors[2],values:data.stages.map(s=>s.economic.meanGap)}];
  const wins=data.stages.filter(s=>s.pairs.progress.lo>0&&s.pairs.time.lo>0).length;
  body='<p>Without prescribing smaller batches, the economically triggered team builds an average of <strong>'+fmt(a.economic.meanGap)+' units between examinations at high cost</strong>, falling to <strong>'+fmt(e.economic.meanGap)+' units</strong> at the lowest tested cost. It is the economics of examining that change its behavior.</p>'+plot(data.stages.map(stageLabel),series,'Fixed overhead / examination rate',{min:0,max:Math.ceil(Math.max(...series[0].values)/20)*20,labelLines:true,yTitle:'Mean gross building units between examinations'})+
  '<p>In '+wins+' of '+data.stages.length+' tested capability settings, the paired intervals favor on-demand examination over both independently screened schedules. That supports the progression from economically limited batching to more continuous examination in this workload. It does not establish a universal advantage, and it does not imply that all scheduled reviews are unnecessary.</p>'+
  note('Model experiment, not observed team data. '+data.simulations.toLocaleString()+' attempted simulations. '+data.stages.flatMap(s=>[s.economic,...Object.values(s.byFamily).flatMap(g=>[...g.train,...g.validation])]).filter(r=>!complete(r)).length+' incomplete configurations. Fixed overhead conversions assume an 8-hour person-day. <a href="./economics-of-batching.json">Configurations and per-seed results (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-batching-report.mjs">Reproduce experiment</a>.');
 }
 body=evidenceLayout(body);
 root.innerHTML='<article class="report-frame"><div class="report-top"><span class="eyebrow">REPORT 05 / THE ECONOMICS OF BATCHING</span><span><button id="fullscreen" class="secondary" aria-label="Toggle fullscreen">Full screen</button> <span class="hint">'+(page+1)+' / '+titles.length+'</span></span></div><div class="report-progress"><i style="width:'+((page+1)/titles.length*100)+'%"></i></div><section class="report-slide"><h1>'+titles[page]+'</h1>'+body+'</section><div class="report-bottom"><nav class="report-dots" aria-label="Report slides">'+titles.map((t,i)=>'<button data-slide="'+i+'" title="'+esc(t)+'" aria-label="'+esc(t)+'" '+(i===page?'aria-current="step"':'')+'>'+(i+1)+'</button>').join('')+'</nav></div><button id="prev" class="report-arrow report-prev" aria-label="Previous slide" '+(page===0?'disabled':'')+'>‹</button><button id="next" class="report-arrow report-next" aria-label="Next slide" '+(page===titles.length-1?'disabled':'')+'>›</button></article>';
 decorateVocabulary(root);
}
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='prev')go(page-1);else if(b.id==='next')go(page+1);else if(b.id==='fullscreen'){if(document.fullscreenElement)document.exitFullscreen?.();else root.requestFullscreen?.();}else if(b.dataset.slide!=null)go(Number(b.dataset.slide));else if(b.dataset.family){family=b.dataset.family;render();}});
let previousWidth=root.clientWidth;
new ResizeObserver(()=>{if(previousWidth!==root.clientWidth){previousWidth=root.clientWidth;if(data)render();}}).observe(root);
window.addEventListener('hashchange',()=>{page=fromHash();render();window.scrollTo(0,0);if(document.fullscreenElement)root.scrollTop=0;});
window.addEventListener('keydown',e=>{if(root.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='ArrowRight'){e.preventDefault();go(page+1);}if(e.key==='ArrowLeft'){e.preventDefault();go(page-1);}});
try{const res=await fetch('./economics-of-batching.json');if(!res.ok)throw Error('Could not load report data');data=await res.json();page=fromHash();render();}catch(e){root.textContent='Unable to load report: '+e.message;}
