import {reportFrame,storyFocal,storyEvidence,installReportSwipe,decorateVocabulary,updateComparison,comparisonImpact,compactChart,mobileBars,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
const titles=['When building stops but the project does not','Measuring release panic','Release panic grows with project size','Why does it happen?','What if we didn’t wait for the next review?','What we learned'];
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
 if(!mobileWidth)html+=text((l+r)/2,b+46,xlabel,'text-anchor="middle"')+text(18,(t+b)/2,ylabel,'text-anchor="middle" transform="rotate(-90 18 '+(t+b)/2+')"');
 return {html,x,y,l,r,t,b};
}
function curves(xvals,series,xlabel,ylabel,colors,{suffix='',categorical=false,ymax}={}){
 const vals=series.flat().filter(v=>v!=null);ymax??=Math.max(1,Math.ceil(Math.max(...vals)/20)*20);const a=axes(xvals,ymax,xlabel,ylabel,{suffix,categorical});let h=a.html;
 series.forEach((s,j)=>{let prev=null;s.forEach((v,i)=>{if(v==null){prev=null;return;}const x=a.x(xvals[i]),y=a.y(v);if(prev)h+=line(prev[0],prev[1],x,y,'stroke="'+colors[j]+'" stroke-width="3"');h+='<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+colors[j]+'"><title>'+esc(xvals[i]+': '+fmt(v,2)+suffix)+'</title></circle>';prev=[x,y];});});return mobileWidth?compactChart(h,ylabel+' by '+xlabel,mobileWidth,a.b+30,xlabel,ylabel):svg(h,ylabel+' by '+xlabel);
}
let page=0,data,audit;
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n===page)return;location.hash=String(n+1);}
const details=(s,link)=>'<p class="hint">'+s+(link?' · <a href="'+esc(link)+'">Open experiment in playground ↗</a>':'')+'</p>';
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
  if(p.days!=null)h+=line(x(p.days),t,x(p.days),b,'stroke="#172d2e" stroke-width="1.5" stroke-dasharray="4 3"');
 });
 const bottom=top+(profiles.length-1)*(band+gap)+band;
 for(let i=0;i<=4;i++){const day=data.maxDay*i/4;h+=text(x(day),bottom+20,fmt(day,0),'text-anchor="middle"');}
 const axis='Elapsed project time (days)',ylabel='Team capacity (%)';
 if(!mobileWidth)h+=text((l+r)/2,bottom+40,axis,'text-anchor="middle"')+text(13,(top+bottom)/2,ylabel,'text-anchor="middle" transform="rotate(-90 13 '+(top+bottom)/2+')"');
 const chartLabel='Team activity over elapsed time: Waterfall, Agile and Continuous Alignment';
 return (mobileWidth?compactChart(h,chartLabel,width,bottom+27,axis,ylabel):svg(h,chartLabel,width,bottom+48))+legend(labels,colors);
}
// Full-width horizontal bars. Each number is shown directly; the axis describes the unit.
function bars(rows,max,axis,{target=null}={}){
 if(mobileWidth)return mobileBars(rows.map(r=>({name:r.name,value:r.value,segments:r.segments})),max,axis)+(target==null?'':'<p class="hint">Release target: '+target+'%.</p>');
 const left=125,right=730,x=v=>left+v/max*(right-left),bottom=rows.length*52+14;let h='';
 for(let i=0;i<=5;i++){const v=max*i/5;h+=line(x(v),8,x(v),bottom,'stroke="#e0e8e4"')+text(x(v),bottom+18,Number(v.toFixed(1)),'text-anchor="middle"');}
 rows.forEach((r,i)=>{const y=14+i*52;let sum=0;h+=text(left-10,y+19,r.name,'text-anchor="end"');r.segments.forEach(([v,color])=>{h+=rect(x(sum),y,x(v)-left,28,color);sum+=v;});h+=text(Math.min(778,x(sum)+7),y+19,r.value);});
 if(target!=null)h+=line(x(target),4,x(target),bottom,'stroke="#24352e" stroke-width="1.5" stroke-dasharray="4 3"');
 h+=text((left+right)/2,bottom+38,axis,'text-anchor="middle"');
 return svg(h,axis,820,bottom+50)+(target==null?'':'<p class="hint">Dashed line: '+target+'% release target.</p>');
}
function render(preserveScroll=false){mobileWidth=root.clientWidth<=780?Math.max(220,root.clientWidth-34):0;const scrollTop=preserveScroll?(root.querySelector('.report-slide')?.scrollTop??0):0;const profile=data.scale[2],example=profile.map(s=>s.runs.find(x=>x.seed===data.seed&&x.complete)),w=profile[0],rows=['Waterfall','Agile','CA'].map(name=>audit.results.find(r=>r.name===name)),[waterfall,agile,ca]=rows,economicAgile=audit.results.find(r=>r.name==='Economic Agile');let body='',hero='';
 if(page===0){
  body='<p>Compare how three teams spend their time on the same project. As delivery approaches, Waterfall shifts from building to finding and resolving problems. Agile and Continuous Alignment distribute that work differently.</p>'+activity(profile)+details('400-unit projects · 16 simulations per policy using the same random seeds · 10 people · strict release. Waterfall must perform detection every 25% of understood implementation progress; Agile must perform detection every 10 elapsed days. Neither can skip a scheduled detection based on its cost. CA looks for unknown problems when expected savings justify the cost (economic detection). Activity averaged over active runs; late buckets may contain fewer runs. Dashed lines and durations: mean delivery time.',w.link);
 }
 if(page===1){
  const max=Math.ceil(Math.max(...example.filter(Boolean).map(r=>r.days))/30)*30;
  body='<p>We call the work between first completing all known implementation and being ready to deliver release panic. Projects can first finish their known implementation with very different amounts of work left before release.</p>'+bars(example.flatMap((r,i)=>r?[{name:profile[i].name,value:fmt(r.days)+' days',segments:[[r.first,'#2563eb'],[r.days-r.first,'#dc2626']]}]:[]),max,'Elapsed project time (days)')+legend(['Before first completion','Release panic'],['#2563eb','#dc2626'])+details('One illustrative run per policy using the same random seed ('+data.seed+'), not an average. Strict release requires both confidence measures to reach 90% and all known questions to be resolved. Release panic effort can also be measured in person-days.');
 }
 if(page===2){
  const series=sc.map((_,j)=>data.scale.map(a=>a[j].panicDays));
  body='<p>As projects grow, unresolved questions can become an increasingly expensive problem at release. In these experiments, Waterfall’s mean release panic grows from '+fmt(series[0][0],0)+' days to '+fmt(series[0].at(-1),0)+' days over the tested sizes. Agile has much less release panic at the largest size, while CA has the least release panic at every tested size.</p>'+curves(data.sizes,series,'Initial project size (building units)','Mean release panic (days)',sc,{categorical:true,ymax:Math.max(5,Math.ceil(Math.max(...series.flat())/5)*5)})+legend(['Waterfall','Agile','Continuous Alignment (CA)'],sc)+'<div class="tablewrap"><table><thead><tr><th>Project size</th>'+profile.map(s=>'<th>'+s.name+'</th>').join('')+'</tr></thead><tbody>'+data.scale.map(a=>'<tr><td>'+a[0].size+'</td>'+a.map(s=>'<td>'+fmt(s.panicDays,2)+' days ('+s.completed+'/'+s.attempted+')</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+details('Waterfall: mandatory detection every 25% of understood implementation progress; Agile: mandatory every 10 elapsed days; CA: look for unknown problems when expected savings justify the cost. 16 simulations per policy using the same random seeds · 10 people · strict release. All runs delivered. These values reflect model assumptions, not a forecast for real teams.');
 }
 if(page===3){
  body='<p>All three teams have finished building what they know about. Yet their confidence in what they have built differs substantially. Agile and Waterfall are still well below the release target on average; the continuously aligned team has higher existing confidence than either, although it may still need to look for unknown problems before release.</p>'+bars(rows.map((r,i)=>({name:r.name,value:fmt(r.ci*100,0)+'%',segments:[[r.ci*100,sc[i]]]})),100,'Mean existing confidence at first implementation completion (%)',{target:90})+'<div class="tablewrap"><table><thead><tr><th>Process</th><th>Existing confidence</th><th>Future confidence</th><th>Both targets met</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.name+'</td><td>'+fmt(r.ci*100,1)+'%</td><td>'+fmt(r.cf*100,1)+'%</td><td>'+r.both+'/'+r.completed+'</td></tr>').join('')+'</tbody></table></div>'+details('400-unit project · 96 simulations per policy using the same random seeds · all delivered. Existing confidence estimates the probability that built work contains no further undiscovered consequential problems; known questions and remaining implementation are tracked separately. Confidence alone does not determine panic.');
 }
 if(page===4){
  body='<p>Instead of waiting for the next sprint review, a team could look for unknown problems in its work whenever the expected savings justify the effort. We call this on-demand detection. In these experiments, on-demand Agile '+(economicAgile.mean>agile.mean?'spends longer in release panic despite lower total effort':'has less release panic')+'. Improving detection and resolution capabilities with the same on-demand rule reduces release panic substantially.</p>'+bars([{name:'10-day Agile',value:fmt(agile.mean,2)+' days',segments:[[agile.mean,sc[1]]]},{name:'On-demand Agile',value:fmt(economicAgile.mean,2)+' days',segments:[[economicAgile.mean,sc[1]]]},{name:'CA',value:fmt(ca.mean,2)+' days',segments:[[ca.mean,sc[2]]]}],Math.ceil(Math.max(agile.mean,economicAgile.mean,ca.mean)),'Mean release panic (elapsed days)')+'<div class="tablewrap"><table><thead><tr><th>Process</th><th>Both confidence targets met at first completion</th><th>Delivered</th><th>Mean total effort (person-days)</th></tr></thead><tbody>'+[agile,economicAgile,ca].map(r=>'<tr><td>'+r.name+'</td><td>'+r.both+'/'+r.completed+'</td><td>'+r.completed+'/'+r.attempted+'</td><td>'+fmt(r.effort,1)+'</td></tr>').join('')+'</tbody></table></div>'+details('400-unit projects · 96 simulations per policy using the same random seeds · 10 people · strict release. The 10-day team must perform detection at each checkpoint; on-demand Agile can decide whether detection is worthwhile. All other team inputs are the same; CA retains the on-demand rule and improves detection and resolution capabilities. These results depend on the modeled costs and capabilities.');
 }
 if(page===5){
  const permissive=data.permissive[0];
  body='<div class="intro"><p>Release panic is not necessarily an inevitable part of delivering software. If a team can learn what it needs to know while it is building, it can approach the end of implementation with much less work left before delivery. In these experiments, improved detection and resolution capabilities make that possible even when both teams decide when to look for unknown problems using the same cost-benefit rule.</p><p>There is another way to shorten release panic: accept the remaining known questions. Allowing permissive release reduces Waterfall’s mean panic from '+fmt(w.panicDays,1)+' to '+fmt(permissive.panicDays,1)+' days in the 400-unit experiment, but leaves an average of '+fmt(permissive.open,1)+' known questions unresolved. That is a different outcome, not equivalent to addressing them earlier.</p><p>Real teams cannot always perform detection everything early, and late discoveries or delayed feedback can still cause panic. The model shows a mechanism, not a guarantee. The opportunity is to learn earlier, not simply to declare work finished sooner.</p></div><p class="hint"><a href="./when-waterfall-wins.html#6">Compare strict and permissive release</a> · <a href="./release-panic.json">Scale and sensitivity data (JSON)</a> · <a href="./release-panic-audit.json">96-seed audit and additional experiments (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/release-panic-audit.mjs">Reproduction script</a></p>';
 }
 const next=[ 'How do we measure the work left at release?', 'Does the problem grow with project size?', 'What explains the work left after building?', 'Can teams learn earlier without waiting for a scheduled review?', 'What does this mean for release planning?' ];
 if(page===1&&example[0])hero=storyFocal(fmt(example[0].days-example[0].first,1),'Waterfall release panic (elapsed days)','One illustrative simulation, not an average.');
 if(page===2)hero=storyFocal(fmt(data.scale.at(-1)[0].panicDays,1),'Mean Waterfall release panic (elapsed days)','At the largest tested project size.');
 if(page===3)hero=storyFocal(fmt(ca.ci*100,1)+'%','Mean CA existing confidence','At first implementation completion in the 400-unit experiment.');
 if(page===4)hero=storyFocal(fmt(ca.mean,2),'Mean CA release panic (elapsed days)','400-unit project; on-demand detection with improved capabilities.');
 const takeaway=['','Finishing known implementation is not the same as being ready to deliver.','Late discovery becomes more costly as work accumulates.','Confidence in what we have built tells us something that implementation progress cannot.','Changing the trigger alone is not enough; the economics of detection and resolution also matter.'][page];
 body=storyEvidence(evidenceLayout(body),takeaway,next[page]);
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


