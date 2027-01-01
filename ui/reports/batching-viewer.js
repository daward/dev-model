import {reportTabs,storyMethod,reportFrame,storyQuestion,installReportSwipe,decorateVocabulary,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
import {reportTitles} from './report-titles.js';
const titles=reportTitles['economics-of-batching'];
const stageColors=['#677d91','#ba7843','#397eb2','#247d70','#7855a2'];
const policyColors=['#397eb2','#ba7843','#247d70'];
const fmt=(v,d=0)=>v==null?'—':Number(v).toFixed(d);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const scheduleLabel=(n,f)=>f==='progress'?n+'%':n+(n===1?' day':' days');
const costLabel=c=>({4:'4 days',1:'1 day',.25:'2 hours',.03125:'15 minutes',.015625:'7.5 minutes'})[c];
const stageLabel=s=>costLabel(s.cost)+((s.rate>data.stages[0].rate)?' · 2× effectiveness':'');
const shortStage=s=>({4:'4 days',1:'1 day',.25:'2 hours',.03125:'15 min',.015625:'7.5 min'})[s.cost]+' / '+((s.rate>data.stages[0].rate)?'2×':'1×');
const familyNames={progress:'Waterfall',time:'Agile'};
const note=s=>storyMethod('<p>'+s+'</p>');
const nextQuestion=storyQuestion;
const table=(headers,rows)=>'<div class="tablewrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const legend=(series,title)=>series.length<2?'':'<div class="batching-legend" role="group" aria-label="'+esc(title)+'"><div class="chart-legend-title">'+esc(title)+'</div><div class="legend" style="justify-content:flex-start">'+series.map(s=>'<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>').join('')+'</div></div>';
let data,page=0,family='progress';
const fromHash=()=>{const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;};
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const complete=r=>r.completed===r.attempted;
const value=r=>complete(r)?r.adjusted:null;
const selected=(s,f)=>s.byFamily[f].validation.find(r=>r.interval===s.byFamily[f].selectedInterval);
const valid=(s,f)=>s.byFamily[f].train;
const bestObserved=(s,f)=>valid(s,f).filter(complete).reduce((a,b)=>!a||b.adjusted<a.adjusted?b:a,null);
const interval=(s,f)=>scheduleLabel(s.byFamily[f].selectedInterval,f);
const selectionExplanation=(s,f)=>{
 const chosen=selected(s,f),lowest=bestObserved(s,f);
 return 'The lowest mean in the initial sweep is '+fmt(lowest.adjusted,1)+' person-days at '+interval(s,f)+'. The same interval costs '+fmt(chosen.adjusted,1)+' person-days on the independent comparison seeds.';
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
 if(comparisonIndex>=0){svg+='<rect x="'+(x(labels.length-1)-12)+'" y="'+top+'" width="24" height="'+(bottom-top)+'" fill="#f8ebce" rx="4"/>';svg+=t(left,14,'Why we might stop batching','font-weight="650" text-anchor="start"')+t(right,14,'Why we batch','font-weight="650" text-anchor="end"');}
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
const tabs=()=>reportTabs('Detection schedule','family',Object.entries(familyNames),family);
const xTitle=f=>f==='progress'?'Scheduled progress interval (%)':'Scheduled elapsed interval (working days)';
const sortedIntervals=f=>[...data.families[f]].sort((a,b)=>a-b);
const orderedStages=()=>[...data.stages].sort((a,b)=>a.cost-b.cost||a.rate-b.rate);
function scheduledChart(f,indices,{min=0,max,showValues=false}={}){
 const intervals=sortedIntervals(f),labels=intervals.map(v=>f==='progress'?v+'%':String(v));
 // Sort the records with the labels, never just the tick text.
 const get=(i,v)=>valid(data.stages[i],f).find(r=>r.interval===v);
 const series=indices.map(i=>({name:stageName(data.stages[i]),color:stageColors[i],values:intervals.map(v=>value(get(i,v)))}));
 const rows=intervals.map((v,j)=>[f==='time'?scheduleLabel(v,f):labels[j],...indices.map(i=>{const r=get(i,v);return complete(r)?fmt(r.adjusted,1):r.completed+'/'+r.attempted;}),...(indices.length===1?[fmt(get(indices[0],v).examinations,1),fmt(get(indices[0],v).examinationEffort,1)]:[])]);
 const title=f==='progress'?'Total project work by batch size':'Total project work by time between reviews';
 return chart(labels,series,{title,xTitle:xTitle(f),legendTitle:indices.includes(3)||indices.includes(4)?'Detection duration / effectiveness':'Detection session duration',xValues:intervals,min,max,showValues,highlightIndex:indices.length===1?intervals.indexOf(bestObserved(data.stages[indices[0]],f).interval):-1})+
 (indices.length===1?table([f==='progress'?'Batch interval':'Detection interval',...indices.map(i=>stageName(data.stages[i])+' (person-days)'),'Mean detection sessions','Detection effort (person-days)'],rows):'');
}
const effortNote='Total work means project effort through delivery plus estimated corrective building remaining at release. It is not full lifecycle cost or detection effort alone.';
function comparisonDetails(){
 const keys=['progress','time'];
 return table(['Detection capability','Waterfall interval / work','Agile interval / work','On demand work','Waterfall − on demand (95% range)','Agile − on demand (95% range)'],orderedStages().map(s=>[stageName(s),interval(s,'progress')+' / '+fmt(selected(s,'progress').adjusted,1),interval(s,'time')+' / '+fmt(selected(s,'time').adjusted,1),fmt(s.economic.adjusted,1),...keys.map(f=>fmt(s.pairs[f].mean,1)+' ['+fmt(s.pairs[f].lo,1)+', '+fmt(s.pairs[f].hi,1)+']')]));
}
function render(){
 const [a,b,c,d,e]=data.stages;
 let body='',hero='';
 if(page===0)body='<div class="intro story-introduction"><p>A team preparing a sprint review might collect several features into one demonstration rather than interrupt customers and developers every time a feature is ready. The same reasoning applies to a design review: conducting one review of several changes can take less effort than conducting a separate review for each change.</p><p>Waterfall groups detection around implementation milestones; Agile groups it around recurring iterations. Smaller batches can reveal alignment needs sooner, but each detection session takes time away from building. How small should those batches be, and what happens when it becomes cheaper to look for problems?</p></div><section class="story-experiment"><h2>The experiment</h2><p>The same 10 people build the same 200-unit project. Detection is always an economic investment. Scheduled policies make initiating detection especially attractive at progress or time milestones; the on-demand policy has no schedule.</p><p>Only detection duration, effectiveness and scheduling preferences vary. Every team releases under the same strict criteria.</p></section>'+nextQuestion('What happens when expensive detection is scheduled more frequently?')+note(effortNote+' '+data.trainingN+' matched seeds for each interval; '+data.validationN+' independent matched seeds for each selected schedule and on-demand policy. Confidence targets remain 90% for built and future work, with no unanswered questions. The process labels indicate scheduling preferences, not complete development methodologies.');
 if(page===1){
  const rows=valid(a,'progress'),first=rows[0],last=rows.at(-1),best=bestObserved(a,'progress');
  body='<p class="story-setup">Suppose a review takes four working days. Reviewing in smaller batches can uncover problems sooner, but each review comes at a cost.</p><p>How much of the project should the team build between reviews?</p>'+scheduledChart('progress',[0],{max:Math.ceil(Math.max(...rows.filter(complete).map(r=>r.adjusted))/100)*100,showValues:true})+'<p>Moving from '+first.interval+'% to '+last.interval+'% progress intervals changes mean expenditure from '+fmt(first.adjusted)+' to '+fmt(last.adjusted)+' person-days. The lowest measured mean is at '+scheduleLabel(best.interval,'progress')+'. More frequent scheduled detection does not necessarily pay for itself.</p>'+note(effortNote+' Four-working-day detection sessions. Each participant contributes effort for the elapsed session duration. The schedule changes the priority of initiating detection, not its availability; economically attractive unscheduled detection can still occur. The horizontal axis uses logarithmic spacing.');
 }
 if(page===2){
  const rows=valid(a,'time'),first=rows[0],last=rows.at(-1),best=bestObserved(a,'time');
  body='<p class="story-setup">Suppose a review still takes four working days. Instead of scheduling reviews by how much has been built, how many days should pass between them?</p>'+scheduledChart('time',[0],{max:Math.ceil(Math.max(...rows.filter(complete).map(r=>r.adjusted))/100)*100,showValues:true})+'<p>A project with reviews scheduled every 40 days requires '+fmt(first.adjusted)+' person-days of total work. Reducing the interval to '+scheduleLabel(best.interval,'time')+' brings this down to '+fmt(best.adjusted)+' person-days. Reducing it further to half a day increases total work to '+fmt(last.adjusted)+' person-days. At that frequency, reviews consume more work than they save.</p>'+note('The horizontal axis uses logarithmic spacing. Intervals are elapsed working days, not deadlines. Sessions may run across milestones; schedules are preferences rather than requirements to run a separate review at every checkpoint. '+effortNote);
 }
 if(page===3){
  const original=selected(a,family),cheap=selected(c,family);
  body='<p class="story-setup">What happens when a review takes four days, one day or just two hours of work?</p>'+tabs()+scheduledChart(family,[0,1,2])+'<p>The selected '+familyNames[family]+' interval shrinks from '+interval(a,family)+' to '+interval(c,family)+', and total work falls from '+fmt(original.adjusted)+' to '+fmt(cheap.adjusted)+' person-days. Less expensive detection makes smaller batches economically viable.</p>'+note(selectionExplanation(c,family)+' Curves use '+data.trainingN+' matched seeds; the chosen interval is evaluated on '+data.validationN+' independent matched seeds. Session duration is elapsed time, not total participant effort.');
 }
 if(page===4){
  body='<p class="story-setup">What if each hour spent looking for problems revealed twice as much? What if a review also took only 15 working minutes?</p>'+tabs()+scheduledChart(family,[2,3,4],{min:400,max:500})+'<p>The lowest observed '+familyNames[family]+' sweep means are '+fmt(bestObserved(c,family).adjusted)+', '+fmt(bestObserved(d,family).adjusted)+' and '+fmt(bestObserved(e,family).adjusted)+' person-days at the three settings. At these settings, the best scheduled interval does not always become shorter. The team can also choose to detect between milestones.</p>'+note('Effectiveness rises from '+fmt(c.rate,2)+' to '+fmt(d.rate,2)+'. The last setting changes session duration to the model’s 15-minute time step. Building and resolution capabilities are unchanged. Curves use the same initial matched seeds.');
 }
 if(page===5){
  const keys=['progress','time'];
  const series=[...keys.map((f,i)=>({name:familyNames[f]+' — chosen interval',color:policyColors[i],values:orderedStages().map(s=>value(selected(s,f)))})),{name:'On-demand detection',color:policyColors[2],values:orderedStages().map(s=>value(s.economic))}];
  body='<p class="story-setup">When a review takes several days of work, batching can make economic sense. But what if a review took minutes rather than days, and the review itself became more effective?</p>'+chart(orderedStages().map(shortStage),series,{title:'Project work with and without scheduled detection',legendTitle:'Detection policy',xTitle:'Detection duration / effectiveness',stageCosts:orderedStages().map(s=>s.cost),min:400,max:650,twoLine:true,comparisonIndex:0})+'<p>At the 15-minute setting, on demand costs '+fmt(e.economic.adjusted)+' person-days, compared with '+fmt(selected(e,'progress').adjusted)+' and '+fmt(selected(e,'time').adjusted)+' for the chosen schedules. Neither schedule demonstrates a clear advantage. The time-based policy schedules reviews every '+interval(e,'time')+', yet its actual mean building gap is '+fmt(selected(e,'time').meanGap,1)+' units because it also detects on demand. Continuous Alignment is not about mandating more frequent reviews. It is about making detection inexpensive enough that waiting for the next scheduled review no longer makes economic sense.</p>'+comparisonDetails()+note('Schedules were chosen using '+data.trainingN+' sweep seeds and compared to on demand using '+data.validationN+' independent matched seeds. Paired ranges are 95% bootstrap intervals of mean expenditure differences; they describe variation in the simulation, not real-world uncertainty. A scheduled policy also allows economically attractive detection between its milestones. Settings are ordered by increasing duration; equal spacing represents tested configurations.');
 }
 if(page===6){
  const series=[{name:'On-demand detection',color:policyColors[2],values:orderedStages().map(s=>s.economic.meanGap)}];
  body='<p class="story-setup">When teams choose when to look for problems, how much work do they build between reviews?</p>'+chart(orderedStages().map(shortStage),series,{title:'Work built between completed detection sessions',legendTitle:'Detection policy',xTitle:'Detection duration / effectiveness',stageCosts:orderedStages().map(s=>s.cost),yTitle:'Work built (units)',min:0,max:30,showValues:true,twoLine:true})+'<p>The on-demand team builds an average of '+fmt(a.economic.meanGap,1)+' units between completed detection sessions when they last four days. At the fastest, more effective setting it builds '+fmt(e.economic.meanGap,1)+' units. If uncertainty is consequential and detection becomes cheap enough to uncover it economically, continuous detection can emerge from a change in costs rather than from a shorter prescribed detection schedule.</p>'+note('Building gaps count gross units, including rework and concurrent implementation. Each completed deliberate detection session is a boundary; simultaneous completions count once, and the final building segment is included. Code review and incidental discoveries are excluded. The metric is not a count of features bundled into one review. '+data.validationN+' matched simulations per setting. <a href="./economics-of-batching.json">Download experiment results (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-batching-report.mjs">Reproduce experiment</a>.');
 }
 if(page===7){
  body='<p><strong>Batching is rational when detection is expensive.</strong> When a review takes four working days, the lowest-effort tested schedules are '+interval(a,'progress')+' of implementation and '+interval(a,'time')+'. Very frequent scheduled detection consumes more effort than it saves.</p>'
  +'<p><strong>Cheaper detection makes smaller batches viable.</strong> When reviews take two hours instead of four days, the selected intervals shrink to '+interval(c,'progress')+' and '+interval(c,'time')+'. With even cheaper detection, however, the actual spacing becomes more informative than the schedule itself.</p>'
  +'<p><strong>Continuous detection can emerge without a mandatory detection schedule.</strong> At the cheapest tested capability, on-demand detection is economically competitive with both selected schedules. Its mean amount of building between sessions shrinks from '+fmt(a.economic.meanGap,1)+' to '+fmt(e.economic.meanGap,1)+' units.</p>'
  +note('These conclusions hold for the simulated project and capabilities tested here. They are not a claim that every real team should abandon scheduled reviews. '+data.simulations.toLocaleString()+' simulations; '+effortNote);
 }
 const questions={1:'Does the same trade-off apply to time-based detection intervals?',2:'What happens if we make detection cheaper?',3:'What if each person-hour of detection also reveals more?',4:'Do scheduled milestones still add value?',5:'Does on-demand detection naturally lead to smaller batches?',6:'What does this tell us about continuous detection?'};
 if(questions[page])body+=nextQuestion(questions[page]);
 body=evidenceLayout(body);
 const disclosures=[];
 body=body.replace(/<details class="(?:story-method|report-data)">[\s\S]*?<\/details>/g,m=>{disclosures.push(m);return '';});
 if([1,2,3,5,6].includes(page)){
  const i=page===3?body.indexOf('<p>The selected '):body.lastIndexOf('<p>',body.indexOf('<div class="story-question">'));
  if(i>=0)body=body.slice(0,i)+body.slice(i).replace('<p>','<p class="story-takeaway">');
 }
 if(disclosures.length)body+='<div class="story-disclosures">'+disclosures.join('')+'</div>';
 root.innerHTML=reportFrame({name:"The economics of batching",titles,page,body,hero});
 decorateVocabulary(root);
}
installReportSwipe(root,direction=>go(page+direction));
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='prev')go(page-1);else if(b.id==='next')go(page+1);else if(b.id==='fullscreen'){if(document.fullscreenElement)document.exitFullscreen?.();else root.requestFullscreen?.();}else if(b.dataset.slide!=null)go(Number(b.dataset.slide));else if(b.dataset.family){family=b.dataset.family;render();}});
let previousWidth=root.clientWidth;
new ResizeObserver(()=>{if(previousWidth!==root.clientWidth){previousWidth=root.clientWidth;if(data)render();}}).observe(root);
window.addEventListener('hashchange',()=>{page=fromHash();render();window.scrollTo(0,0);if(document.fullscreenElement)root.scrollTop=0;});
window.addEventListener('keydown',e=>{if(root.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='ArrowRight')e.preventDefault(),go(page+1);if(e.key==='ArrowLeft')e.preventDefault(),go(page-1);});
try{const res=await fetch('./economics-of-batching.json');if(!res.ok)throw Error('Could not load report data');data=await res.json();page=fromHash();render();}catch(e){root.textContent='Unable to load report: '+e.message;}


