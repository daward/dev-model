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
 let html='';for(let v=ymin;v<=ymax+1e-9;v+=ymax/4){html+=line(l,y(v),r,y(v),'stroke="#e0e8e4"')+text(l-10,y(v)+4,Number(v.toFixed(2))+suffix,'text-anchor="end"');}
 for(const [i,v] of xvals.entries())if(!mobileWidth||xvals.length<=6||(logarithmic?[10,50,100,200,1000].includes(v):i%2===0||i===xvals.length-1))html+=text(x(v),b+20,v,'text-anchor="middle"');

 return {html,x,y,l,r,t,b};
}
let page=0,data,supplement;
const parts=['#347e77','#db8c56','#6986a0','#9ca3af'];
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const note=s=>'<p class="hint">'+s+' · '+data.size+'-unit project · '+data.people+' people · '+data.n+' simulations per configuration using the same random seeds. Means include only completed simulations.</p>';
const percentSaved=(before,after)=>100*(before-after)/before;
function priorityChart(rows,baseline){
 const extra=r=>100*(r.effort-baseline.effort)/baseline.effort;
 const max=Math.ceil(Math.max(...rows.map(extra))/4)*4;
 const a=axes(rows.map(r=>r.existing*100),max,'Detection priority (% of baseline)','Additional project expenditure (%)',{logarithmic:true,pad:8,ymin:Math.min(...rows.map(extra))<0?-max/4:0});
 let h=a.html,prev=null;
 rows.forEach(r=>{
  const v=extra(r),x=a.x(r.existing*100),y=a.y(v);
  if(prev)h+=line(prev[0],prev[1],x,y,'stroke="#347e77" stroke-width="3"');
  h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r.existing===1?6:4)+'" fill="#347e77"><title>'+fmt(v)+'% additional expenditure; '+fmt(r.effort)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';
  if(!mobileWidth||r.existing===.1||r.existing===1||r.existing===10)h+=text(x,y-13,fmt(v,v<0?2:1)+'%','text-anchor="middle"');
  prev=[x,y];
 });
 return compactChart(h,'Additional expenditure compared with 100% detection priority',mobileWidth||820,a.b+30,'Detection priority (% of baseline, logarithmic spacing)','Additional project expenditure (%)');
}
function detectionResolutionChart(rows){
 const keys=['examination','resolution'],labels=['Detection','Resolution'],colors=[parts[1],parts[2]];
 const max=Math.ceil(Math.max(...rows.flatMap(r=>keys.map(k=>r[k]??0)))/40)*40;
 const a=axes(rows.map(r=>r.existing*100),max,'Detection priority (% of baseline, logarithmic spacing)','Activity effort (person-days)',{logarithmic:true,pad:8});
 let h=a.html;
 keys.forEach((key,j)=>{let prev=null;rows.forEach(r=>{
  const v=r[key];if(v==null){prev=null;return;}
  const x=a.x(r.existing*100),y=a.y(v);
  if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');
  h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r.existing===.1||r.existing===1?6:4)+'" fill="'+colors[j]+'"><title>'+labels[j]+': '+fmt(v)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';
  prev=[x,y];
 });});
 return compactChart(h,'Detection and resolution by priority (10% vs 100% highlighted)',mobileWidth||820,a.b+30,'Detection priority (% of baseline, logarithmic spacing)','Activity effort (person-days)')+legend(labels,colors);
}
function costBreakdown(rows){
 const keys=['build','examination','resolution','review'];
 return mobileBars(rows.map(r=>({name:r.cost===.25?'2 person-hours':r.cost+' person-day'+(r.cost===1?'':'s'),value:fmt(r.effort,0)+' person-days',segments:keys.map((k,j)=>[r[k]??0,parts[j]])})),Math.ceil(Math.max(...rows.map(r=>r.effort))/100)*100,'Delivery effort (person-days)','Work to organize a review','Where project effort goes at 100% detection priority')+legend(['Building','Detection','Resolution','Code review'],parts);
}
function render(preserveScroll=false){
 mobileWidth=root.clientWidth<=780?Math.max(220,root.clientWidth-34):0;
 const scrollTop=preserveScroll?(root.querySelector('.report-slide')?.scrollTop??0):0;
 let body='',hero='';
 const a=[...supplement.priority,...data.sweep[0].filter(r=>r.existing>=1)],reluctant=a.find(r=>r.existing===.1),baseline=a.find(r=>r.existing===1),cautious=a.find(r=>r.existing===10),cheap=data.sweep.at(-1).find(r=>r.existing===1);
 const environmentSavings=data.focus.map(g=>percentSaved(g[0][1].effort,g[1][1].effort));
 const setupSaving=percentSaved(baseline.effort,cheap.effort);
 if(page===0){
  body='<div class="intro story-introduction"><p>Much of software development consists of establishing confidence that the software is correct and that it solves the right problems. The difficulty is knowing how much effort is enough. Confidence is hard to quantify, and mistakes may not become apparent until long after the software has been built. Scheduled reviews, demonstrations and release gates give teams a practical means of managing this problem.</p><p>These practices reflect an economic tradeoff. Detecting problems takes time away from building, but discovering problems late can be expensive. As the cost and effectiveness of detection change, practices that once made economic sense may become less appropriate. What determines the economic value of detection, and which improvements to detection have the greatest effect on the effort required to deliver software?</p></div><section class="story-experiment"><h2>The experiment</h2><p>A team of 10 delivers the same 200-unit project under different detection conditions. Rather than following a prescribed review schedule, the team chooses when to perform detection based on expected savings and cost. The experiments vary detection priority, setup cost, confidence decay and detection effectiveness.</p></section>'+note('720 simulations: 576 baseline runs across 36 configurations (including repeated configurations) and 144 supplemental runs (48 reciprocal-priority and 96 doubled-effectiveness runs). The same strict release criteria apply throughout.');
 }
 if(page===1){
  body='<p>Suppose a team could reliably estimate the savings associated with conducting a design review. At the reference detection priority (100%), a team would conduct the review whenever the estimated savings justified the cost. A more cautious team at 200% priority might conduct reviews even when the expected savings were only half the cost, while a more reluctant team would require substantially greater savings.</p><p>With a fixed setup cost of four person-days per detection session, how much additional project expenditure results from being too cautious or too reluctant?</p>'+priorityChart(a,baseline)+note('Fixed setup cost: four person-days per detection session, plus variable effort. Detection priority is expressed as a percentage of the 1× economic threshold: 200% halves the expected savings required; 10% requires ten times the expected savings. Priority does not prescribe review frequency. The reference is the mean delivery expenditure at 100% priority, not a proven optimum. The 50% team spent '+fmt(baseline.effort-a.find(r=>r.existing===.5).effort,1)+' person-days less on average in these 16 matched runs. Completed simulations are shown in each point’s tooltip.');
 }
 if(page===2){
  body='<p>The cost of being overly cautious is familiar to many software teams: too much time spent in reviews and too little time spent building. But a team that takes the “move fast and break things” approach incurs almost as much additional expenditure, despite spending less time on detection. Where does that extra work come from?</p>'+detectionResolutionChart(a)+note('Four person-days fixed setup cost per detection session, plus variable effort. Priorities for built and planned work are equal. In the model, resolution effort depends on the work concerned at discovery; the chart shows aggregate effort and does not measure the size or timing of individual discoveries.');
 }
 if(page===3){
  const rows=data.sweep.map(g=>g.find(r=>r.existing===1)).sort((a,b)=>a.cost-b.cost);
  body='<p>A team that wants to move quickly has good reason to resist additional reviews when organizing each review takes four person-days. But would that resistance still make economic sense if organizing a review took only two person-hours?</p><p>Detection priority remains at 100%, while the cost of organizing each detection session is reduced.</p>'+costBreakdown(rows)+note('Equal 100% priority for built and planned work; only fixed detection setup cost varies. Detection effectiveness, resolution capabilities and confidence decay stay constant. Cheaper detection reduced total effort at all six tested priorities.');
 }
 if(page===4){
  const labels=['Stable (0.005)','Normal (0.025)','Volatile (0.05)'];
  const rows=labels.map((label,i)=>({name:label,value:fmt(environmentSavings[i],0)+'%',segments:[[environmentSavings[i],parts[0]]]}));
  body='<p>A design review may establish considerable confidence in a design, but changes in customer requirements, technology or other parts of the project can invalidate that confidence. In a rapidly changing environment, continually establishing confidence in the work can become a substantial part of software development.</p><p>Each environment compares a four-person-day setup cost with a two-person-hour setup cost, at the same 200% detection priority.</p>'+mobileBars(rows,30,'Reduction in project expenditure (%)','Environment (daily confidence decay)','Savings from reducing detection setup cost from 4 person-days to 2 person-hours')+'<div class="tablewrap"><table><thead><tr><th>Environment</th><th>4-person-day setup (person-days)</th><th>2-person-hour setup (person-days)</th><th>Reduction (%)</th></tr></thead><tbody>'+labels.map((label,i)=>'<tr><td>'+label+'</td><td>'+fmt(data.focus[i][0][1].effort,1)+'</td><td>'+fmt(data.focus[i][1][1].effort,1)+'</td><td>'+fmt(environmentSavings[i],1)+'</td></tr>').join('')+'</tbody></table></div>'+note('Equal 200% priority for built and planned work. Savings are relative to mean delivery expenditure at the four-person-day setup cost in the same environment. Only confidence decay and fixed detection setup cost vary.');
 }
 if(page===5){
  const timingSavings=[reluctant,cautious].map(r=>percentSaved(r.effort,baseline.effort));
  const timingLow=Math.min(...timingSavings),timingHigh=Math.max(...timingSavings);
  const effectivenessSavings=supplement.effectiveness.cells.filter(c=>c.cost===4).map(c=>percentSaved(c.baseline,c.mean)),effLow=Math.min(...effectivenessSavings),effHigh=Math.max(...effectivenessSavings);
  body='<p>So far, the experiments have established the cost of being too cautious or too cavalier about detection, as well as the benefits of reducing the effort required to organize a review. However, detection can also be improved through a more experienced team or better tools, allowing more problems to be discovered for the same investigative effort.</p><p>Which of these improvements has the greatest effect on total project expenditure?</p>'+mobileBars([
   {name:'Better detection timing',note:'10% or 1,000% → 100% priority (range across the two starting priorities)',value:fmt(timingLow,0)+'–'+fmt(timingHigh,0)+'%',segments:[[timingLow,'#db8c56'],[timingHigh-timingLow,'#f2c8aa']]},
   {name:'Lower detection setup cost',note:'4 person-days → 2 person-hours (16× reduction; 100% priority)',value:fmt(setupSaving,0)+'%',segments:[[setupSaving,'#347e77']]},
   {name:'Greater detection effectiveness',note:'50 → 100 rate (2×; range: built, planned, or equal priority)',value:fmt(effLow,1)+'–'+fmt(effHigh,1)+'%',segments:[[effLow,'#397eb2'],[effHigh-effLow,'#a6c6df']]}
  ],Math.ceil(Math.max(timingHigh,setupSaving,effHigh)/4)*4,'Reduction in project expenditure (%)','Improvement','Project expenditure saved by each improvement')+note('Normal environment. Each comparison starts with a four-person-day fixed setup cost and baseline detection effectiveness. For better timing, the 10% and 1,000% priority teams are compared with the 100% team, relative to the starting expenditure of each. For lower detection setup cost, the 100% priority team changes only detection setup cost. For greater effectiveness, the detection rate doubles from 50 to 100 at fixed setup cost and priorities; the range covers the three tested priority strategies (favor built work, favor planned work, or equal priority for both). The pale portions show the range of mean savings across tested configurations, not confidence intervals. All comparisons use the saved v0.26 experiments. The additional experiment runs 16 matching seeds at each of six configurations; all 96 completed. <a href="./detection-supplement.json">Supplemental experiment results (JSON)</a>.');
 }
 if(page===6)body='<div class="intro"><p>A team can avoid some of the bureaucracy associated with detection by being more cavalier about whether the work remains aligned. Alternatively, more experienced reviewers or better tools can make the time spent in a review more productive. A third possibility receives comparatively little attention: reducing the effort required to organize and conduct a review.</p><p>A design review that takes four person-days to organize needs to uncover a fairly significant problem to justify the effort. A review that takes two person-hours does not. Problems that were previously too expensive to look for become worth looking for, particularly while relatively little work has been built around them.</p><p>Of the improvements considered in these experiments, the greatest savings came from making detection cheaper. Reviews are worth doing; the greatest opportunity may be in making them easy to do.</p><p>The relationship between detection priority, cost and effectiveness can be explored further in the <a href="../playground.html">playground</a>, under different project and environmental conditions.</p></div><p class="hint">Model-generated experiments, not observed team data. Strict release throughout; estimated corrective building in the supporting data is not treated as full lifecycle cost. <a href="./economics-of-listening.json">Download 576 baseline runs (JSON)</a> · <a href="./detection-supplement.json">Download 144 supplemental runs (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/779a16c6af4e7e70154a3574896f048d24ad2c4b/scripts/economics-of-listening-report.mjs">Baseline reproduction script</a> · <a href="https://github.com/daward/dev-model/blob/main/ui/reports/detection-reproduction.md">Reproduce all experiments</a></p>';
 const takeaway=[
  '',
  'Being excessively cautious or cavalier about detection has comparable economic consequences. In this experiment, a tenfold increase in detection priority increases project expenditure by '+fmt(100*(cautious.effort-baseline.effort)/baseline.effort,0)+'%, while reducing priority to one-tenth increases expenditure by '+fmt(100*(reluctant.effort-baseline.effort)/baseline.effort,0)+'%.',
  'The “move fast and break things” team spends less time on detection, but more of the work may be affected by a problem by the time that problem is discovered. Resolving the alignment need becomes more difficult. In this example, reducing priority from 100% to 10% saves '+fmt(baseline.examination-reluctant.examination,0)+' person-days on detection but adds '+fmt(reluctant.resolution-baseline.resolution,0)+' person-days of resolution, before accounting for corrective building.',
  'Reducing the setup cost of detection from four person-days to two person-hours reduces total project expenditure by '+fmt(setupSaving,0)+'%. Nearly two-thirds of that saving comes from activities other than detection itself, particularly resolution. Under these conditions, practices that once looked like red tape can become an economic asset.',
  'Reducing detection setup costs from four person-days to two person-hours saves '+fmt(environmentSavings[0],0)+'% of total project expenditure in a stable environment and '+fmt(environmentSavings[2],0)+'% in a volatile environment. The economic benefit of cheaper detection increases as confidence decays more rapidly.',
  'Among the improvements tested, reducing the cost of organizing detection produces the greatest savings. There is considerable opportunity to improve software development economics without requiring teams to become better at discovering problems or deciding when to look for them.',
  ''
 ][page];
 body=storyEvidence(evidenceLayout(body),takeaway,titles[page+1],page===titles.length-1?'These are model-generated experiments, not observations of real teams.':page===5?'These compare specific changes of different magnitudes, not the return on equivalent process improvements.':'');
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
try{const res=await fetch('./economics-of-listening.json');if(!res.ok)throw Error('Could not load report data');data=await res.json();const extra=await fetch('./detection-supplement.json');if(!extra.ok)throw Error('Could not load supplemental experiment data');supplement=await extra.json();page=fromHash();render();}catch(e){root.textContent='Unable to load report: '+e.message;}



