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
const palette=['#db8c56','#6986a0','#347e77'],parts=['#347e77','#db8c56','#6986a0','#9ca3af'],names=['Emphasize future work','Equal priority','Emphasize built work'];
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const note=s=>'<p class="hint">'+s+' · '+data.size+'-unit project · '+data.people+' people · '+data.n+' simulations per configuration using the same random seeds. Means include only completed simulations.</p>';
const best=(a,key='effort')=>a.filter(r=>r[key]!=null).reduce((b,r)=>!b||r[key]<b[key]?r:b,null);
const effortMax=()=>Math.max(400,Math.ceil(Math.max(0,...data.sweep.flat().map(r=>r.effort??0),...data.focus.flat(2).map(r=>r.adjusted??0))/100)*100);
function priorityChart(groups,colors){const max=effortMax(),a=axes(data.priorities,max,'Detection priority (×)','Total expenditure (person-days)',{categorical:true});let h=a.html;groups.forEach((g,j)=>{let prev=null;const b=best(g);g.forEach(r=>{if(r.effort==null){prev=null;return;}const x=a.x(r.existing),y=a.y(r.effort);if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');h+='<circle cx="'+x+'" cy="'+y+'" r="'+(r===b?7:4)+'" fill="'+colors[j]+'"><title>'+fmt(r.effort)+' person-days; '+r.completed+'/'+r.attempted+' delivered</title></circle>';if(groups.length===1&&(!mobileWidth||r===b))h+=text(x,y-13,fmt(r.effort,0),'text-anchor="middle"');prev=[x,y];});});return compactChart(h,'Delivery effort by detection priority',mobileWidth||820,a.b+30,'Detection priority (×)','Delivery effort (person-days)');}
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
function focusChart(groups,labels=names){
 const max=effortMax(),colors=['#db8c56','#347e77'],costLabels=['Expensive detection','Inexpensive detection'];
 if(mobileWidth)return mobileBars(labels.flatMap((label,i)=>groups.map((g,j)=>({name:label+' · '+costLabels[j],value:fmt(g[i].effort,0),segments:[[g[i].effort??0,colors[j]]]}))),max,'Delivery effort (person-days)',labels===names?'Detection priority strategy':'Environment','Delivery effort by detection cost and '+(labels===names?'priority strategy':'environment'));
 const x=v=>208+v/max*560;let h='';
 for(let i=0;i<=4;i++){const v=max*i/4;h+=line(x(v),12,x(v),250,'stroke="#e0e8e4"')+text(x(v),270,fmt(v,0),'text-anchor="middle"');}
 labels.forEach((label,i)=>{const y=22+i*80;h+=text(196,y+26,label,'text-anchor="end"');groups.forEach((g,j)=>{const r=g[i],v=r.effort;if(v==null)return;const yy=y+j*28;h+=rect(208,yy,x(v)-208,22,colors[j])+text(Math.min(790,x(v)+6),yy+15,fmt(v,0));});});
 return compactChart(h,'Delivery effort by detection cost and '+(labels===names?'priority strategy':'environment'),820,282,'Delivery effort (person-days)',labels===names?'Detection priority strategy':'Environment');
}
const spread=g=>Math.max(...g.map(r=>r.effort))-Math.min(...g.map(r=>r.effort));
function render(preserveScroll=false){mobileWidth=root.clientWidth<=780?Math.max(220,root.clientWidth-34):0;const scrollTop=preserveScroll?(root.querySelector('.report-slide')?.scrollTop??0):0;let body='',hero='';const a=data.sweep[0],b=best(a),normal=data.focus[1];
 if(page===0)body='<div class="intro story-introduction"><h2>When is learning more valuable than building?</h2><p>A design review can prevent weeks of unnecessary implementation. It can also consume an afternoon of a dozen busy developers without uncovering anything worth changing. Whether that review is worthwhile depends on what it costs and what it is likely to reveal.</p><p>When is a review worth the time it takes, and when would that time be better spent building?</p></div><section class="story-experiment"><h2>The experiment</h2><p>This experiment varies the priority and cost of detection to find when additional investigation saves effort and when it creates unnecessary work. It also compares the value of investigating work already built with investigating planned work.</p></section>'+note('576 simulations across 36 configurations, including repeated baseline configurations. Detection occurs when expected savings justify its cost. This report studies the economics of on-demand detection only. Priority changes that decision; it does not apply to the mandatory progress-based or time-based schedules used in the other reports.');
 if(page===1){
  body='<p>How readily should a team stop building to look for problems? At 1× priority, the team investigates when it expects to save more work than the investigation costs. At 2×, it is willing to investigate sooner, even when the expected savings are only half the cost.</p><p>Too little or too much detection increases total effort. The lowest measured effort is '+fmt(b.effort,1)+' person-days at '+b.existing+'× priority. This is the lowest tested mean, not a precise optimum.</p>'+priorityChart([a],['#347e77'])+note('Setup cost: four person-days, plus variable effort. Same priority for existing and future work. The large dot is the lowest tested mean, not a precise optimum.');
 }
 if(page===2){
  body='<p>When detection has a low priority, a team can build a great deal before discovering a problem. In the model, the effort to resolve a question depends on how much work it concerns at discovery. A mistake that has spread through the work can be harder to untangle.</p>'+detectionResolutionChart(a)+note('Four person-days fixed setup cost per detection session, plus variable effort. Priorities for built and planned work are equal. The chart shows aggregate effort; it does not measure the size or timing of individual discoveries.');
 }
 if(page===3){
  const rows=data.sweep.map(g=>g.find(r=>r.existing===1)).sort((a,b)=>a.cost-b.cost);
  body='<p>Cheaper detection lowered total effort at every tested priority. Here we hold priority at 1× to see why. With less effort needed to organize each investigation, the team can justify investigating sooner, while the questions it finds may still be easier to answer.</p>'+costBreakdown(rows)+note('Equal 1× priority for built and planned work; only fixed detection setup cost varies. Detection effectiveness, resolution capabilities and confidence decay are held constant.');
 }
 if(page===4){
  const prioritySaving=spread(normal[0]);
  const effectivenessSavings=effectivenessEvidence.cells.filter(c=>c.cost===normal[0][0].cost).map(c=>c.baseline-c.mean),effLow=Math.min(...effectivenessSavings),effHigh=Math.max(...effectivenessSavings);
  const costSavings=normal[0].map((r,i)=>r.effort-normal[1][i].effort),low=Math.min(...costSavings),high=Math.max(...costSavings);
  body='<p>Teams can get better at deciding what to investigate, reduce the cost of investigating, or discover more problems with the same effort. Which improvement saves the most work?</p>'+mobileBars([
   {name:'Better prioritization',value:fmt(prioritySaving,0),segments:[[prioritySaving,'#db8c56']]},
   {name:'Cheaper detection',value:fmt(low,0)+'–'+fmt(high,0),segments:[[low,'#347e77'],[high-low,'#93c9b8']]},
   {name:'More effective detection',value:fmt(effLow,0)+'–'+fmt(effHigh,0),segments:[[effLow,'#397eb2'],[effHigh-effLow,'#a6c6df']]}
  ],Math.ceil(Math.max(prioritySaving,high,effHigh)/20)*20,'Delivery work saved (person-days)','Improvement','Project work saved by each improvement')+note('Normal environment. Better prioritization is the difference between the most and least costly priority strategies at the four-day setup cost. All three improvements start from that cost and baseline effectiveness. Cheaper detection shows the range of savings across the three strategies when setup effort falls from 4 person-days to 2 person-hours, holding effectiveness constant. The pale portions show ranges across strategies, not confidence intervals. Favored priority: 2×; other: 0.25×. Equal priority: 2× for both. For effectiveness, double the detection rate from 50 to 100, holding setup cost and priorities constant. The additional experiment runs 16 matching seeds at each of six configurations; all 96 completed. At the lower setup cost, doubling effectiveness changed mean savings by −1 to 6 person-days. Same v0.26 engine as the original evidence. <a href="./detection-effectiveness.js">Supplemental experiment results</a>.');
 }
 if(page===5){
  const groups=[data.focus.map(g=>g[0][1]),data.focus.map(g=>g[1][1])],labels=['Stable (0.005)','Normal (0.025)','Volatile (0.05)'];
  const savings=groups[0].map((r,i)=>r.effort-groups[1][i].effort);
  body='<p>When the environment changes quickly, knowledge becomes stale faster. Does that make inexpensive detection more valuable? Holding the detection priority constant, cheaper detection saves '+fmt(savings[0],0)+' person-days in a stable environment, compared with '+fmt(savings[2],0)+' in a volatile one.</p>'+focusChart(groups,labels)+legend(['Expensive detection (4 person-days fixed cost)','Inexpensive detection (0.25 person-days fixed cost)'],['#db8c56','#347e77'])+'<div class="tablewrap"><table><thead><tr><th>Environment (daily confidence decay)</th><th>Fixed detection setup cost (person-days)</th><th>Delivery effort</th><th>Estimated corrective building</th></tr></thead><tbody>'+labels.map((label,i)=>groups.map(g=>'<tr><td>'+label+'</td><td>'+g[i].cost+'</td><td>'+fmt(g[i].effort,1)+'</td><td>'+fmt(g[i].repair,1)+'</td></tr>').join('')).join('')+'</tbody></table></div>'+note('Equal 2× detection priority for existing and future work. Only confidence decay and fixed detection setup cost vary. Supporting data includes estimated corrective building after delivery; it is not a full lifecycle cost estimate.');
 }
 if(page===6)body='<div class="intro"><p>Looking for problems saves work only up to a point. Investigating beyond that point costs more than it saves.</p><p>Making detection cheaper changes that trade-off. Cheaper detection lowers total effort across the tested priorities, although the choice of what to investigate still matters. The savings from cheaper detection are greatest in the more rapidly changing environment.</p><p>Rather than simply asking teams to devote more effort to detection, reducing the cost of detection may be more productive. That gives teams more opportunity to look for unknown problems in their work without sacrificing as much time that could be spent building.</p></div><p class="hint">Model-generated experiments, not observed team data. Strict release throughout; estimated corrective building is included in the supporting data, not treated as full lifecycle cost. <a href="./economics-of-listening.json">Download experiment results and configurations (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-listening-report.mjs">Reproduction script</a></p>';
 const next=['Can looking for problems become too expensive?','Why is it expensive to find problems late?','Can we make earlier detection worthwhile?','Where should we invest?','What role does environmental change play?','What does this teach us about detection?'];
 const reluctant=a.find(r=>r.existing===.05),baseline=a.find(r=>r.existing===1),cheap=data.sweep.at(-1).find(r=>r.existing===1);
 const takeaway=['','The right amount of detection depends on the price of learning, not on achieving a particular frequency.','Moving from 0.05× to 1× costs '+fmt(baseline.examination-reluctant.examination,0)+' more person-days in detection but saves '+fmt(reluctant.resolution-baseline.resolution,0)+' in resolution alone. Beyond 1×, the additional resolution savings become smaller.','Reducing the setup cost from four person-days to two person-hours saves '+fmt(baseline.effort-cheap.effort,0)+' person-days overall. Only '+fmt(baseline.examination-cheap.examination,0)+' of that is detection effort; the rest comes from less resolution, building and code review.', 'In this experiment, making detection cheaper saves far more work than choosing a better priority or doubling detection effectiveness.',''][page];
 body=storyEvidence(evidenceLayout(body),takeaway,next[page],page===titles.length-1?'These are model-generated experiments, not observations of real teams.':'');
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



