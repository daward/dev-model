import {installReportSwipe,decorateVocabulary,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
const titles=['Batching is rational when detection is expensive.','Smaller batches help — until they don’t.','More frequent detection isn’t always better.','Cheaper detection changes the optimal batch.','Better detection makes smaller batches viable.','On demand wins when detection is cheap.','Continuous detection emerges on its own.','What did we learn?'];
const stageColors=['#677d91','#ba7843','#397eb2','#247d70','#7855a2'];
const policyColors=['#397eb2','#ba7843','#247d70'];
const fmt=(v,d=0)=>v==null?'—':Number(v).toFixed(d);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const scheduleLabel=(n,f)=>f==='progress'?n+'%':n+(n===1?' day':' days');
const costLabel=c=>({4:'4 person-days',1:'1 person-day',.25:'2 person-hours',.015625:'7.5 person-minutes'})[c];
const stageLabel=s=>costLabel(s.cost)+(s.rate===100?' · 2× effectiveness':'');
const shortStage=s=>({4:'4 days',1:'1 day',.25:'2 hours',.015625:'7.5 min'})[s.cost]+' / '+(s.rate===100?'2×':'1×');
const familyNames={progress:'Waterfall',time:'Agile'};
const note=s=>'<details class="story-method"><summary>Experiment methodology</summary><p>'+s+'</p></details>';
const focal=(number,label,context)=>'<div class="story-focal"><strong class="story-number">'+esc(number)+'</strong><div><strong>'+esc(label)+'</strong><p>'+esc(context)+'</p></div></div>';
const comparisonFocal=(actual,baseline)=>'<div class="story-comparison"><div class="story-comparison-unit">Total work (person-days)</div><div class="story-comparison-values"><div><strong class="story-number">'+fmt(actual)+'</strong><span>On demand</span></div><div class="story-comparison-baseline"><strong>'+fmt(baseline)+'</strong><span>Best selected schedule</span></div></div><p><strong>'+fmt(baseline-actual)+' person-days less work</strong> at the lowest tested detection cost.</p></div>';
const nextQuestion=q=>'<div class="story-question"><strong>'+esc(q)+'</strong></div>';
const table=(headers,rows)=>'<div class="tablewrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const legend=(series,title)=>'<div class="batching-legend" role="group" aria-label="'+esc(title)+'"><div class="chart-legend-title">'+esc(title)+'</div><div class="legend" style="justify-content:flex-start">'+series.map(s=>'<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>').join('')+'</div></div>';
let data,page=0,family='progress';
const fromHash=()=>{const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;};
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const complete=r=>r.completed===r.attempted;
const value=r=>complete(r)?r.adjusted:null;
const selected=(s,f)=>s.byFamily[f].selected;
const valid=(s,f)=>s.byFamily[f].validation;
const bestObserved=(s,f)=>valid(s,f).filter(complete).reduce((a,b)=>!a||b.adjusted<a.adjusted?b:a,null);
const interval=(s,f)=>scheduleLabel(s.byFamily[f].selectedInterval,f);
const selectionExplanation=(s,f)=>{
 const chosen=selected(s,f),lowest=bestObserved(s,f);
 return chosen.interval===lowest.interval
  ? 'The chosen '+interval(s,f)+' interval also has the lowest evaluation mean.'
  : 'At '+costLabel(s.cost)+', the chosen interval of '+interval(s,f)+' costs '+fmt(chosen.adjusted,1)+' person-days; the lowest evaluation mean is '+fmt(lowest.adjusted,1)+' at '+scheduleLabel(lowest.interval,f)+'. We keep the preselected interval rather than choosing again after seeing the evaluation results.';
};
const stageName=s=>stageLabel(s);
// All numeric axes increase left to right. Interval charts use a log scale
// because the tested intervals span two orders of magnitude.
function chart(labels,series,{title,xTitle,legendTitle,yTitle='Total work (person-days)',min=0,max,showValues=false,twoLine=false,xValues,stageCosts,highlightIndex=-1,comparisonIndex=-1}={}){
 if(!title||!xTitle||!yTitle||!legendTitle)throw Error('Chart requires a title, both axis titles and a legend heading');
 if(xValues&&xValues.some((v,i)=>v<=0||(i&&v<=xValues[i-1])))throw Error('Numeric x values must be positive and ascending');
 if(stageCosts&&stageCosts.some((v,i)=>i&&v<stageCosts[i-1]))throw Error('Capability settings must be ordered by ascending cost');
 if(series.some(s=>s.values.length!==labels.length))throw Error('Chart labels and values must align');
 const width=Math.max(250,Math.min(820,root.clientWidth-(root.clientWidth<=800?36:120)));
 const mobile=width<500,h=mobile?246:310;
 const left=mobile?62:76,right=width-27,top=25,bottom=h-(twoLine?44:30);
 const values=series.flatMap(s=>s.values).filter(Number.isFinite);
 const peak=Math.max(...values);
 if(max==null)max=Math.ceil(peak/100)*100;
 if(peak>max)max=Math.ceil(peak/20)*20;
 if(max<=min)max=min+20;
 const y=v=>bottom-(v-min)/(max-min)*(bottom-top);
 const fraction=i=>xValues?Math.log(xValues[i]/xValues[0])/Math.log(xValues.at(-1)/xValues[0]):i/Math.max(1,labels.length-1);
 const x=i=>left+8+fraction(i)*(right-left-16);
 const t=(x,y,s,opts='')=>'<text x="'+x+'" y="'+y+'" fill="#354c47" font-size="'+(mobile?11:13)+'" '+opts+'>'+esc(s)+'</text>';
 const line=(x1,y1,x2,y2,opts='')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" '+opts+'/>';
 let svg='';
 const band=highlightIndex>=0?highlightIndex:comparisonIndex;
 if(band>=0)svg+='<rect x="'+(x(band)-12)+'" y="'+top+'" width="24" height="'+(bottom-top)+'" fill="#e2f3eb" rx="4"/>';
 for(let i=0;i<=4;i++){const v=min+(max-min)*i/4;svg+=line(left,y(v),right,y(v),'stroke="#dce6e2"')+t(left-6,y(v)+4,fmt(v),'text-anchor="end"');}
 svg+=line(left,top,left,bottom,'stroke="#61746e"')+line(left,bottom,right,bottom,'stroke="#61746e"');
 const center=(top+bottom)/2;
 svg+='<text class="chart-y-title" x="13" y="'+center+'" transform="rotate(-90 13 '+center+')" text-anchor="middle" fill="#29433e" font-size="'+(mobile?12:14)+'" font-weight="650">'+esc(yTitle)+'</text>';
 labels.forEach((label,i)=>{
  const parts=twoLine?label.split(' / '):[label];
  parts.forEach((part,j)=>svg+=t(x(i),bottom+17+j*13,part,'class="chart-x-tick" text-anchor="middle"'+(xValues?' data-x-value="'+xValues[i]+'"':'')+(stageCosts&&j===0?' data-stage-cost="'+stageCosts[i]+'"':'')+(mobile?' style="font-size:10px"':'')));
 });
 for(const s of series){let prev=null;
  s.values.forEach((v,i)=>{
   if(v==null){prev=null;return;}
   const cx=x(i),cy=y(v);
   const comparisonMark=i===comparisonIndex&&(s===series.at(-1)||s===series.slice(0,-1).reduce((a,b)=>a.values[i]<=b.values[i]?a:b));
   const marked=highlightIndex===i||comparisonMark;
   if(prev)svg+=line(...prev,cx,cy,'stroke="'+s.color+'" stroke-width="2.7" stroke-linecap="round"');
   svg+='<circle cx="'+cx+'" cy="'+cy+'" r="'+(marked?6:4)+'" fill="'+(marked?'#fff':s.color)+'" '+(marked?'stroke="'+s.color+'" stroke-width="3"':'')+'><title>'+esc(s.name+'; '+labels[i]+': '+fmt(v,1))+'</title></circle>';
   if(comparisonMark||i===highlightIndex||(showValues&&highlightIndex<0&&(!mobile||labels.length<=5)))svg+=t(comparisonMark?cx+12:cx,cy-12,fmt(v),'text-anchor="'+(comparisonMark?'start':'middle')+'" style="font-weight:600;paint-order:stroke;stroke:white;stroke-width:3px;stroke-linejoin:round;fill:'+s.color+'"');
   prev=[cx,cy];
  });
 }
 return '<figure class="compact-chart batching-chart"><figcaption class="chart-title">'+esc(title)+'</figcaption>'+(min>0?'<div class="chart-scale-note">Y-axis starts at '+fmt(min)+' person-days (truncated scale)</div>':'')+'<svg viewBox="0 0 '+width+' '+h+'" role="img" aria-label="'+esc(title+'; '+yTitle+' by '+xTitle)+'">'+svg+'</svg><div class="chart-axis-title chart-x-title">'+esc(xTitle)+'</div></figure>'+legend(series,legendTitle);
}
const tabs=()=>'<div class="report-tabs" role="tablist" aria-label="Batching policy">'+Object.entries(familyNames).map(([f,n])=>'<button role="tab" data-family="'+f+'" aria-selected="'+(family===f)+'">'+n+'</button>').join('')+'</div>';
const xTitle=f=>f==='progress'?'Scheduled implementation progress between detection sessions (%)':'Scheduled interval between detection sessions (elapsed days)';
const sortedIntervals=f=>[...data.families[f]].sort((a,b)=>a-b);
const orderedStages=()=>[...data.stages].sort((a,b)=>a.cost-b.cost||a.rate-b.rate);
function scheduledChart(f,indices,{min=0,max,showValues=false}={}){
 const intervals=sortedIntervals(f),labels=intervals.map(v=>f==='progress'?v+'%':String(v));
 // Sort the records with the labels, never just the tick text.
 const get=(i,v)=>valid(data.stages[i],f).find(r=>r.interval===v);
 const series=indices.map(i=>({name:stageName(data.stages[i]),color:stageColors[i],values:intervals.map(v=>value(get(i,v)))}));
 const rows=intervals.map((v,j)=>[f==='time'?scheduleLabel(v,f):labels[j],...indices.map(i=>{const r=get(i,v);return complete(r)?fmt(r.adjusted,1):r.completed+'/'+r.attempted;}),...(indices.length===1?[fmt(get(indices[0],v).examinations,1),fmt(get(indices[0],v).examinationEffort,1)]:[])]);
 const title=f==='progress'?'Total project work by implementation batch size':'Total project work by detection interval';
 return chart(labels,series,{title,xTitle:xTitle(f)+' · logarithmic scale',legendTitle:indices.includes(3)||indices.includes(4)?'Fixed setup effort per detection session / relative effectiveness':'Fixed setup effort per detection session (labor, not elapsed time)',xValues:intervals,min,max,showValues,highlightIndex:indices.length===1?intervals.indexOf(bestObserved(data.stages[indices[0]],f).interval):-1})+
 table([f==='progress'?'Batch interval':'Detection interval',...indices.map(i=>stageName(data.stages[i])+' (person-days)'),...(indices.length===1?['Mean detection sessions','Detection effort (person-days)']:[])],rows);
}
const effortNote='Total work means project effort through delivery plus estimated corrective building remaining at release. It is not full lifecycle cost or detection effort alone.';
function comparisonDetails(){
 const keys=['progress','time'];
 return table(['Detection capability','Waterfall interval / work','Agile interval / work','On demand work','Waterfall − on demand (95% range)','Agile − on demand (95% range)'],orderedStages().map(s=>[stageName(s),interval(s,'progress')+' / '+fmt(selected(s,'progress').adjusted,1),interval(s,'time')+' / '+fmt(selected(s,'time').adjusted,1),fmt(s.economic.adjusted,1),...keys.map(f=>fmt(s.pairs[f].mean,1)+' ['+fmt(s.pairs[f].lo,1)+', '+fmt(s.pairs[f].hi,1)+']')]));
}
function render(){
 const [a,b,c,d,e]=data.stages;
 let body='',hero='';
 if(page===0)body='<p>Waterfall groups detection around implementation milestones; Agile groups it around recurring iterations. Smaller batches can reveal alignment needs sooner, but each detection session takes effort away from building.</p><section class="story-experiment"><h2>Our experiment</h2><p>The same 10 people build the same 200-unit project. Each scheduled checkpoint requires the team to actively look for undiscovered problems.</p><p>Each data point averages '+data.validationN+' simulations. All teams release against the same strict 90% confidence target, with no open alignment needs; this is a measuring instrument, not a recommended release policy.</p></section>'+nextQuestion('How often should we look for unknown problems when it is expensive?')+note(effortNote+' We use strict release as a common measuring instrument: 90% confidence in both built and future work, with no open alignment needs. This measures the cost of meeting the same target, not a recommendation about how real teams should release. Only the detection schedule and specified detection capabilities change; the same Agile work-item size and resolution process are used for both schedule types. Only the cadence is Waterfall-like or Agile-like. A mandatory detection session selects a channel and amount of work; detection priorities do not decide whether it happens.');
 if(page===1){
  const rows=valid(a,'progress'),first=rows[0],last=rows.at(-1);
  hero=focal(scheduleLabel(bestObserved(a,'progress').interval,'progress'),'Lowest total project work',fmt(bestObserved(a,'progress').adjusted)+' person-days of total project work. 4 person-days to initiate each detection session.');
  body='<p class=\"story-setup\">Compare progress-based checkpoints, each with <strong>4 person-days of fixed setup effort</strong>, plus investigative effort. A 100% interval means detection at the start and ordinary release checks.</p>'+scheduledChart('progress',[0],{max:Math.ceil(last.adjusted/100)*100,showValues:true})+'<p>With detection at the start and ordinary release checks, the project requires '+fmt(first.adjusted)+' person-days of total work. Scheduling detection every '+bestObserved(a,'progress').interval+'% of understood implementation reduces this to '+fmt(bestObserved(a,'progress').adjusted)+' person-days. Scheduling detection every 1% increases total project work to '+fmt(last.adjusted)+' person-days. Detection effort alone increases from '+fmt(first.examinationEffort)+' to '+fmt(last.examinationEffort)+' person-days.</p>'+note('At 100% the team schedules detection at the start and then follows the ordinary release checks. Smaller intervals require a detection session at each progress milestone. The x-axis increases from smaller to larger batches. Logarithmic spacing lets us compare small and large intervals on the same chart.');
 }
 if(page===2){
  const rows=valid(a,'time'),first=rows[0],last=rows.at(-1);
  hero=focal(scheduleLabel(bestObserved(a,'time').interval,'time'),'Lowest total project work',fmt(bestObserved(a,'time').adjusted)+' person-days of total project work. 4 person-days to initiate each detection session.');
  body='<p class=\"story-setup\">Switch to time-based checkpoints. The fixed setup cost remains <strong>4 person-days per detection session</strong>.</p>'+scheduledChart('time',[0],{max:Math.ceil(last.adjusted/100)*100,showValues:true})+'<p>When detection is scheduled every 40 days, the project requires an average of '+fmt(first.adjusted)+' person-days of total work. Reducing the interval to '+scheduleLabel(bestObserved(a,'time').interval,'time')+' brings this down to '+fmt(bestObserved(a,'time').adjusted)+' person-days. Reducing it further to half a day increases total work to '+fmt(last.adjusted)+' person-days. At that frequency, the additional effort spent on detection outweighs the work it saves elsewhere.</p>'+note('Schedule is a time between actual detection checkpoints, not a deadline for delivery. Checkpoints that fall within a review are absorbed into that review, rather than creating a backlog of meetings. All other team and project inputs match the previous slide.');
 }
 if(page===3){
  const original=selected(a,family),cheap=selected(c,family);
  hero=focal(family==='time'?a.byFamily.time.selectedInterval+' → '+c.byFamily.time.selectedInterval+' days':interval(a,family)+' → '+interval(c,family),'Selected interval shrinks','Setup effort falls from 4 person-days to 2 person-hours.');
  body=tabs()+scheduledChart(family,[0,1,2])+'<p class=\"story-setup\">Each line represents a different fixed setup cost per detection session, not the time between sessions.</p>'+'<p>The selected '+familyNames[family]+' interval shrinks from '+interval(a,family)+' to '+interval(c,family)+', and total work falls from '+fmt(original.adjusted)+' to '+fmt(cheap.adjusted)+' person-days. Less expensive detection makes smaller batches economically viable.</p><p><strong>Selection versus evaluation:</strong> '+selectionExplanation(c,family)+'</p>'+note('We choose an interval using '+data.trainingN+' separate trial simulations, then measure the chosen interval on '+data.validationN+' fresh simulations. This avoids choosing a winner using the same results we use to evaluate it. The graph shows every tested interval.');
 }
 if(page===4){
  hero=focal(fmt(bestObserved(e,family).adjusted),'Lowest observed total work (person-days)','7.5 person-minutes to start; twice the risk removed per unit of investigative effort.');
  body=tabs()+scheduledChart(family,[2,3,4],{min:300,max:420})+'<p class=\"story-setup\">First double detection effectiveness at the same setup cost, then lower setup cost to 7.5 person-minutes.</p>'+'<p>Under the lowest-effort '+familyNames[family]+' schedule observed at each capability setting, average total project work is '+fmt(bestObserved(c,family).adjusted)+', '+fmt(bestObserved(d,family).adjusted)+' and '+fmt(bestObserved(e,family).adjusted)+' person-days at these three capability settings. With cheaper, more effective detection, teams can afford to look for problems more frequently.</p>'+note('Axis begins at 300 person-days to make the smaller differences visible. The model rates are 50 and 100. This changes detection effectiveness only, not resolution or building speed.');
 }
 if(page===5){
  const keys=['progress','time'];
  const series=[...keys.map((f,i)=>({name:familyNames[f]+' — chosen interval',color:policyColors[i],values:orderedStages().map(s=>value(selected(s,f)))})),{name:'On-demand detection',color:policyColors[2],values:orderedStages().map(s=>value(s.economic))}];
  const lowBest=Math.min(selected(e,'progress').adjusted,selected(e,'time').adjusted);
  hero=comparisonFocal(e.economic.adjusted,lowBest);
  body='<p class=\"story-setup\">Same detection capabilities; only the policy changes.</p>'+chart(orderedStages().map(shortStage),series,{title:'Total project work by detection capability and policy',legendTitle:'Detection policy',xTitle:'Detection setup effort (person-time) / effectiveness',stageCosts:orderedStages().map(s=>s.cost),min:300,max:400,twoLine:true,comparisonIndex:0})+'<p>The on-demand policy initiates detection when expected savings justify its cost. At the original setup cost, total project effort is similar across policies. At the lowest detection setup cost, a project using on-demand detection requires <strong>'+fmt(e.economic.adjusted)+' person-days of total work</strong>, compared with '+fmt(lowBest)+' person-days under the lower-effort selected schedule. The difference is '+fmt(lowBest-e.economic.adjusted)+' person-days.</p>'+comparisonDetails()+note('The schedules are selected on '+data.trainingN+' separate trial runs, then compared on the same '+data.validationN+' fresh random seeds. Matching seeds help make results comparable but do not guarantee identical discovered alignment needs. All four lower-cost settings favor on demand over both selected schedules; the estimated 95% ranges for the mean differences exclude zero. We estimate those ranges by repeatedly resampling pairs of simulation results with matching seeds. They describe simulated randomness, not real-world uncertainty. Scheduled policies always look for unknown problems once at each checkpoint; on demand decides when to look for unknown problems. The channel and amount of detection are chosen by the model. Axis begins at 300 person-days. Settings are ordered by increasing setup cost; equal spacing represents tested configurations, not a numerical cost scale.');
 }
 if(page===6){
  const series=[{name:'On-demand detection',color:policyColors[2],values:orderedStages().map(s=>s.economic.meanGap)}];
  hero=focal(fmt(e.economic.meanGap,1)+' units','Mean building batch size','Down from '+fmt(a.economic.meanGap,1)+' units at the original detection cost.');
  body='<p class=\"story-setup\">Hold the on-demand policy constant; change detection capabilities.</p>'+chart(orderedStages().map(shortStage),series,{title:'On-demand batch size by detection capability',legendTitle:'Detection policy',xTitle:'Detection setup effort (person-time) / effectiveness',stageCosts:orderedStages().map(s=>s.cost),yTitle:'Mean building batch size (units)',min:0,max:80,showValues:true,twoLine:true})+'<p>The mean amount built between detection sessions falls from '+fmt(a.economic.meanGap)+' units to '+fmt(e.economic.meanGap,1)+' units. If uncertainty is consequential and detection becomes cheap enough to uncover it economically, continuous detection can emerge from a change in costs rather than from a shorter mandatory detection schedule.</p>'+note('Settings are ordered by increasing setup effort; equal spacing represents tested configurations, not a numerical cost scale. The building gaps include rebuilding and the last building segment. Adjacent detection actions without building count as one interruption; code review and incidental learning are separate. This is a controlled simulation, not proof every real team should remove scheduled reviews. '+data.simulations.toLocaleString()+' simulations; all completed. <a href="./economics-of-batching.json">Download configurations and individual simulation results</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-batching-report.mjs">Reproduce experiment</a>.');
 }
 if(page===7){
  const w=bestObserved(a,'progress'),ag=bestObserved(a,'time');
  const cheaper=Math.min(selected(e,'progress').adjusted,selected(e,'time').adjusted);
  body='<p><strong>Batching is rational when detection is expensive.</strong> At 4 person-days of setup cost, the lowest-effort project schedules are '+scheduleLabel(w.interval,'progress')+' of implementation and '+scheduleLabel(ag.interval,'time')+'. Very frequent detection sessions consume more effort than they save.</p>'
  +'<p><strong>Cheaper detection changes the economical batch size.</strong> The selected intervals move from '+interval(a,'progress')+' to '+interval(e,'progress')+' of progress and from '+interval(a,'time')+' to '+interval(e,'time')+' as detection becomes cheaper and more effective.</p>'
  +'<p><strong>Continuous detection can emerge without a mandatory detection schedule.</strong> At the cheapest tested capability, the on-demand project requires '+fmt(e.economic.adjusted)+' person-days of total work versus '+fmt(cheaper)+' under the lower-effort selected schedule. Its mean building batch shrinks from '+fmt(a.economic.meanGap)+' to '+fmt(e.economic.meanGap,1)+' units.</p>'
  +note('These conclusions hold for the simulated project, uncertainty and costs tested here. They are not a claim that every real team should abandon scheduled reviews. Total work includes delivery effort and estimated corrective building remaining at release, not full lifecycle cost.');
 }
 const questions={1:'Does the same trade-off apply to time-based detection intervals?',2:'What happens if we make detection cheaper?',3:'What if each person-hour of detection also reveals more?',4:'Do we still need a mandatory detection schedule?',5:'Does on-demand detection naturally lead to smaller batches?',6:'What does this tell us about continuous detection?'};
 if(questions[page])body+=nextQuestion(questions[page]);
 body=evidenceLayout(body);
 const disclosures=[];
 body=body.replace(/<details class="(?:story-method|report-data)">[\s\S]*?<\/details>/g,m=>{disclosures.push(m);return '';});
 if(page>=1&&page<=6){
  const i=page===3?body.indexOf('<p>The selected '):body.lastIndexOf('<p>',body.indexOf('<div class="story-question">'));
  if(i>=0)body=body.slice(0,i)+body.slice(i).replace('<p>','<p class="story-takeaway">');
 }
 if(disclosures.length)body+='<div class="story-disclosures">'+disclosures.join('')+'</div>';
 root.innerHTML='<article class="report-frame story-frame"><div class="report-top"><span class="story-report-name">The economics of batching</span><span><button id="fullscreen" class="secondary" aria-label="Toggle fullscreen">Full screen</button> <span class="hint">'+(page+1)+' / '+titles.length+'</span></span></div><div class="report-progress"><i style="width:'+((page+1)/titles.length*100)+'%"></i></div><section class="report-slide"><header class="story-hero"><h1>'+titles[page]+'</h1>'+hero+'</header>'+body+'</section><div class="report-bottom"><nav class="report-dots" aria-label="Report slides">'+titles.map((t,i)=>'<button data-slide="'+i+'" title="'+esc(t)+'" aria-label="'+esc(t)+'" '+(i===page?'aria-current="step"':'')+'>'+(i+1)+'</button>').join('')+'</nav></div><button id="prev" class="report-arrow report-prev" aria-label="Previous slide" '+(page===0?'disabled':'')+'>‹</button><button id="next" class="report-arrow report-next" aria-label="Next slide" '+(page===titles.length-1?'disabled':'')+'>›</button></article>';
 decorateVocabulary(root);
}
installReportSwipe(root,direction=>go(page+direction));
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='prev')go(page-1);else if(b.id==='next')go(page+1);else if(b.id==='fullscreen'){if(document.fullscreenElement)document.exitFullscreen?.();else root.requestFullscreen?.();}else if(b.dataset.slide!=null)go(Number(b.dataset.slide));else if(b.dataset.family){family=b.dataset.family;render();}});
let previousWidth=root.clientWidth;
new ResizeObserver(()=>{if(previousWidth!==root.clientWidth){previousWidth=root.clientWidth;if(data)render();}}).observe(root);
window.addEventListener('hashchange',()=>{page=fromHash();render();window.scrollTo(0,0);if(document.fullscreenElement)root.scrollTop=0;});
window.addEventListener('keydown',e=>{if(root.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='ArrowRight')e.preventDefault(),go(page+1);if(e.key==='ArrowLeft')e.preventDefault(),go(page-1);});
try{const res=await fetch('./economics-of-batching.json');if(!res.ok)throw Error('Could not load report data');data=await res.json();page=fromHash();render();}catch(e){root.textContent='Unable to load report: '+e.message;}

