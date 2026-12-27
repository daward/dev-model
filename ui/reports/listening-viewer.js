import {effectivenessEvidence} from './detection-effectiveness.js';
import {storyMethod,axisChart,reportFrame,storyEvidence,installReportSwipe,decorateVocabulary,updateComparison,comparisonImpact,compactChart,mobileBars,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
import {reportTitles} from './report-titles.js';
const titles=reportTitles['economics-of-listening'];
const sc=['#2563eb','#ea580c','#059669'],ac=['#2563eb','#f59e0b','#9333ea','#c4b5fd','#ea580c','#047857','#5eead4','#9ca3af','#475569'];
const fmt=(v,d=1)=>v==null?'—':v.toFixed(d);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const legend=(labels,colors)=>'<div class="legend">'+labels.map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+esc(l)+'</span>').join('')+'</div>';
const svg=(inner,label,w=820,h=350)=>'<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(label)+'">'+inner+'</svg>';
const text=(x,y,s,more='')=>'<text x="'+x+'" y="'+y+'" font-size="13" fill="#425e58" '+more+'>'+esc(s)+'</text>';
const line=(x1,y1,x2,y2,more='')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" '+more+'/>';
const rect=(x,y,w,h,fill,more='')=>'<rect x="'+x+'" y="'+y+'" width="'+Math.max(0,w)+'" height="'+Math.max(0,h)+'" fill="'+fill+'" '+more+'/>';
let mobileWidth=0;
function axes(xvals,ymax,xlabel,ylabel,{suffix='',categorical=false,logarithmic=false,pad=0}={}){
 if(mobileWidth)pad=Math.min(pad,12);const l=mobileWidth?54:90,r=mobileWidth?mobileWidth-24:790,t=20,b=mobileWidth?230:280,x=v=>l+pad+(categorical?xvals.indexOf(v)/(xvals.length-1):logarithmic?Math.log(v/xvals[0])/Math.log(xvals.at(-1)/xvals[0]):(v-xvals[0])/(xvals.at(-1)-xvals[0]))*(r-l-2*pad),y=v=>b-v/ymax*(b-t);
 let html='';for(let i=0;i<=4;i++){const v=ymax*i/4;html+=line(l,y(v),r,y(v),'stroke="#e0e8e4"')+text(l-10,y(v)+4,Number(v.toFixed(2))+suffix,'text-anchor="end"');}
 for(const [i,v] of xvals.entries())if(!mobileWidth||xvals.length<=6||i%2===0||i===xvals.length-1)html+=text(x(v),b+20,v,'text-anchor="middle"');

 return {html,x,y,l,r,t,b};
}
let page=0,data;
const parts=['#347e77','#db8c56','#6986a0','#9ca3af'];
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const note=s=>'<p class="hint">'+s+' · '+data.size+'-unit project · '+data.people+' people · '+data.n+' simulations per configuration using the same random seeds. Means include only completed simulations.</p>';
const best=(a,key='effort')=>a.filter(r=>r[key]!=null).reduce((b,r)=>!b||r[key]<b[key]?r:b,null);
function priorityChart(groups,colors){const max=Math.ceil(Math.max(...groups.flat().map(r=>r.effort??0))/100)*100,a=axes(data.priorities,max,'Detection priority (×)','Total expenditure (person-days)',{logarithmic:true});let h=a.html;groups.forEach((g,j)=>{let prev=null;const b=best(g);g.forEach(r=>{if(r.effort==null){prev=null;return;}const x=a.x(r.existing),y=a.y(r.effort);if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r===b?7:4)+'" fill="'+colors[j]+'"><title>'+fmt(r.effort)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';if(groups.length===1&&(!mobileWidth||r===b))h+=text(x,y-13,fmt(r.effort,0),'text-anchor="middle"');prev=[x,y];});});return compactChart(h,'Delivery effort by detection priority',mobileWidth||820,a.b+30,'Detection priority (×, logarithmic spacing)','Delivery effort (person-days)');}
function detectionResolutionChart(rows){
 const keys=['examination','resolution'],labels=['Detection','Resolution'],colors=[parts[1],parts[2]];
 const max=Math.ceil(Math.max(...rows.flatMap(r=>keys.map(k=>r[k]??0)))/40)*40;
 const a=axes(data.priorities,max,'Detection priority (×, logarithmic spacing)','Activity effort (person-days)',{logarithmic:true,pad:8});
 let h=a.html;
 keys.forEach((key,j)=>{let prev=null;rows.forEach(r=>{
  const v=r[key];if(v==null){prev=null;return;}
  const x=a.x(r.existing),y=a.y(v);
  if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');
  h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r.existing===.05||r.existing===1?6:4)+'" fill="'+colors[j]+'"><title>'+labels[j]+': '+fmt(v)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';
  prev=[x,y];
 });});
 return compactChart(h,'Detection and resolution effort by priority',mobileWidth||820,a.b+30,'Detection priority (×, logarithmic spacing)','Activity effort (person-days)')+legend(labels,colors);
}
function costBreakdown(rows){
 const keys=['build','examination','resolution','review'];
 return mobileBars(rows.map(r=>({name:r.cost+' person-day'+(r.cost===1?'':'s'),value:fmt(r.effort,0)+' person-days',segments:keys.map((k,j)=>[r[k]??0,parts[j]])})),Math.ceil(Math.max(...rows.map(r=>r.effort))/100)*100,'Delivery effort (person-days)','Detection setup cost (person-days)','Where project effort goes at 1× priority')+legend(['Building','Detection','Resolution','Code review'],parts);
}
const spread=g=>Math.max(...g.map(r=>r.effort))-Math.min(...g.map(r=>r.effort));
function render(preserveScroll=false){mobileWidth=root.clientWidth<=780?Math.max(220,root.clientWidth-34):0;const scrollTop=preserveScroll?(root.querySelector('.report-slide')?.scrollTop??0):0;let body='',hero='';const a=data.sweep[0],normal=data.focus[1],reluctant=a.find(r=>r.existing===.05),baseline=a.find(r=>r.existing===1),cheap=data.sweep.at(-1).find(r=>r.existing===1);
 const environmentSavings=data.focus.map(g=>g[0][1].effort-g[1][1].effort);
 if(page===0)body='<div class="intro story-introduction"><p>A design review can prevent weeks of unnecessary implementation. It can also consume an afternoon of a dozen busy developers without uncovering anything worth changing. Both experiences are familiar to anyone who develops software.</p><p>How do we decide when to stop building and look for problems? And what if we could change the economics of that decision?</p></div><section class="story-experiment"><h2>The experiment</h2><p>We follow a simulated team delivering a software project. We vary how readily the team investigates, the cost of investigating, and how quickly its knowledge becomes stale. We then compare ways of improving detection.</p></section>'+note('576 baseline simulations across 36 configurations, including repeated baseline configurations, plus 96 simulations of increased detection effectiveness. Detection occurs when expected savings justify its cost. This report studies the economics of on-demand detection only. Priority changes that decision; it does not apply to the mandatory progress-based or time-based schedules used in the other reports.');
 if(page===1){
  body='<p>Suppose organizing an investigation takes four person-days. We can make the team more or less willing to stop building and investigate. At 1× priority, the team looks when the expected savings justify the cost. At 2×, it is willing to investigate even when the expected savings are only half the cost.</p>'+priorityChart([a],['#347e77'])+note('Setup cost: four person-days, plus variable effort. Same priority for existing and future work. The large dot is the lowest tested mean, not a precise optimum.');
 }
 if(page===2){
  body='<p>Why does the team with very low detection priority spend more overall? We keep the four-person-day setup cost and look at where the effort goes. In the model, the effort to answer a question depends on how much work it concerns when discovered. A mistake that has spread through the work can be harder to untangle.</p>'+detectionResolutionChart(a)+note('Four person-days fixed setup cost per detection session, plus variable effort. Priorities for built and planned work are equal. The chart shows aggregate effort; it does not measure the size or timing of individual discoveries.');
 }
 if(page===3){
  const rows=data.sweep.map(g=>g.find(r=>r.existing===1)).sort((a,b)=>a.cost-b.cost);
  body='<p>So far, looking for problems earlier has meant spending more effort on detection. What happens if we can organize an investigation with less effort? We hold the team’s priority at 1× and reduce the setup cost from four person-days to one day and then to two person-hours.</p>'+costBreakdown(rows)+note('Equal 1× priority for built and planned work; only fixed detection setup cost varies. Detection effectiveness, resolution capabilities and confidence decay are held constant. Cheaper detection reduced total effort at all six tested priorities.');
 }
 if(page===4){
  const labels=['Stable (0.005)','Normal (0.025)','Volatile (0.05)'];
  const rows=labels.map((label,i)=>({name:label,value:fmt(environmentSavings[i],0)+' person-days',segments:[[environmentSavings[i],parts[0]]]}));
  body='<p>When the environment changes quickly, what a team knows can become outdated sooner. We repeat the comparison between four-day and two-hour detection setup costs in three environments, keeping detection priority at 2× in all of them.</p>'+mobileBars(rows,Math.ceil(Math.max(...environmentSavings)/40)*40,'Delivery work saved (person-days)','Environment (daily confidence decay)','Savings from reducing detection setup cost')+note('Equal 2× detection priority for built and planned work. Savings are the difference in mean delivery effort between the two setup costs. Only confidence decay and fixed detection setup cost vary.');
 }
 if(page===5){
  const prioritySaving=spread(normal[0]);
  const effectivenessSavings=effectivenessEvidence.cells.filter(c=>c.cost===normal[0][0].cost).map(c=>c.baseline-c.mean),effLow=Math.min(...effectivenessSavings),effHigh=Math.max(...effectivenessSavings);
  const costSavings=normal[0].map((r,i)=>r.effort-normal[1][i].effort),low=Math.min(...costSavings),high=Math.max(...costSavings);
  body='<p>We have seen what happens when it becomes cheaper to look for problems. But a team could also get better at choosing what to investigate or finding problems with the same effort. Starting from a four-person-day setup cost, we compare three changes: choosing between built and planned work, reducing setup to two person-hours, and doubling detection effectiveness.</p>'+mobileBars([
   {name:'Better choice of priorities',value:fmt(prioritySaving,0),segments:[[prioritySaving,'#db8c56']]},
   {name:'Cheaper detection',value:fmt(low,0)+'–'+fmt(high,0),segments:[[low,'#347e77'],[high-low,'#93c9b8']]},
   {name:'Double detection effectiveness',value:fmt(effLow,0)+'–'+fmt(effHigh,0),segments:[[effLow,'#397eb2'],[effHigh-effLow,'#a6c6df']]}
  ],Math.ceil(Math.max(prioritySaving,high,effHigh)/20)*20,'Delivery work saved (person-days)','Improvement','Project work saved by each improvement')+note('Normal environment. Better choice of priorities is the difference between the most and least costly strategies for prioritizing built versus planned work at the four-day setup cost. These are changes of different magnitudes, not equivalent investments. All three improvements start from that cost and baseline effectiveness. Cheaper detection shows the range of savings across the three strategies when setup effort falls from 4 person-days to 2 person-hours, holding effectiveness constant. The pale portions show ranges across strategies, not confidence intervals. Favored priority: 2×; other: 0.25×. Equal priority: 2× for both. For effectiveness, double the detection rate from 50 to 100, holding setup cost and priorities constant. The additional experiment runs 16 matching seeds at each of six configurations; all 96 completed. At the lower setup cost, doubling effectiveness changed mean savings by −1 to 6 person-days. Same v0.26 engine as the original evidence. <a href="./detection-effectiveness.js">Supplemental experiment results</a>.');
 }
 if(page===6)body='<div class="intro"><p>There is good reason to be selective about when we look for problems. Investigating takes time, but waiting can leave a team with harder questions to answer later. Asking teams to investigate more often can be expensive.</p><p>Making detection cheaper changes the decision itself. The same team can justify investigating earlier, and the savings are not limited to detection: the modeled project also spends less effort on resolution and building. Those savings become more valuable as the environment changes faster.</p><p>When we try to improve how we develop software, we should consider whether we can reduce the cost of looking for problems. In these experiments that yielded more savings than the tested improvements to prioritization or effectiveness.</p></div><p class="hint">Model-generated experiments, not observed team data. Strict release throughout; estimated corrective building is included in the supporting data, not treated as full lifecycle cost. <a href="./economics-of-listening.json">Download experiment results and configurations (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-listening-report.mjs">Reproduction script</a></p>';
 const takeaway=[
  '',
  'At this cost, there is a good reason to stop looking and get back to building: more investigation is not always worth the time it takes.',
  'Moving from 0.05× to 1× costs '+fmt(baseline.examination-reluctant.examination,0)+' more person-days in detection but saves '+fmt(reluctant.resolution-baseline.resolution,0)+' in resolution alone. Beyond 1×, the additional resolution savings become smaller.',
  'The cheaper setup saves '+fmt(baseline.effort-cheap.effort,0)+' person-days overall. Only '+fmt(baseline.examination-cheap.examination,0)+' of those are detection effort; most of the savings come from less resolution, building and code review.',
  'Cheaper detection saves '+fmt(environmentSavings[0],0)+' person-days in the stable environment and '+fmt(environmentSavings[2],0)+' in the volatile one. Reducing the cost of finding out can help a team cope with change.',
  'Among the changes tested here, reducing the overhead of detection saves the most work. The team does not have to become better at finding problems to benefit from making it cheaper to look.',
  ''
 ][page];
 body=storyEvidence(evidenceLayout(body),takeaway,titles[page+1],page===titles.length-1?'These are model-generated experiments, not observations of real teams.':page===5?'These compare specific changes of different magnitudes, not the return on equal investments.':'');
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



