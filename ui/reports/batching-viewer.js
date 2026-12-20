import {decorateVocabulary,compactChart,evidenceLayout} from './comparison-layout.js';
const root=document.querySelector('#report');
const titles=['The economics of batching','What a shrinking batch looks like','Does project size determine batch size?','Does continuous timing cost less?','What if examination is more effective?','What we learned'];
const colors=['#347e77','#6986a0','#db8c56'], fmt=(x,d=1)=>x==null?'—':Number(x).toFixed(d);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const costLabel=c=>({4:'4 d',1:'1 d',.25:'2 h',.0625:'30 m',.015625:'7.5 m',0:'0'})[c];
const legend=labels=>'<div class="legend">'+labels.map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+esc(l)+'</span>').join('')+'</div>';
const table=(headers,rows)=>'<div class="tablewrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const note=s=>'<p class="hint">'+s+'</p>';
let data,page=0,env=0;
function fromHash(){const n=Number(location.hash.slice(1));return Number.isInteger(n)&&n>=1&&n<=titles.length?n-1:0;}
function go(n){n=Math.max(0,Math.min(titles.length-1,n));if(n!==page)location.hash=String(n+1);}
const text=(x,y,s,extra='')=>'<text x="'+x+'" y="'+y+'" fill="#425e58" font-size="13" '+extra+'>'+esc(s)+'</text>';
const line=(x1,y1,x2,y2,extra='')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" '+extra+'/>';
function chart(labels,series,title,xlabel,{max,min=0}={}){
 const w=root.clientWidth<=780?Math.max(250,root.clientWidth-34):820,h=w<500?248:320;
 const l=w<500?40:60,r=w-22,t=16,b=h-36;
 const values=series.flat().filter(v=>v!=null);
 max??=Math.ceil(Math.max(...values)/40)*40; if(max<=min)max=min+1;
 const x=i=>l+8+i*(r-l-16)/(labels.length-1),y=v=>b-(v-min)/(max-min)*(b-t);
 let s='';
 for(let i=0;i<=4;i++){const v=min+(max-min)*i/4;s+=line(l,y(v),r,y(v),'stroke="#e0e8e4"')+text(l-6,y(v)+4,fmt(v,0),'text-anchor="end"');}
 labels.forEach((label,i)=>{s+=text(x(i),b+20,label,'text-anchor="middle"');});
 series.forEach((a,j)=>{let previous=null;a.forEach((v,i)=>{if(v==null){previous=null;return;}const cx=x(i),cy=y(v);if(previous)s+=line(...previous,cx,cy,'stroke="'+colors[j]+'" stroke-width="2.5"');s+='<circle cx="'+cx+'" cy="'+cy+'" r="4" fill="'+colors[j]+'"><title>'+esc(labels[i]+': '+fmt(v))+'</title></circle>';previous=[cx,cy];});});
 return compactChart(s,title,w,h,xlabel,title);
}
const tags=()=>'<div class="report-tabs" role="tablist" aria-label="Environment">'+['Normal environment','More volatile environment'].map((l,i)=>'<button role="tab" data-env="'+i+'" aria-selected="'+(i===env)+'">'+l+'</button>').join('')+'</div>';
const row=(r)=>[costLabel(r.cost),fmt(r.meanGap),fmt(r.medianGap),fmt(r.p90Gap),fmt(r.batches),r.completed+'/'+r.attempted];
const labelCost='Fixed examination overhead (person-days or work hours)';
function trace(){
 // One preselected seed, never selected based on an attractive trajectory.
 const selected=[4,.25,.015625,0].map(c=>data.sweep[0].find(r=>r.cost===c));
 const examples=selected.map(r=>r.runs[0]);const max=Math.max(...examples.map(r=>r.build??0),200),w=root.clientWidth<=780?Math.max(250,root.clientWidth-34):820,h=235,l=56,r=w-18;
 let s='';
 for(let k=0;k<=4;k++){const v=max*k/4,x=l+v/max*(r-l);s+=line(x,10,x,182,'stroke="#e0e8e4"')+text(x,202,fmt(v,0),'text-anchor="middle"');}
 examples.forEach((e,i)=>{const y=22+i*40;s+=text(l-8,y+15,costLabel(selected[i].cost),'text-anchor="end"');
  if(!e.complete){s+=text(l,y+14,'Did not deliver');return;}
  let start=0;e.gaps.forEach((v,j)=>{const x=l+start/max*(r-l),width=v/max*(r-l);s+='<rect x="'+x+'" y="'+y+'" width="'+Math.max(.1,width-.35)+'" height="20" fill="'+(j%2?'#84aaa1':'#347e77')+'"><title>Batch '+(j+1)+': '+fmt(v,2)+' units</title></rect>';start+=v;});
 });
 return compactChart(s,'Building batches for one matched seed',w,h,'Cumulative gross building units (including rebuilding)','Fixed examination overhead');
}
function intervalPlot(){
 const cs=data.comparisons,w=root.clientWidth<=780?Math.max(250,root.clientWidth-34):820,l=w<500?47:85,r=w-26,h=290,t=25,b=h-32;
 const vals=cs.flatMap(c=>c.pairs.filter(Boolean).flatMap(p=>[p.lo,p.hi])).filter(Number.isFinite);
 const min=Math.min(-1,...vals),max=Math.max(1,...vals),bound=Math.ceil(Math.max(-min,max)/5)*5;
 const x=v=>l+(v+bound)/(2*bound)*(r-l);
 let s='';
 for(let i=0;i<=4;i++){const v=-bound+2*bound*i/4;s+=line(x(v),t-10,x(v),b,'stroke="'+(v===0?'#526a65':'#e0e8e4')+'" '+(v===0?'stroke-dasharray="4 3"':''))+text(x(v),b+18,fmt(v,0),'text-anchor="middle"');}
 cs.forEach((c,i)=>{const y=t+i*(b-t)/cs.length;s+=text(l-8,y+10,costLabel(c.cost),'text-anchor="end"');c.pairs.forEach((p,j)=>{if(!p||p.lo==null||c.scheduled[j]?.completed!==c.scheduled[j]?.attempted||c.economic.completed!==c.economic.attempted)return;const yy=y+j*13,col=colors[j+1];s+=line(x(p.lo),yy,x(p.hi),yy,'stroke="'+col+'" stroke-width="2"')+'<circle cx="'+x(p.mean)+'" cy="'+yy+'" r="4" fill="'+col+'"><title>'+fmt(p.mean,2)+' PD ('+fmt(p.lo,2)+', '+fmt(p.hi,2)+')</title></circle>';});});
 return compactChart(s,'Scheduled minus economic expenditure, paired 95% intervals',w,h,'Difference (person-days); positive favors economic timing','Fixed examination overhead');
}
function render(){
 const normal=data.sweep[0],first=normal[0],last=normal.at(-1),groups=data.sweep[env],large=data.scale[env];let body='';
 if(page===0)body='<p>What happens to batching when it becomes less expensive to discover mistakes? We keep the same team, work and examination effectiveness, and let the economic examination rule choose when to stop building and examine.</p><p><strong>Average batch size falls from '+fmt(first.meanGap)+' to '+fmt(last.meanGap)+' building units</strong> as fixed examination cost approaches zero. In the more volatile environment, the batches are smaller still.</p>'+chart(data.costs.map(costLabel),data.sweep.map(g=>g.map(r=>r.meanGap)),'Mean batch size (building units)',labelCost,{})+legend(['Normal environment','More volatile environment'])+table(['Overhead','Normal batch','Volatile batch'],data.costs.map((c,i)=>[costLabel(c),fmt(normal[i].meanGap),fmt(data.sweep[1][i].meanGap)]))+note('200 true building units · 10 people · 96 matched seeds per configuration, all delivered. Only fixed overhead and confidence decay vary; 8-hour person-day for conversions. Zero overhead still has variable examination effort.');
 if(page===1)body='<p>One batch is the positive amount of building between deliberate examinations. Consecutive examinations without intervening building count as one interruption. We count gross building, including rebuilding; incidental examination and code review are excluded.</p>'+trace()+note('One matched seed ('+normal[0].seed+'), selected in advance. Each colored rectangular segment is a building batch, not a period of elapsed time. The last building segment is included even if no further examination follows.')+table(['Overhead','Mean batch','Median gap','90th percentile gap','Batches/project','Delivered'],normal.map(row))+'<p>At zero fixed cost, the model can examine after nearly every unit of work. The simulation checks decisions at finite building increments; this is not proof that real teams can examine continuously at zero cost.</p>';
 if(page===2)body='<p>Does a larger project require proportionately larger batches? At low fixed examination cost, both the 200- and 400-unit projects converge to almost the same batch size. Increasing confidence decay makes smaller batches attractive at a given cost.</p>'+tags()+chart(data.sizeCosts.map(costLabel),[data.sizeCosts.map(c=>groups.find(r=>r.cost===c).meanGap),large.map(r=>r.meanGap)],'Mean batch size (building units)',labelCost,{})+legend(['200 true units','400 true units'])+table(['Overhead','200-unit project','400-unit project'],data.sizeCosts.map((c,i)=>[costLabel(c),fmt(groups.find(r=>r.cost===c).meanGap),fmt(large[i].meanGap)]))+note('96 matched seeds for each 200-unit configuration, 48 separate matched seeds for each 400-unit configuration; all delivered. Decay is '+data.decays[env]+' per day. This is evidence at two sizes, not a universal scaling law.');
 if(page===3)body='<p>Examining more often is not necessarily cheaper. We compared economic timing against the best tested time and progress schedules at each fixed examination cost. The comparison measures delivery plus estimated corrective building at release.</p>'+intervalPlot()+legend(['','Time-based schedule','Progress-based schedule']).replace('<span><i style="background:'+colors[0]+'"></i></span>','')+'<p>Several intervals cross zero: we cannot claim that removing the schedule always reduces expenditure. The schedules and economic rule also use different internal examination decisions in v0.24.</p>'+table(['Overhead','Economic PD','Best time (PD)','Best progress (PD)'],data.comparisons.map(c=>[costLabel(c.cost),fmt(c.economic.adjusted),...c.scheduled.map(s=>s?fmt(s.adjusted)+' ('+s.interval+(s.trigger==='time'?' days':'%')+')':'—')]))+note('For each cost: 9 time intervals and 7 progress milestones screened with 12 training seeds; each winner and neutral economic policy compared on 48 independent matched seeds. Paired 95% bootstrap intervals reflect simulation sampling variability only. Estimated corrective building is not full lifecycle cost.');
 if(page===4){
  const groups=data.effectiveness;
  body='<p>Cheaper examination reduces the cost of starting. More effective examination changes how much uncertainty a team can discover with the same variable effort. These are distinct capabilities. At both tested costs, higher effectiveness produces smaller mean batches and lowers measured expenditure.</p>'+chart(data.rates.map(String),groups.map(g=>g.map(r=>r.meanGap)),'Mean batch size (building units)','Examination effectiveness (model rate)',{max:Math.ceil(Math.max(...groups.flat().map(r=>r.meanGap))/4)*4})+legend(groups.map(g=>costLabel(g[0].cost)+' fixed overhead'))+table(['Fixed overhead','Effectiveness','Mean batch','Adjusted effort (PD)','Delivered'],groups.flatMap(g=>g.map(r=>[costLabel(r.cost),r.rate,fmt(r.meanGap),fmt(r.adjusted),r.completed+'/'+r.attempted])))+note('Normal environment · 200 true building units · 48 matched seeds per configuration. Changing the rate does not change fixed overhead or resolution capabilities.');
 }
 if(page===5)body='<div class="intro"><p>Batching is an economic response to the cost of interruption. When examination is expensive, accumulating enough work to justify it can be sensible. As that cost falls, the economic rule chooses smaller batches without being told to examine more frequently.</p><p>In these experiments the batches shrink to approximately one building unit when fixed overhead is removed, and the low-cost batch size is similar for projects of 200 and 400 units. The more volatile environment makes smaller batches attractive earlier.</p><p>That is not a proof that all scheduled examination is obsolete. Optimized schedules remain competitive in expenditure, and real teams have coordination constraints the model does not capture. The result is a reason to reconsider the size and timing of examination batches as acquiring knowledge becomes cheaper.</p></div>'+note('Model-generated experiments, not observed team data. Strict release, fixed scope, neutral priority, constant resolution and build capabilities. <a href="./economics-of-batching.json">Download configurations and per-seed data (JSON)</a> · <a href="https://github.com/daward/dev-model/blob/main/scripts/economics-of-batching-report.mjs">Reproduction script</a>.');
 body=evidenceLayout(body);
 root.innerHTML='<article class="report-frame"><div class="report-top"><span class="eyebrow">REPORT 05 / THE ECONOMICS OF BATCHING</span><span><button id="fullscreen" class="secondary" aria-label="Toggle fullscreen">Full screen</button> <span class="hint">'+(page+1)+' / '+titles.length+'</span></span></div><div class="report-progress"><i style="width:'+((page+1)/titles.length*100)+'%"></i></div><section class="report-slide"><h1>'+titles[page]+'</h1>'+body+'</section><div class="report-bottom"><nav class="report-dots" aria-label="Report slides">'+titles.map((t,i)=>'<button data-slide="'+i+'" title="'+esc(t)+'" aria-label="'+esc(t)+'" '+(i===page?'aria-current="step"':'')+'>'+(i+1)+'</button>').join('')+'</nav></div><button id="prev" class="report-arrow report-prev" aria-label="Previous slide" '+(page===0?'disabled':'')+'>‹</button><button id="next" class="report-arrow report-next" aria-label="Next slide" '+(page===titles.length-1?'disabled':'')+'>›</button></article>';
 decorateVocabulary(root);
}
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='prev')go(page-1);else if(b.id==='next')go(page+1);else if(b.id==='fullscreen'){if(document.fullscreenElement)document.exitFullscreen?.();else root.requestFullscreen?.();}else if(b.dataset.slide!=null)go(Number(b.dataset.slide));else if(b.dataset.env!=null){env=Number(b.dataset.env);render();}});
let previousWidth=root.clientWidth;
new ResizeObserver(()=>{if(previousWidth!==root.clientWidth){previousWidth=root.clientWidth;if(data)render();}}).observe(root);
window.addEventListener('hashchange',()=>{page=fromHash();render();window.scrollTo(0,0);if(document.fullscreenElement)root.scrollTop=0;});
window.addEventListener('keydown',e=>{if(root.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='ArrowRight'){e.preventDefault();go(page+1);}if(e.key==='ArrowLeft'){e.preventDefault();go(page-1);}});
try{const res=await fetch('./economics-of-batching.json');if(!res.ok)throw Error('Could not load report data');data=await res.json();page=fromHash();render();}catch(e){root.textContent='Unable to load report: '+e.message;}
