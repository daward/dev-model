import {effectivenessEvidence} from './detection-effectiveness.js';
import {reportFrame,storyEvidence,installReportSwipe,decorateVocabulary,updateComparison,compactChart,mobileBars,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
import {reportTitles} from './report-titles.js';
const titles=reportTitles['economics-of-listening'];
const fmt=(v,d=1)=>v==null?'—':v.toFixed(d);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const legend=(labels,colors)=>'<div class="legend">'+labels.map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+esc(l)+'</span>').join('')+'</div>';
const text=(x,y,s,more='')=>'<text x="'+x+'" y="'+y+'" font-size="13" fill="#425e58" '+more+'>'+esc(s)+'</text>';
const line=(x1,y1,x2,y2,more='')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" '+more+'/>';
let mobileWidth=0;
function axes(xvals,ymax,xlabel,ylabel,{suffix='',categorical=false,logarithmic=false,pad=0,ymin=0}={}){
 if(mobileWidth)pad=Math.min(pad,12);const l=mobileWidth?54:90,r=mobileWidth?mobileWidth-24:790,t=20,b=mobileWidth?230:280,x=v=>l+pad+(categorical?xvals.indexOf(v)/(xvals.length-1):logarithmic?Math.log(v/xvals[0])/Math.log(xvals.at(-1)/xvals[0]):(v-xvals[0])/(xvals.at(-1)-xvals[0]))*(r-l-2*pad),y=v=>b-(v-ymin)/(ymax-ymin)*(b-t);
 let html='';const ticks=ymin<0?Array.from({length:(ymax-ymin)/5+1},(_,i)=>ymin+i*5):Array.from({length:5},(_,i)=>ymax*i/4);for(const v of ticks){html+=line(l,y(v),r,y(v),'stroke="'+(v===0?'#a9bab5':'#e0e8e4')+'"')+text(l-10,y(v)+4,Number(v.toFixed(2))+suffix,'text-anchor="end"');}
 for(const [i,v] of xvals.entries())if(!mobileWidth||xvals.length<=6||i%2===0||v===100||i===xvals.length-1)html+=text(x(v),b+20,v,'text-anchor="middle"');

 return {html,x,y,l,r,t,b};
}
let page=0,data;
const parts=['#347e77','#db8c56','#6986a0','#9ca3af','#ec4899'];
const idle=r=>Math.max(0,r.effort-r.build-r.examination-r.resolution-r.review);
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const note=s=>'<p class="hint">'+s+' · '+data.size+'-unit project · '+data.people+' people · '+data.n+' simulations per configuration using the same random seeds. Means include only completed simulations.</p>';
const percentSaved=(before,after)=>100*(before-after)/before;
function priorityChart(rows,baseline){
 const extra=r=>100*(r.effort-baseline.effort)/baseline.effort;
 const max=Math.max(5,Math.ceil(Math.max(...rows.map(extra))/5)*5),min=Math.min(0,Math.floor(Math.min(...rows.map(extra))/5)*5);
 const a=axes(rows.map(r=>r.existing*100),max,'Detection priority (% of baseline)','Relative project expenditure (%)',{logarithmic:true,pad:8,ymin:min});
 let h=a.html,prev=null;
 rows.forEach(r=>{
  const v=extra(r),x=a.x(r.existing*100),y=a.y(v);
  if(prev)h+=line(prev[0],prev[1],x,y,'stroke="#347e77" stroke-width="3"');
  h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r.existing===1?6:4)+'" fill="#347e77"><title>'+fmt(v)+'% relative expenditure; '+fmt(r.effort)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';
  if(!mobileWidth||r.existing===rows[0].existing||r.existing===1||r.existing===10)h+=text(x,y-13,fmt(v)+'%','text-anchor="middle"');
  prev=[x,y];
 });
 return compactChart(h,'Expenditure relative to 100% detection priority',mobileWidth||820,a.b+30,'Detection priority (% of baseline, logarithmic spacing)','Relative project expenditure (%)');
}
function detectionResolutionChart(rows){
 const keys=['examination','resolution','idle'],labels=['Detection','Resolution','Idleness'],colors=[parts[1],parts[2],parts[4]];
 rows=rows.map(r=>({...r,idle:idle(r)}));
 const max=Math.ceil(Math.max(...rows.flatMap(r=>keys.map(k=>r[k]??0)))/40)*40;
 const a=axes(rows.map(r=>r.existing*100),max,'Detection priority (% of baseline, logarithmic spacing)','Activity effort (person-days)',{logarithmic:true,pad:8});
 let h=a.html;
 keys.forEach((key,j)=>{let prev=null;rows.forEach(r=>{
  const v=r[key];if(v==null){prev=null;return;}
  const x=a.x(r.existing*100),y=a.y(v);
  if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');
  h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r.existing===rows[0].existing||r.existing===1?6:4)+'" fill="'+colors[j]+'"><title>'+labels[j]+': '+fmt(v)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';
  prev=[x,y];
 });});
 return compactChart(h,'Detection, resolution and idle effort by priority',mobileWidth||820,a.b+30,'Detection priority (% of baseline, logarithmic spacing)','Activity effort (person-days)')+legend(labels,colors);
}
function costBreakdown(rows){
 const keys=['build','examination','resolution','review','idle'];
 rows=rows.map(r=>({...r,idle:idle(r)}));
 return mobileBars(rows.map(r=>({name:r.cost===.25?'2 working hours':r.cost+' working day'+(r.cost===1?'':'s'),value:fmt(r.effort,0)+' person-days',segments:keys.map((k,j)=>[r[k]??0,parts[j]])})),Math.ceil(Math.max(...rows.map(r=>r.effort))/100)*100,'Delivery effort (person-days)','Detection session duration','Where project effort goes at 100% detection priority')+legend(['Building','Detection','Resolution','Code review','Idleness'],parts);
}
function render(preserveScroll=false){
 mobileWidth=root.clientWidth<=780?Math.max(220,root.clientWidth-34):0;
 const scrollTop=preserveScroll?(root.querySelector('.report-slide')?.scrollTop??0):0;
 let body='',hero='';
 const a=data.reciprocal??data.sweep[0],reluctant=a[0],baseline=a.find(r=>r.existing===1),cautious=a.find(r=>r.existing===10),cheap=data.sweep.at(-1).find(r=>r.existing===1);
 const environmentSavings=data.focus.map(g=>percentSaved(g[0][1].effort,g[1][1].effort));
 const setupSaving=percentSaved(baseline.effort,cheap.effort);
 if(page===0){
  body='<div class="intro story-introduction"><p>Much of software development consists of establishing confidence that the software is correct and that it solves the right problems. The difficulty is knowing how much effort is enough. Confidence is hard to quantify, and mistakes may not become apparent until long after the software has been built. Scheduled reviews, demonstrations and release gates give teams a practical means of managing this problem.</p><p>These practices reflect an economic tradeoff. Detecting problems takes time away from building, but discovering problems late can be expensive. As the cost and effectiveness of detection change, practices that once made economic sense may become less appropriate. What determines the economic value of detection, and which improvements to detection have the greatest effect on the effort required to deliver software?</p></div><section class="story-experiment"><h2>The experiment</h2><p>A team of 10 delivers the same 200-unit project under different detection conditions. Rather than following a prescribed review schedule, the team chooses when to perform detection based on expected savings and cost. The experiments vary detection priority, setup cost, confidence decay and detection effectiveness.</p></section>'+note('576 baseline simulations across 36 configurations, plus 48 reciprocal-priority and 96 effectiveness simulations. The same strict release criteria apply throughout. Unvaried parameters use current defaults: 0.4 requirements and code complexity, 0.1 problem density and 0.40 baseline detection effectiveness.');
 }
 if(page===1){
  body='<p>Suppose a team could reliably estimate the savings associated with conducting a design review. A well-calibrated team would conduct the review whenever the expected savings justified the cost (100% detection priority). A more cautious team at 200% priority might conduct reviews even when the expected savings were only half the cost, while a more reluctant team would require substantially greater savings.</p><p>When a detection session lasts four working days, how does total project expenditure change with detection priority?</p>'+priorityChart(a,baseline)+note('Detection session duration: four working days. Each participant contributes person-days for their time in the session; additional participants change effectiveness, not duration. Detection priority is expressed as a percentage of the 1× economic threshold: 200% halves the expected savings required; '+fmt(reluctant.existing*100,0)+'% requires '+fmt(1/reluctant.existing,0)+' times the expected savings. Priority does not prescribe review frequency. The reference is the mean delivery expenditure at 100% priority; all 16 simulations completed at every tested priority.');
 }
 if(page===2){
  body='<p>The cost of being overly cautious is familiar to many software teams: too much time spent in reviews and too little time spent building. A team that gives detection too little priority can also incur additional expenditure. Is the extra expenditure spent resolving problems, or is it spent waiting for work?</p>'+detectionResolutionChart(a)+note('Four-working-day detection sessions; expenditure is measured in person-days. Priorities for built and planned work are equal. Idleness is paid capacity not assigned to productive activity. The chart shows aggregate expenditure and does not identify the reason for individual idle intervals.');
 }
 if(page===3){
  const rows=data.sweep.map(g=>g.find(r=>r.existing===1)).sort((a,b)=>a.cost-b.cost);
  body='<p>A team that wants to move quickly has good reason to resist additional reviews when each detection session takes four working days. But would that resistance still make economic sense if a session took only two working hours?</p><p>Detection priority remains at 100%, while the duration of each detection session is reduced.</p>'+costBreakdown(rows)+note('Equal 100% priority for built and planned work; only detection session duration varies. Detection effectiveness, resolution capabilities and confidence decay stay constant. Cheaper detection reduced total effort at all six tested priorities.');
 }
 if(page===4){
  const labels=['Stable (0.005)','Normal (0.025)','Volatile (0.05)'];
  const rows=labels.map((label,i)=>({name:label,value:fmt(environmentSavings[i],0)+'%',segments:[[environmentSavings[i],parts[0]]]}));
  body='<p>A design review may establish considerable confidence in a design, but changes in customer requirements, technology or other parts of the project can invalidate that confidence. In a rapidly changing environment, continually establishing confidence in the work can become a substantial part of software development.</p><p>Each environment compares four-working-day detection sessions with two-working-hour detection sessions, at the same 200% detection priority.</p>'+mobileBars(rows,Math.ceil(Math.max(...environmentSavings)/10)*10,'Reduction in project expenditure (%)','Environment (daily confidence decay)','Savings from reducing detection duration from 4 days to 2 hours')+'<div class="tablewrap"><table><thead><tr><th>Environment</th><th>4-day session (person-days)</th><th>2-hour session (person-days)</th><th>Reduction (%)</th></tr></thead><tbody>'+labels.map((label,i)=>'<tr><td>'+label+'</td><td>'+fmt(data.focus[i][0][1].effort,1)+'</td><td>'+fmt(data.focus[i][1][1].effort,1)+'</td><td>'+fmt(environmentSavings[i],1)+'</td></tr>').join('')+'</tbody></table></div>'+note('Equal 200% priority for built and planned work. Savings are relative to mean delivery expenditure with four-day detection sessions in the same environment. Only confidence decay and detection session duration vary.');
 }
 if(page===5){
  const timingSavings=[reluctant,cautious].map(r=>percentSaved(r.effort,baseline.effort));
  const timingLow=Math.min(...timingSavings),timingHigh=Math.max(...timingSavings);
  const effectivenessSavings=(data.effectiveness??effectivenessEvidence).cells.filter(c=>c.cost===4).map(c=>percentSaved(c.baseline,c.mean)),effLow=Math.min(...effectivenessSavings),effHigh=Math.max(...effectivenessSavings);
  body='<p>So far, the experiments have established the cost of being too cautious or too cavalier about detection, as well as the benefits of reducing the effort required to organize a review. However, detection can also be improved through a more experienced team or better tools, allowing more problems to be discovered for the same investigative effort.</p><p>Which of these improvements has the greatest effect on total project expenditure?</p>'+mobileBars([
   {name:'Better detection timing ('+fmt(reluctant.existing*100,0)+'% or 1,000% → 100%)',value:fmt(timingLow,0)+'–'+fmt(timingHigh,0)+'%',segments:[[timingLow,'#db8c56'],[timingHigh-timingLow,'#f2c8aa']]},
   {name:'Cheaper detection (4 days → 2 hours)',value:fmt(setupSaving,0)+'%',segments:[[setupSaving,'#347e77']]},
   {name:'More effective detection (double effectiveness)',value:fmt(effLow,1)+'–'+fmt(effHigh,1)+'%',segments:[[effLow,'#397eb2'],[effHigh-effLow,'#a6c6df']]}
  ],Math.ceil(Math.max(timingHigh,setupSaving,effHigh)/4)*4,'Reduction in project expenditure (%)','Improvement','Project expenditure saved by each improvement')+note('Normal environment. Each comparison starts with four-working-day detection sessions and baseline detection effectiveness. For better timing, the '+fmt(reluctant.existing*100,0)+'% and 1,000% priority teams are compared with the 100% team, relative to the starting expenditure of each. For cheaper detection, the 100% priority team changes only session duration. For greater effectiveness, detection effectiveness doubles from '+fmt(data.effectiveness?.rateBefore??.25,2)+' to '+fmt(data.effectiveness?.rateAfter??.5,2)+' at fixed session duration and priorities; the range covers the three tested priority strategies (favor built work, favor planned work, or equal priority for both). The pale portions show the range of mean savings across tested configurations, not confidence intervals. All comparisons use model v'+esc(data.provenance?.modelVersion??'0.30.0')+' experiments. The additional experiment runs 16 matching seeds at each of six configurations; all 96 completed. <a href="./economics-of-listening.json">Supplemental experiment results</a>.');
 }
 if(page===6)body='<div class="intro"><p>A team can avoid some of the bureaucracy associated with detection by being more cavalier about whether the work remains aligned. Alternatively, more experienced reviewers or better tools can make the time spent in a review more productive. A third possibility receives comparatively little attention: reducing the time required to conduct a review.</p><p>A design review that takes four working days needs to uncover a fairly significant problem to justify the effort. A review that takes two working hours does not. Problems that were previously too expensive to look for become worth looking for, particularly while relatively little work has been built around them.</p><p>Of the improvements considered in these experiments, the greatest savings came from making detection cheaper. Reviews are worth doing; the greatest opportunity may be in making them easy to do.</p><p>The relationship between detection priority, cost and effectiveness can be explored further in the <a href="../playground.html">playground</a>, under different project and environmental conditions.</p></div><p class="hint">Model-generated experiments, not observed team data. Strict release throughout; estimated corrective building in the supporting data is not treated as full lifecycle cost. <a href="./economics-of-listening.json">Download experiment results and configurations (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-listening-report.mjs">Reproduction script</a></p>';
 const takeaway=[
  '',
  'Both excessive and insufficient detection can increase total expenditure. A tenfold increase in detection priority increases expenditure by '+fmt(100*(cautious.effort-baseline.effort)/baseline.effort,0)+'%, while reducing priority to '+fmt(reluctant.existing*100,0)+'% increases expenditure by '+fmt(100*(reluctant.effort-baseline.effort)/baseline.effort,0)+'%. '+(a.some(r=>r.effort<baseline.effort)?'The lowest measured mean is at '+fmt(a.reduce((best,r)=>r.effort<best.effort?r:best).existing*100,0)+'% priority, not exactly 100%.':''),
  'The lowest-priority team spends '+fmt(idle(reluctant),0)+' person-days idle, compared with '+fmt(idle(baseline),0)+' at 100% priority. Its higher total expenditure is dominated by idle capacity, not additional resolution effort.',
  'Reducing detection session duration from four working days to two working hours reduces total project expenditure by '+fmt(setupSaving,0)+'%. '+fmt(100*(baseline.examination-cheap.examination)/(baseline.effort-cheap.effort),0)+'% of that saving comes directly from detection effort.',
  'Reducing detection session duration from four working days to two working hours saves '+fmt(environmentSavings[0],0)+'% of total project expenditure in a stable environment and '+fmt(environmentSavings[2],0)+'% in a volatile environment. The economic benefit of cheaper detection increases as confidence decays more rapidly.',
  'Among the improvements tested, reducing detection duration produces the greatest savings. There is considerable opportunity to improve software development economics without requiring teams to become better at discovering problems or deciding when to look for them.',
  ''
 ][page];
 body=storyEvidence(evidenceLayout(body),takeaway,titles[page+1],page===titles.length-1?'These are model-generated experiments, not observations of real teams.':page===5?'These compare specific changes of different magnitudes, not the return on equivalent process improvements.':'','On-demand detection competes for investment based on estimated economic value. Each session lasts its configured duration; additional participants affect its effectiveness and total expenditure.');
 if(preserveScroll&&updateComparison(root,body,hero)){decorateVocabulary(root);return;}
 root.innerHTML=reportFrame({name:"The economics of detection",titles,page,body,hero});
 decorateVocabulary(root);
 root.querySelector('.report-slide').scrollTop=scrollTop;
}
installReportSwipe(root,direction=>go(page+direction));
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='prev')go(page-1);else if(b.id==='next')go(page+1);else if(b.id==='fullscreen'){if(document.fullscreenElement)document.exitFullscreen?.();else root.requestFullscreen?.();}else if(b.dataset.slide!=null)go(Number(b.dataset.slide));});
root.addEventListener('change',e=>{});
let previousWidth=root.clientWidth;
new ResizeObserver(()=>{const width=root.clientWidth;if(width!==previousWidth){previousWidth=width;if(data)render(true);}}).observe(root);
window.addEventListener('hashchange',()=>{page=fromHash();render();window.scrollTo(0,0);if(document.fullscreenElement)root.scrollTop=0;});
window.addEventListener('keydown',e=>{if(root.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='ArrowRight'){e.preventDefault();go(page+1);}if(e.key==='ArrowLeft'){e.preventDefault();go(page-1);}});
try{const res=await fetch('./economics-of-listening.json');if(!res.ok)throw Error('Could not load report data');data=await res.json();page=fromHash();render();}catch(e){root.textContent='Unable to load report: '+e.message;}



