import {storyMethod,axisChart,reportFrame,storyFocal,storyEvidence,installReportSwipe,decorateVocabulary,updateComparison,comparisonImpact,compactChart,mobileBars,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
import {reportTitles} from './report-titles.js';
const titles=reportTitles['release-panic'];
const sc=['#2563eb','#ea580c','#059669'],ac=['#2563eb','#f59e0b','#9333ea','#c4b5fd','#ea580c','#047857','#5eead4','#9ca3af','#475569'];
const fmt=(v,d=1)=>v==null?'—':v.toFixed(d);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const legend=(labels,colors)=>'<div class="legend">'+labels.map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+esc(l)+'</span>').join('')+'</div>';
const svg=(inner,label,w=820,h=350)=>'<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(label)+'">'+inner+'</svg>';
const text=(x,y,s,more='')=>'<text x="'+x+'" y="'+y+'" font-size="13" fill="#425e58" '+more+'>'+esc(s)+'</text>';
const line=(x1,y1,x2,y2,more='')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" '+more+'/>';
const rect=(x,y,w,h,fill,more='')=>'<rect x="'+x+'" y="'+y+'" width="'+Math.max(0,w)+'" height="'+Math.max(0,h)+'" fill="'+fill+'" '+more+'/>';
// Use actual available CSS pixels rather than scaling an 820px desktop canvas down.
let mobileWidth=0;
function axes(xvals,ymax,xlabel,ylabel,{suffix='',categorical=false}={}){
 const l=mobileWidth?52:90,r=mobileWidth?mobileWidth-23:790,t=20,b=mobileWidth?220:280,x=v=>l+(categorical?xvals.indexOf(v)/(xvals.length-1):(v-xvals[0])/(xvals.at(-1)-xvals[0]))*(r-l),y=v=>b-v/ymax*(b-t);
 let html='';for(let i=0;i<=4;i++){const v=ymax*i/4;html+=line(l,y(v),r,y(v),'stroke="#e0e8e4"')+text(l-10,y(v)+4,Number(v.toFixed(2))+suffix,'text-anchor="end"');}
 for(const v of xvals)html+=text(x(v),b+20,Number.isInteger(v)?v:Number(v.toFixed(3)),'text-anchor="middle"');

 return {html,x,y,l,r,t,b};
}
function curves(xvals,series,xlabel,ylabel,colors,{suffix='',categorical=false,ymax}={}){
 const vals=series.flat().filter(v=>v!=null);ymax??=Math.max(1,Math.ceil(Math.max(...vals)/20)*20);const a=axes(xvals,ymax,xlabel,ylabel,{suffix,categorical});let h=a.html;
 series.forEach((s,j)=>{let prev=null;s.forEach((v,i)=>{if(v==null){prev=null;return;}const x=a.x(xvals[i]),y=a.y(v);if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');h+='<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+colors[j]+'"><title>'+esc(xvals[i]+': '+fmt(v,2)+suffix)+'</title></circle>';prev=[x,y];});});return compactChart(h,ylabel+' by '+xlabel,mobileWidth||820,a.b+30,xlabel,ylabel);
}
let page=0,data,audit;
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n===page)return;location.hash=String(n+1);}
const details=(s,link)=>storyMethod('<p>'+ s+(link?' · <a href="'+esc(link)+'">Open experiment in playground ↗</a>':'') +'</p>');
function activity(profiles){
 // Small multiples share elapsed time and the same 0–100% capacity scale.
 // Do not stretch each project to its own duration: the shorter CA profile is evidence.
 const width=mobileWidth||820,l=mobileWidth?44:76,r=width-22,top=26,band=mobileWidth?97:83,gap=34;
 const x=v=>l+v/data.maxDay*(r-l),bw=(r-l)/data.bins,colors=['#2563eb','#d97706','#9ca3af'];
 const labels=['Building','Detection and resolution','Review, waiting and other'];
 let h='';
 profiles.forEach((p,k)=>{
  const t=top+k*(band+gap),b=t+band,y=v=>b-v/100*band;
  const name=p.name==='CA'?'Continuous Alignment (CA)':p.name;
  h+=text(l,t-9,name,'font-weight="700" style="fill:#172d2e"');
  h+=text(r,t-9,fmt(p.days,0)+' days','text-anchor="end"');
  for(const v of [0,50,100])h+=line(l,y(v),r,y(v),'stroke="#e0e8e4"')+text(l-8,y(v)+4,v+'%','text-anchor="end"');
  p.activity.forEach((row,i)=>{
   if(!p.active[i])return;
   let sum=0;
   const groups=[row[0],row[1]+row[2]+row[3]+row[5]+row[6],row[4]+row[7]+row[8]];
   groups.forEach((v,j)=>{h+=rect(l+i*bw,y(sum+v),bw+.04,v/100*band,colors[j]).replace('/>','><title>'+esc(name+' · '+labels[j]+': '+fmt(v)+'%; '+p.active[i]+' active runs')+'</title></rect>');sum+=v;});
  });
  if(p.days!=null){
   const first=p.days-p.panicDays;
   h+=line(x(first),t,x(first),b,'stroke="#172d2e" stroke-width="1.5" stroke-dasharray="1 3"')+line(x(p.days),t,x(p.days),b,'stroke="#172d2e" stroke-width="1.5" stroke-dasharray="5 3"');
  }
 });
 const bottom=top+(profiles.length-1)*(band+gap)+band;
 for(let i=0;i<=4;i++){const day=data.maxDay*i/4;h+=text(x(day),bottom+20,fmt(day,0),'text-anchor="middle"');}
 const axis='Elapsed project time (days)',ylabel='Team capacity (%)';

 const chartLabel='Team activity over elapsed time: Waterfall, Agile and Continuous Alignment';
 return compactChart(h,chartLabel,width,bottom+27,axis,ylabel)+legend(labels,colors);
}
// Full-width horizontal bars. Each number is shown directly; the axis describes the unit.
function bars(rows,max,axis,{target=null,title=axis+' by development process',ylabel='Development process'}={}){
 if(mobileWidth)return mobileBars(rows.map(r=>({name:r.name,value:r.value,segments:r.segments})),max,axis,ylabel,title)+(target==null?'':'<p class="chart-qualification">Release target: '+target+'%.</p>');
 const left=125,right=730,x=v=>left+v/max*(right-left),bottom=rows.length*52+14;let h='';
 for(let i=0;i<=5;i++){const v=max*i/5;h+=line(x(v),8,x(v),bottom,'stroke="#e0e8e4"')+text(x(v),bottom+18,Number(v.toFixed(1)),'text-anchor="middle"');}
 rows.forEach((r,i)=>{const y=14+i*52;let sum=0;h+=text(left-10,y+19,r.name,'text-anchor="end"');r.segments.forEach(([v,color])=>{h+=rect(x(sum),y,x(v)-left,28,color);sum+=v;});h+=text(Math.min(778,x(sum)+7),y+19,r.value);});
 if(target!=null)h+=line(x(target),4,x(target),bottom,'stroke="#24352e" stroke-width="1.5" stroke-dasharray="4 3"');
 return compactChart(h,title,820,bottom+26,axis,ylabel)+(target==null?'':'<p class="chart-qualification">Dashed line: '+target+'% release target.</p>');
}
function render(preserveScroll=false){mobileWidth=root.clientWidth<=780?Math.max(220,root.clientWidth-34):0;const scrollTop=preserveScroll?(root.querySelector('.report-slide')?.scrollTop??0):0;const profile=data.scale[2],w=profile[0],rows=['Waterfall','Agile','CA'].map(name=>audit.results.find(r=>r.name===name)),ca=rows[2],expensive=audit.results.find(r=>r.name==='Expensive all');let body='',hero='';
 if(page===0){
  body='<div class="intro story-introduction"><p>The release date has been on the calendar for months. Most of the tickets are closed, and status reports have consistently shown the project on track. Yet as release approaches, the team suddenly finds itself working nights and weekends, answering questions and fixing problems.</p><p>Why does so much work remain when the project appeared nearly complete? Is release panic inevitable, or is it a consequence of how software development is organized?</p></div><section class="story-experiment"><h2>The experiment</h2><p>Three development processes build the same project. The experiment compares the elapsed working time from first completing all known implementation until release. Every team faces the same strict release conditions: 90% confidence in built and future work, with no open questions. This is a common measuring instrument, not a recommended release policy.</p></section>'+details('10 people · 100, 200, 400 and 800 implementation units · 16 matched simulations per size and process. Waterfall prioritizes detection every 25% of understood implementation progress; Agile every 10 elapsed working days; CA uses on-demand detection with improved detection and resolution capabilities. The 400-unit mechanism comparisons use '+audit.job.runs+' matched seeds.',w.link);
 }
 if(page===1){
  body='<p>Release panic is the period between first completing all known implementation and being ready to deliver. The profiles show how each team allocates its effort over the same 400-unit project. The gap between implementation completion and release is much wider for Waterfall and Agile than for CA.</p>'+activity(profile)+'<p class="chart-qualification">Dotted line: mean first completion of known implementation. Dashed line: mean release. The distance between them represents mean release panic.</p>'+details('400-unit projects · '+w.attempted+' matched simulations per policy · 10 people · strict release. Activity averaged over observed active run-time; late buckets may contain fewer runs. All profiles share one elapsed-time scale. Scheduled detection is prioritized at the configured milestone; CA uses estimated economic value.',w.link);
 }
 if(page===2){
  const series=sc.map((_,j)=>data.scale.map(a=>a[j].panicDays));
  body='<p>As projects grow, problems discovered late can become an increasingly expensive problem at release. How does the length of the release-panic period change as a project grows?</p>'+curves(data.sizes,series,'Initial project size (building units)','Mean release panic (working days)',sc,{categorical:true,ymax:Math.max(5,Math.ceil(Math.max(...series.flat())/5)*5)})+legend(['Waterfall','Agile','Continuous Alignment (CA)'],sc)+'<p>At '+data.sizes.at(-1)+' units, Waterfall averages '+fmt(series[0].at(-1),1)+' working days of release panic, Agile '+fmt(series[1].at(-1),1)+' and CA '+fmt(series[2].at(-1),1)+'. CA has the shortest mean release-panic period at every tested size.</p>'+details(w.attempted+' simulations per size and policy using matching seeds · 10 people · strict release. Each step on the horizontal axis doubles project size. '+data.scale.flat().reduce((sum,r)=>sum+r.completed,0)+'/'+data.scale.flat().reduce((sum,r)=>sum+r.attempted,0)+' simulations delivered.');
 }
 if(page===3){
  body='<p>Finishing all known work does not mean it is the right work. Low confidence means there is a greater risk of problems the team has not yet found. Finding those problems late can require changes to work already completed.</p>'+bars(rows.map((r,i)=>({name:r.name,value:fmt(r.ci*100,0)+'%',segments:[[r.ci*100,sc[i]]]})),100,'Mean confidence in built work (%)',{target:90,title:'Confidence when known implementation is complete'})+'<p>To meet the same release target, teams with lower confidence still need to investigate, resolve any alignment needs they discover and correct affected software. Much of that work is left until release. CA reaches both the existing and future confidence targets at first implementation completion in '+ca.both+' of '+ca.completed+' simulations. That is not the same as being ready to release: known unanswered questions, pending reviews and subsequent discoveries can still require work.</p>'+details('400-unit project · '+audit.job.runs+' simulations per policy using matched seeds. Confidence is a model estimate of alignment, not an observed probability of real-world success. Known questions and remaining implementation are tracked separately; confidence alone does not determine release readiness.');
 }
 if(page===4){
  const cases=[expensive,ca],names=['4 working days','2 working hours'];
  const onDemand=audit.results.find(r=>r.name==='Economic Agile'),scheduled=rows[1],p=audit.paired?.economicVsScheduled;
  body='<p>With unchanged team capabilities, switching Agile from scheduled to on-demand detection changes mean release panic from '+fmt(scheduled.mean,1)+' to '+fmt(onDemand.mean,1)+' working days.'+(p&&p.lo<=0&&p.hi>=0?' The paired comparison does not establish a clear difference.':'')+' What happens if detection itself becomes faster?</p><p>What happens to release panic if a review takes two hours instead of four days? Everything else stays the same.</p>'+bars(cases.map((r,i)=>({name:names[i],value:fmt(r.mean,1)+' days',segments:[[r.mean,['#b97a3f','#059669'][i]]]})),Math.max(1,Math.ceil(Math.max(...cases.map(r=>r.mean)))),'Mean release panic (working days)',{title:'Release panic when detection becomes faster',ylabel:'Detection session duration'})+'<p>Reducing session duration from four working days to two working hours reduces mean release panic from '+fmt(expensive.mean,1)+' to '+fmt(ca.mean,1)+' days. Both teams use the same on-demand economic rule; shorter sessions allow more detection to occur before implementation completes.</p>'+details('400-unit project · '+audit.job.runs+' matched simulations per setting · 10 people · strict release. Only detection session duration changes; effectiveness and resolution capabilities stay constant. '+(audit.paired?'Paired mean difference (long minus short): '+fmt(audit.paired.expensiveVsCheap.mean,1)+' working days; 95% bootstrap interval '+fmt(audit.paired.expensiveVsCheap.lo,1)+' to '+fmt(audit.paired.expensiveVsCheap.hi,1)+' working days.':''));
 }
 if(page===5){
  const permissive=data.permissive??[],control=profile.map((r,i)=>[r,permissive[i]]).filter(([,p])=>p);
  body='<div class="intro"><p>Release panic is not necessarily inevitable. The experiments show that completing known implementation can leave substantial work before delivery, particularly when problems are discovered late. Changing the detection schedule alone did not establish a reduction in release panic in these experiments. Reducing the cost of detection can move more of that learning into implementation, leaving less work to do at release.</p><p>Finishing implementation and being ready to deliver are two different things. Improving the ability to learn as we build can bring those two moments considerably closer together. The modeled mechanism does not guarantee that late discoveries can always be avoided.</p></div>'+(control.length?'<details class="story-method"><summary>What if release is permissive?</summary><p>Permissive release allows some unanswered questions to remain. Once known implementation is complete, questions not required for release are no longer available for new assignments. All three processes deliver sooner in this comparison. Waterfall and Agile still spend slightly longer in the release-panic period because their first implementation completion occurs earlier. Release panic is not the same as total project duration.</p><div class="tablewrap"><table><thead><tr><th>Process</th><th>Strict panic (days)</th><th>Permissive panic (days)</th><th>Strict total (days)</th><th>Permissive total (days)</th><th>Permissive open questions</th></tr></thead><tbody>'+control.map(([r,p])=>'<tr><td>'+esc(r.name)+'</td><td>'+fmt(r.panicDays,1)+'</td><td>'+fmt(p.panicDays,1)+'</td><td>'+fmt(r.days,1)+'</td><td>'+fmt(p.days,1)+'</td><td>'+fmt(p.open,1)+'</td></tr>').join('')+'</tbody></table></div><p>400-unit projects, '+w.attempted+' matched simulations per setting. Values are means of delivered simulations.'+(data.permissiveProvenance?' Strict evidence: v'+esc(data.provenance.modelVersion)+'; permissive evidence: v'+esc(data.permissiveProvenance.modelVersion)+'.':'')+'</p></details>':'')+details('<a href="./release-panic.json">Scale and permissive release data (JSON)</a> · <a href="./release-panic-audit.json">Supporting comparisons (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/release-panic-report.mjs">Scale reproduction script</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/release-panic-audit.mjs">Mechanism reproduction script</a>');
 }
 const next=['Where does the work go before release?','Does the problem grow with project size?','Why does so much work remain after implementation?','What happens when it becomes cheaper to look for problems?','What can we conclude?'];
 const takeaway='';
 body=storyEvidence(evidenceLayout(body),takeaway,next[page],page===titles.length-1?'These are model-generated experiments, not observations of real teams.':'','On-demand detection competes for investment based on estimated economic value. Scheduled milestones give detection additional priority; detection can also occur between milestones.');
 if(preserveScroll&&updateComparison(root,body,hero)){decorateVocabulary(root);return;}
 root.innerHTML=reportFrame({name:"Release panic",titles,page,body,hero});
 decorateVocabulary(root);
 root.querySelector('.report-slide').scrollTop=scrollTop;
}
installReportSwipe(root,direction=>go(page+direction));
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='prev')go(page-1);else if(b.id==='next')go(page+1);else if(b.id==='fullscreen'){if(document.fullscreenElement)document.exitFullscreen?.();else root.requestFullscreen?.();}else if(b.dataset.slide!=null)go(Number(b.dataset.slide));});
let previousWidth=root.clientWidth;
new ResizeObserver(()=>{const width=root.clientWidth;if(width!==previousWidth){previousWidth=width;if(data&&audit)render(true);}}).observe(root);
window.addEventListener('hashchange',()=>{page=fromHash();render();window.scrollTo(0,0);if(document.fullscreenElement)root.scrollTop=0;});
window.addEventListener('keydown',e=>{if(root.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='ArrowRight'){e.preventDefault();go(page+1);}if(e.key==='ArrowLeft'){e.preventDefault();go(page-1);}});
try{const res=await fetch('./release-panic.json');if(!res.ok)throw Error('Could not load report data');data=await res.json();const ar=await fetch('./release-panic-audit.json');if(!ar.ok)throw Error('Could not load mechanism audit');audit=await ar.json();page=fromHash();render();}catch(e){root.textContent='Unable to load report: '+e.message;}



