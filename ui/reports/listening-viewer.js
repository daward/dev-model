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
function axes(xvals,ymax,xlabel,ylabel,{suffix='',categorical=false,logarithmic=false,pad=0,ymin=0,label=v=>v}={}){
 if(mobileWidth)pad=Math.min(pad,12);const l=mobileWidth?54:90,r=mobileWidth?mobileWidth-24:790,t=20,b=mobileWidth?230:280,x=v=>l+pad+(categorical?xvals.indexOf(v)/(xvals.length-1):logarithmic?Math.log(v/xvals[0])/Math.log(xvals.at(-1)/xvals[0]):(v-xvals[0])/(xvals.at(-1)-xvals[0]))*(r-l-2*pad),y=v=>b-(v-ymin)/(ymax-ymin)*(b-t);
 let html='';const ticks=Array.from({length:5},(_,i)=>ymin+(ymax-ymin)*i/4);for(const v of ticks){html+=line(l,y(v),r,y(v),'stroke="'+(v===0?'#a9bab5':'#e0e8e4')+'"')+text(l-10,y(v)+4,Number(v.toFixed(2))+suffix,'text-anchor="end"');}
 for(const [i,v] of xvals.entries())if(!mobileWidth||xvals.length<=6||i%2===0||v===1||i===xvals.length-1)html+=text(x(v),b+20,label(v),'text-anchor="middle"');

 return {html,x,y,l,r,t,b};
}
let page=0,data;
const parts=['#347e77','#db8c56','#6986a0','#9ca3af','#ec4899'];
const idle=r=>r.idle??Math.max(0,r.effort-r.build-r.examination-r.resolution-r.review);
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const note=s=>'<p class="hint">'+s+' · '+data.people+' people. Means include only completed simulations.</p>';
const percentSaved=(before,after)=>100*(before-after)/before;
const priorityLabel=v=>v===1?'Balanced':v<1?'÷'+Math.round(1/v):'×'+v;
const priorityAxis='Detection prioritization relative to balance';
const delivered=r=>r.completed===r.attempted;
function priorityChart(groups){
 const colors=['#347e77','#7c3aed'];
 const extra=(r,base)=>100*(r.effort-base.effort)/base.effort;
 const values=groups.flatMap(rows=>rows.filter(delivered).map(r=>extra(r,rows.find(b=>b.existing===1))));
 const max=Math.max(25,Math.ceil(Math.max(...values)/25)*25),min=Math.min(0,Math.floor(Math.min(...values)/5)*5);
 const a=axes(groups[0].map(r=>r.existing),max,priorityAxis,'Additional delivery expenditure (%)',{logarithmic:true,pad:10,label:priorityLabel,ymin:min});
 let h=a.html;
 groups.forEach((rows,j)=>{
  const base=rows.find(r=>r.existing===1);let prev=null;
  rows.forEach(r=>{
   if(!delivered(r)){prev=null;return;}
   const v=extra(r,base),x=a.x(r.existing),y=a.y(v);
   if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');
   h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r.existing===1?6:4)+'" fill="'+colors[j]+'"><title>'+fmt(v)+'% additional effort; '+fmt(r.effort)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';
   if(!mobileWidth&&r.existing!==1)h+=text(x,y+(j===0?18:-12),fmt(v,0)+'%','text-anchor="middle"');
   prev=[x,y];
  });
 });
 return compactChart(h,'Expenditure relative to balanced detection',mobileWidth||820,a.b+30,priorityAxis,'Additional delivery expenditure (%)')+legend(groups.map(r=>(r[0].size??data.size)+' units'),colors);
}
function detectionResolutionChart(rows){
 const keys=['build','examination','resolution','review','idle'],labels=['Implementation','Detection','Resolution','Code review','Idleness'],colors=parts;
 rows=rows.filter(delivered);
 rows=rows.map(r=>({...r,idle:idle(r)}));
 const max=Math.ceil(Math.max(...rows.flatMap(r=>keys.map(k=>r[k]??0)))/40)*40;
 const a=axes(rows.map(r=>r.existing),max,priorityAxis,'Activity effort (person-days)',{logarithmic:true,pad:8,label:priorityLabel});
 let h=a.html;
 keys.forEach((key,j)=>{let prev=null;rows.forEach(r=>{
  const v=r[key];if(v==null){prev=null;return;}
  const x=a.x(r.existing),y=a.y(v);
  if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');
  h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r.existing===rows[0].existing||r.existing===1?6:4)+'" fill="'+colors[j]+'"><title>'+labels[j]+': '+fmt(v)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';
  prev=[x,y];
 });});
 return compactChart(h,'Project effort by detection prioritization',mobileWidth||820,a.b+30,priorityAxis,'Activity effort (person-days)')+legend(labels,colors);
}
function costBreakdown(rows){
 const keys=['build','examination','resolution','review','idle'];
 rows=rows.map(r=>({...r,idle:idle(r)}));
 return mobileBars(rows.map(r=>({name:r.cost===.25?'2 working hours':r.cost+' working day'+(r.cost===1?'':'s'),value:fmt(r.effort,0)+' person-days',segments:keys.map((k,j)=>[r[k]??0,parts[j]])})),Math.ceil(Math.max(...rows.map(r=>r.effort))/100)*100,'Delivery effort (person-days)','Detection session duration','Where project effort goes with balanced detection')+legend(['Building','Detection','Resolution','Code review','Idleness'],parts);
}
function render(preserveScroll=false){
 mobileWidth=root.clientWidth<=780?Math.max(220,root.clientWidth-34):0;
 const scrollTop=preserveScroll?(root.querySelector('.report-slide')?.scrollTop??0):0;
 let body='',hero='';
 const groups=data.prioritySweep??[data.reciprocal??data.sweep[0]],a=groups[0],reluctant=a[0],baseline=a.find(r=>r.existing===1),cautious=a.find(r=>r.existing===5),cheap=data.sweep.at(-1).find(r=>r.existing===1),costBaseline=data.sweep[0].find(r=>r.existing===1);
 const setupSaving=percentSaved(costBaseline.effort,cheap.effort);
 const environmentSavings=data.focus.map(g=>percentSaved(g[0][1].effort,g[1][1].effort));
 const outcome=(r)=>r.effort==null?'No delivery':fmt(r.effort,0)+' person-days';
 const savingsTable=(rows)=>'<div class="tablewrap"><table><thead><tr><th>Change</th><th>Before</th><th>After</th><th>Reduction</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+fmt(r.before,0)+'</td><td>'+fmt(r.after,0)+'</td><td>'+fmt(r.saving,1)+'%</td></tr>').join('')+'</tbody></table></div>';
 let takeaway='';
 if(page===0){
  body='<div class="intro story-introduction"><p>Much of software development consists of establishing confidence that the software is correct and that it solves the right problems. The difficulty is knowing how much effort is enough. Confidence is hard to quantify, and mistakes may not become apparent until long after the software has been built. Scheduled reviews, demonstrations and release gates give teams a practical means of managing this problem.</p><p>These practices reflect an economic tradeoff. Detecting problems takes time away from building, but discovering problems late can be expensive. As the cost and effectiveness of detection change, practices that once made economic sense may become less appropriate. What determines the economic value of detection, and which improvements to detection have the greatest effect on the effort required to deliver software?</p></div><section class="story-experiment"><h2>The experiment</h2><p>Teams of 10 deliver projects under different detection conditions. Detection competes with implementation and resolution based on estimated savings and cost, instead of a prescribed review schedule. The priority experiment compares 200- and 400-unit projects; subsequent experiments vary detection duration, confidence decay and effectiveness.</p></section>'+note((data.simulations??720)+' simulations in total. '+(data.priorityN??data.n)+' matched seeds per priority and size; '+data.n+' per other configuration. Strict release throughout. Unvaried parameters use model defaults.');
 }
 if(page===1){
  const extremes=groups.map(rows=>{const r=rows.at(-1);return (r.size??data.size)+' units: '+r.completed+'/'+r.attempted+' delivered'+(r.completed?' (completed-run mean '+outcome(r)+')':'')}).join('; ');
  body='<p>Suppose a team could reliably estimate the savings associated with conducting a design review. A balanced team would conduct the review whenever its economic value justified the investment. A more cautious team might conduct it sooner, while a more reluctant team would spend its time building instead. Neither changes the duration or effectiveness of detection.</p><p>When a detection session takes four working days, how much additional project expenditure results from being too cautious or too reluctant?</p>'+priorityChart(groups)+'<p class="chart-qualification">At ten times the balanced priority: '+extremes+'. Incomplete configurations are not plotted as delivery costs.</p>'+note('Four-working-day detection sessions. '+(data.priorityN??data.n)+' matched simulations at each priority and project size. Each curve is relative to its own balanced mean; the experiment budget is '+data.limit+' times nominal implementation effort. Failure to deliver within that budget is not proof that delivery is impossible.');
  takeaway='Both excessive and insufficient detection can increase total expenditure. In the 200-unit project, a fivefold increase in detection priority increases expenditure by '+fmt(100*(cautious.effort-baseline.effort)/baseline.effort,0)+'%, while reducing priority to one tenth increases expenditure by '+fmt(100*(reluctant.effort-baseline.effort)/baseline.effort,0)+'%. Balance has the lowest observed mean at both project sizes; half priority is competitive at 400 units.';
 }
 if(page===2){
  body='<p>The cost of being overly cautious is familiar to many software teams: too much time spent in reviews and too little time spent building. A team that takes the “move fast and break things” approach can also incur additional expenditure, despite being more reluctant to conduct detection. Where does that extra work come from?</p>'+detectionResolutionChart(a)+note('Four-working-day sessions; only configurations with all runs delivered are plotted. Expenditure by activity is measured in person-days; idleness is paid capacity not used for productive activity. '+(data.priorityN??data.n)+' matched seeds per priority.');
  takeaway='The “move fast and break things” team ends up spending '+fmt(reluctant.build-baseline.build,0)+' additional person-days building and '+fmt(idle(reluctant)-idle(baseline),0)+' additional person-days idle. It even spends '+fmt(reluctant.examination-baseline.examination,0)+' more person-days on detection over the life of the project. Reluctance to detect early does not necessarily mean less detection overall.';
 }
 if(page===3){
  const rows=data.sweep.map(g=>g.find(r=>r.existing===1)).sort((a,b)=>a.cost-b.cost);
  body='<p>A team that wants to move quickly has good reason to resist additional reviews when each review takes four working days. But would that resistance still make economic sense if a review took only two working hours?</p><p>Detection priority remains balanced, while the duration of each detection session is reduced.</p>'+costBreakdown(rows)+note(rows.map(r=>r.cost+' days: '+r.completed+'/'+r.attempted+' delivered').join('; ')+'. All comparisons use the same '+data.n+' seeds.');
  takeaway='Reducing detection duration from four working days to two working hours reduces total project expenditure by '+fmt(setupSaving,0)+'%. Practices that once looked like red tape can become an economic asset.';
 }
 if(page===4){
  const labels=data.decays.map((d,i)=>['Stable','Normal','Volatile'][i]+' ('+d+')');
  const rows=labels.map((name,i)=>({name,before:data.focus[i][0][1].effort,after:data.focus[i][1][1].effort,saving:environmentSavings[i]}));
  body='<p>A design review may establish considerable confidence in a design, but changes in customer requirements, technology or other parts of the project can erode that confidence. In a rapidly changing environment, continually establishing confidence in the work can become a substantial part of software development.</p><p>Each environment compares a four-working-day detection session with a two-working-hour session, at the same detection priority.</p>'+(rows.every(r=>r.saving>=0)?mobileBars(rows.map(r=>({name:r.name,value:fmt(r.saving,0)+'%',segments:[[r.saving,parts[0]]]})),Math.max(10,Math.ceil(Math.max(...environmentSavings)/10)*10),'Reduction in project expenditure (%)','Environment (daily confidence decay)','Savings from reducing detection duration from 4 days to 2 hours'):'')+savingsTable(rows)+note('Environment comparison uses twice balanced detection priority for both built and planned work, held fixed across durations. Means describe completed runs only. '+data.focus.map((g,i)=>labels[i]+': '+g[0][1].completed+'/'+g[0][1].attempted+' and '+g[1][1].completed+'/'+g[1][1].attempted+' delivered').join('; ')+'.');
  takeaway='Reducing detection duration from four days to two hours saves '+fmt(environmentSavings[0],0)+'% of total project expenditure in a stable environment and '+fmt(environmentSavings[2],0)+'% in a volatile environment. The economic benefit of cheaper detection increases in these experiments as confidence decays more rapidly.';
 }
 if(page===5){
  const timingSavings=[reluctant,cautious].map(r=>percentSaved(r.effort,baseline.effort));
  const effectivenessSavings=(data.effectiveness??effectivenessEvidence).cells.filter(c=>c.cost===4).map(c=>percentSaved(c.baseline,c.mean));
  const ranges=[{name:'Restore balanced priority (÷10 or ×5)',lo:Math.min(...timingSavings),hi:Math.max(...timingSavings),color:'#db8c56',light:'#f2c8aa'},{name:'Shorter detection (4 days → 2 hours)',lo:setupSaving,hi:setupSaving,color:'#347e77',light:'#347e77'},{name:'Double detection effectiveness',lo:Math.min(...effectivenessSavings),hi:Math.max(...effectivenessSavings),color:'#397eb2',light:'#a6c6df'}];
  body='<p>So far, the experiments have established the cost of being too cautious or too cavalier about detection, as well as the benefits of reducing the time required for a review. However, detection can also be improved through a more experienced team or better tools, allowing more problems to be discovered for the same investigative effort.</p><p>Which of these improvements has the greatest effect on total project expenditure?</p>'+(ranges.every(r=>r.lo>=0)?mobileBars(ranges.map(r=>({name:r.name,value:fmt(r.lo,0)+(r.lo===r.hi?'':'–'+fmt(r.hi,0))+'%',segments:[[r.lo,r.color],[r.hi-r.lo,r.light]]})),Math.max(10,Math.ceil(Math.max(...ranges.map(r=>r.hi))/10)*10),'Reduction in project expenditure (%)','Improvement','Project expenditure saved by each improvement'):'<div class="tablewrap"><table><thead><tr><th>Improvement</th><th>Reduction in expenditure</th></tr></thead><tbody>'+ranges.map(r=>'<tr><td>'+r.name+'</td><td>'+fmt(r.lo,1)+(r.lo===r.hi?'':' to '+fmt(r.hi,1))+'%</td></tr>').join('')+'</tbody></table></div>')+note('Normal environment. The priority comparison uses '+(data.priorityN??data.n)+' matched seeds; the duration and effectiveness comparisons use '+data.n+'. Effectiveness increases from '+fmt(data.effectiveness?.rateBefore??.4,2)+' to '+fmt(data.effectiveness?.rateAfter??.8,2)+' across three fixed priority strategies. Ranges compare configurations, not statistical intervals. These are changes of different magnitudes.');
  takeaway='Shorter detection sessions save '+fmt(setupSaving,0)+'% of delivery expenditure in the balanced comparison. Restoring balance saves '+fmt(ranges[0].lo,0)+'–'+fmt(ranges[0].hi,0)+'%; doubling effectiveness saves '+fmt(ranges[2].lo,0)+'–'+fmt(ranges[2].hi,0)+'%.';
 }
 if(page===6)body='<div class="intro"><p>A team can avoid some of the bureaucracy associated with detection by being more cavalier about whether the work remains aligned. Alternatively, more experienced reviewers or better tools can make the time spent in a review more productive. A third possibility receives comparatively little attention: reducing the time required to conduct a review.</p><p>A design review that takes four working days needs to uncover a fairly significant problem to justify the effort. A review that takes two working hours does not. Problems that were previously too expensive to look for become worth looking for, particularly while relatively little work has been built around them.</p><p>Making detection cheaper produced substantial savings, although correcting severe misprioritization saved more in the tested cases. Reviews are worth doing; there is an opportunity in making them easy to do.</p><p>The relationship between detection priority, duration and effectiveness can be explored further in the <a href="../playground.html">playground</a>, under different project and environmental conditions.</p></div><p class="hint">Model-generated experiments, not observed team data. <a href="./economics-of-listening.json">Download experiment results and configurations (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-listening-report.mjs">Reproduction script</a></p>';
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



