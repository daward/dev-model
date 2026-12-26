// Update the selected comparison without rebuilding the slide frame or its controls.
export function updateComparison(root,body,hero=''){
 const slide=root.querySelector('.report-slide');if(!slide)return false;
 const next=document.createElement('template');next.innerHTML=body;
 const oldTabs=slide.querySelector('.report-tabs'),newTabs=next.content.querySelector('.report-tabs');
 if(!oldTabs||!newTabs)return false;
 const top=slide.scrollTop,outerX=window.scrollX,outerY=window.scrollY;
 const current=[...slide.children].slice(1),incoming=[...next.content.children];
 if(current.length!==incoming.length||current.some((el,i)=>el.tagName!==incoming[i].tagName))return false;
 current.forEach((el,i)=>{
  const replacement=incoming[i];
  if(el.isEqualNode(replacement))return;
  if(el===oldTabs||el.classList.contains('experiment-controls')&&el.contains(oldTabs)){[...oldTabs.querySelectorAll('button')].forEach((b,j)=>b.setAttribute('aria-selected',newTabs.querySelectorAll('button')[j].getAttribute('aria-selected')));return;}
  if(el.classList.contains('report-controls')){const metric=el.querySelector('.metric');if(metric)metric.textContent=replacement.querySelector('.metric').textContent;const input=el.querySelector('input');if(input)input.checked=replacement.querySelector('input').checked;return;}
  el.replaceWith(replacement);
 });
 const header=slide.querySelector('.story-hero');
 if(header){while(header.children.length>1)header.lastElementChild.remove();header.insertAdjacentHTML('beforeend',hero);}
 slide.scrollTop=top;window.scrollTo(outerX,outerY);return true;
}
export function comparisonImpact(paragraphs,selected){
 const escape=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
 return '<div class="sensitivity-impact">'+paragraphs.map((p,i)=>'<p'+(i===selected?'':' aria-hidden="true" class="impact-hidden"')+'>'+escape(p)+'</p>').join('')+'</div>';
}


const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=(inner,label,w,h)=>'<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(label)+'">'+inner+'</svg>';
// All Cartesian evidence uses explicit titles and two visible, oriented axes.
// The plot itself can be SVG, HTML bars, or a heatmap.
export function axisChart(plot,title,xlabel,ylabel){
 if(!title||!xlabel||!ylabel)throw Error('A chart needs a title and both axis labels');
 return '<figure class="axis-chart"><figcaption class="chart-title">'+esc(title)+'</figcaption><div class="chart-grid"><div class="chart-y-title">'+esc(ylabel)+'</div><div class="chart-plot">'+plot+'</div><div class="chart-axis-title chart-x-title">'+esc(xlabel)+'</div></div></figure>';
}
export const compactChart=(inner,label,w,h,xlabel,ylabel)=>axisChart(svg(inner,label,w,h),label,xlabel,ylabel);
export function mobileBars(rows,max,caption,ylabel,title){
 const inlineNotes=rows.every(r=>r.note);
 const ticks=Array.from({length:5},(_,i)=>Number((max*i/4).toFixed(1)));
 const plot='<div class="mobile-bars" role="group" aria-label="'+esc(title)+'">'+rows.map(r=>
 '<div class="mobile-bar-row"><div class="mobile-bar-heading"><strong>'+esc(r.name)+'</strong><span>'+esc(r.value)+'</span></div><div class="mobile-bar-line"><div class="mobile-bar-track" aria-hidden="true">'+r.segments.map(([v,c])=>'<i style="width:'+Math.max(0,v/max*100)+'%;background:'+c+'"></i>').join('')+'</div>'+(inlineNotes?'<span class="mobile-bar-note">'+esc(r.note)+'</span>':'')+'</div>'+(!inlineNotes&&r.note?'<div class="mobile-bar-note">'+esc(r.note)+'</div>':'')+'</div>').join('')+'<div class="mobile-bar-ticks">'+ticks.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div></div>';
 return axisChart(plot,title,caption,ylabel);
}

// Supporting tables belong below the full-width chart, collapsed by default.
export function evidenceLayout(body){
 if(!/<svg\b|class="mobile-bars"|class="compact-chart"/.test(body)||body.includes('class="mobile-heat"'))return body;
 return body.replace(/<div class="tablewrap(?: [^"]*)?">[\s\S]*?<\/table><\/div>/g,table=>'<details class="report-data"><summary>See data</summary>'+table+'</details>');
}

// One vocabulary for every report. Definitions are deliberately short and use
// concrete examples; the model's terms must mean the same thing on every slide.
export const vocabulary=[
 ['Detection cost',['fixed setup cost per detection session','fixed setup effort per detection session','fixed detection setup cost','fixed cost of detection','detection setup cost','detection costs','detection cost','fixed cost per examination','fixed examination cost','fixed cost','setup cost'],'The effort required to look for unknown unknowns. Each detection session has a fixed setup cost plus investigative effort. This is distinct from total project work.','A demonstration might use four person-days to organize and attend, before any further investigation.'],
 ['Detection effectiveness',['detection effectiveness','detection rate','more effective detection','examination effectiveness'],'How much undiscovered risk a given amount of investigative effort can remove. It does not mean every detection session discovers an alignment need.','An automated comparison may reveal a discrepancy in minutes that a manual review would take hours to find.'],
 ['Detection priority',['priority given to detection','priority for detection','detection priorities','detection priority','existing/future priority','future-work priority','examination priority'],'How much expected savings are needed to justify detection. At 1×, estimated savings must exceed estimated cost; 2× halves that threshold. The actual cost of detection does not change.','If detection would cost 4 person-days, 1× requires more than 4 person-days of expected savings; 2× requires more than 2.'],
 ['On-demand detection',['economically triggered detection','economic detection','on-demand detection','on demand detection','on-demand rule','economic policy','economic agile','economic waterfall','on-demand agile','cost-benefit rule'],'Looking for unknown unknowns whenever the expected savings in later work justify the effort, rather than waiting for a scheduled checkpoint.','Investigate a likely contradiction today instead of waiting for the next sprint review.'],
 ['Scheduled detection',['scheduled detection','progress-based detection','time-based detection','detection checkpoints','detection interval','progress gates','progress intervals'],'Detection is required at preset progress milestones or time intervals regardless of its estimated economic benefit. Each checkpoint performs one detection session; release checks are separate.','A Waterfall gate at 25% progress or an Agile review every 10 days.'],
 ['Detection',['detection sessions','detection session','detection','detect drift','detecting drift','examinations','examination'],'Deliberate effort to discover previously unrecognized problems or misunderstandings in existing or planned work. Design reviews, prototypes, demonstrations, code reviews and testing are all ways of identifying unknown unknowns.','Showing a feature to a customer may uncover a misunderstood requirement and create an alignment need.'],
 ['Resolution',['resolution capabilities','resolution cost','resolution effectiveness','resolution','resolving'],'Deliberate effort to answer a known question, determine what needs to change, and reconcile the affected requirements, designs or implementation. Where detection discovers unknown unknowns, resolution addresses known unknowns. In the model, resolution effort refers to addressing known questions; implementing a known requirement is also resolving an alignment need, but is accounted for as building.','Decide whether a customer needs a feature, then reconcile affected requirements and implementation. Building effort required for changes is accounted for separately.'],
 ['Re-alignment',['re-alignment','re-align','realignment'],'Reconcile the connected information and work affected by a resolution so the organization can proceed with a consistent understanding. The simulation represents this through resolution and any resulting building effort.','A changed approval requirement must be reflected in designs, implementation and tests.'],
 ['Total project work',['total project work','total work'],'Effort through delivery plus the estimated corrective building needed to address remaining problems at release. It is not detection effort alone, elapsed calendar time or full lifecycle cost.','A team uses 300 person-days to deliver and has an estimated 20 person-days of corrective building remaining: total project work is 320 person-days.'],
 ['Confidence decay',['daily confidence decay','confidence decay'],'The rate at which confidence declines as knowledge becomes stale or new unknowns develop. It is not a count of alignment needs.','A customer changes their business process, making yesterday’s understanding less reliable.'],
 ['Confidence',['existing-what confidence','existing-how confidence','future-what confidence','future-how confidence','existing confidence','future confidence','existing what','existing how','future what','future how','confidence measures','confidence requirement','confidence target','confidence thresholds','confidence threshold','confidence'],'The estimated probability that no further undiscovered consequential problems remain in the relevant work. Known questions and remaining implementation work are tracked separately. The model distinguishes four dimensions: existing what (requirements of built work), existing how (design and implementation of built work), future what (requirements of planned work), and future how (design and implementation of planned work). Existing and future confidence combine their respective what and how dimensions.','90% existing confidence means an estimated 10% chance of at least one more undiscovered consequential problem in the work already built.'],
 ['Alignment need',['alignment needs','alignment need'],'An identified need to reconcile two pieces of knowledge or to create something that does not yet exist. An alignment need may require answering a question, reconciling conflicting requirements, updating a design, writing code, or fixing a bug. The model accounts for known implementation work separately from known questions.','A requirement specifies an approval workflow that has not yet been implemented; writing that code is an alignment need.'],
 ['Implementation progress',['percentage of known implementation work completed','implementation progress'],'The share of currently understood implementation scope built so far.','Build 100 of 100 known units, then discover 10 more: progress falls to about 91%.'],
 ['First implementation completion',['first implementation completion','first completion'],'The first time all currently understood implementation work has been built. Further detection or resolution can reveal additional work.','A team finishes all planned features before a demo reveals a missing requirement.'],
 ['Release panic',['release panic'],'Time or effort between first finishing all currently known implementation and meeting the conditions for delivery.','A team finishes its planned features, then spends two weeks resolving questions and rebuilding before release.'],
 ['Strict release',['strict release','strict-release'],'Delivery requires both confidence measures to reach the target, all known questions to be resolved, and all understood implementation work to be built.','A discovered missing requirement must be settled before the project can deliver.'],
 ['Permissive release',['permissive release','permissive-release'],'Delivery still requires the same confidence target and completion of understood implementation work, but known questions may remain unresolved if resolving them is not economically justified.','Ship with a known unanswered requirement judged too expensive to address now.'],
 ['Building units',['building units','building unit'],'A model unit of implementation scope, separate from the time spent building, detection, code review and resolution.','At one unit per person-day, 400 building units require 400 person-days of pure building before other work.'],
 ['Requirements complexity',['requirements complexity','requirements and code complexity'],'How widely a change or misunderstanding about intended behavior affects the work. In the model, greater complexity increases detection and resolution effort and the work that can be invalidated.','A change to the definition of an account may affect many features rather than one screen.'],
 ['Code complexity',['code complexity'],'How widely an implementation problem can affect other code. Higher modeled complexity increases the cost of detecting problems or changing connected work.','A tightly coupled service may require several changes to fix one mistake.'],
 ['Corrective building',['estimated remaining corrective building','estimated corrective building','corrective building','audit repair','release audit','release-audit adjustment'],'The model’s estimate of additional implementation needed to correct remaining problems at delivery. It excludes the later cost of discovering and resolving them.','If an unresolved requirement invalidates five building units, estimated corrective building includes replacing those units.'],
 ['Continuous Alignment',['continuous alignment (ca)','continuously aligned','continuous alignment','CA'],'The approach of reconciling distributed information continuously, so discrepancies are discovered and addressed as they arise. The preset models inexpensive, effective detection and resolution.','A changed requirement is noticed and reconciled with designs and code without waiting for a periodic meeting.']
];
const aliases=new Map();
vocabulary.forEach(([title,words,definition,example])=>words.forEach(word=>aliases.set(word.toLowerCase(),{title,definition,example})));
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const vocabPattern='\\b(?:'+[...aliases.keys()].sort((a,b)=>b.length-a.length).map(escapeRegex).join('|')+')(?!\\w)';
const termPattern=()=>new RegExp(vocabPattern,'gi');
const installed=new WeakSet();
function openVocabulary(root,trigger){
 if(root.querySelector('dialog.report-vocabulary[open]'))return;
 const entry=aliases.get(trigger.dataset.term);if(!entry)return;
 const dialog=document.createElement('dialog');dialog.className='report-vocabulary';
 dialog.setAttribute('aria-labelledby','report-vocab-title');
 dialog.setAttribute('aria-describedby','report-vocab-description');
 dialog.innerHTML='<h2 id="report-vocab-title">'+esc(entry.title)+'</h2><p id="report-vocab-description">'+esc(entry.definition)+'</p><p class="report-vocab-example"><strong>Example:</strong> '+esc(entry.example)+'</p><button type="button" class="secondary report-vocab-close">Close</button>';
 root.append(dialog);
 const close=dialog.querySelector('button');close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});
 dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});},{once:true});
 dialog.showModal();close.focus({preventScroll:true});
}
function markTerm(el,word){
 el.classList.add('report-term');el.dataset.term=word.toLowerCase();
 el.setAttribute('role','button');el.setAttribute('tabindex','0');el.setAttribute('aria-haspopup','dialog');el.setAttribute('aria-label','Define '+word);
}
// Decorate text nodes rather than interpolating into markup, so links, tables,
// numbers, and SVG coordinates remain intact. Called after every render.
export function decorateVocabulary(root){
 if(typeof document.createTreeWalker!=='function')return;
 const slide=root.querySelector('.report-slide');if(!slide)return;
 if(!installed.has(root)){
  installed.add(root);
  root.addEventListener('click',e=>{const trigger=e.target.closest?.('.report-term');if(trigger){e.preventDefault();openVocabulary(root,trigger);}});
  root.addEventListener('keydown',e=>{const trigger=e.target.closest?.('.report-term');if(trigger&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();openVocabulary(root,trigger);}});
 }
 const editorial=!!root.querySelector('.story-frame'),seen=new Set();
 const walker=document.createTreeWalker(slide,NodeFilter.SHOW_TEXT);
 const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 // Prefer the actual experimental control label to a prose mention of its term.
 if(editorial){
  for(const term of slide.querySelectorAll('.report-term:not(svg text)')){const key=aliases.get(term.dataset.term?.toLowerCase())?.title;if(key)seen.add(key);}
  const rank=node=>node.parentElement?.closest('.milestone-label')?2:node.parentElement?.closest('.chart-y-title,.chart-x-title')?1:0;
  nodes.sort((a,b)=>rank(b)-rank(a));
 }
 for(const node of nodes){
  const parent=node.parentElement;
  if(!parent||parent.closest('.report-term,button,a,summary,svg,[aria-hidden="true"],script,style'))continue;
  if(editorial&&parent.closest('h1,h2,h3,figcaption,.story-number,.story-method:not([open]),.story-question'))continue;
  const raw=node.nodeValue, matches=[...raw.matchAll(termPattern())].filter(match=>{if(!editorial)return true;const key=aliases.get(match[0].toLowerCase())?.title;if(seen.has(key))return false;seen.add(key);return true;});if(!matches.length)continue;
  const fragment=document.createDocumentFragment();let pos=0;
  for(const match of matches){fragment.append(raw.slice(pos,match.index));const el=document.createElement('span');el.textContent=match[0];markTerm(el,match[0]);fragment.append(el);pos=match.index+match[0].length;}
  fragment.append(raw.slice(pos));node.replaceWith(fragment);
 }
 // SVG labels themselves are keyboard-accessible glossary targets. Don't alter
 // positions or substitute labels, and leave numeric tick marks alone.
 for(const label of slide.querySelectorAll('svg text:not(.report-term)')){
  const match=label.textContent.match(termPattern());if(match?.length)markTerm(label,match[0]);
 }
}

// Single-touch horizontal gestures use the same bounded, hash-based navigation
// as the buttons. Leave scrolling, zooming and interactive elements native.
export function installReportSwipe(root, navigate){
 let start=null;
 const interactive='a,button,input,select,textarea,label,summary,details,dialog,[role="button"],[role="tab"],[contenteditable],.tablewrap';
 const options={passive:true};
 const clear=()=>{start=null;};
 root.addEventListener('touchstart',e=>{
  clear();
  if(e.touches.length!==1||root.querySelector('dialog[open]')||!e.target.closest?.('.report-slide')||e.target.closest?.(interactive))return;
  const t=e.touches[0];
  start={id:t.identifier,x:t.clientX,y:t.clientY};
 },options);
 root.addEventListener('touchmove',e=>{
  if(!start)return;
  if(e.touches.length!==1||e.touches[0].identifier!==start.id){clear();return;}
  const t=e.touches[0],dx=Math.abs(t.clientX-start.x),dy=Math.abs(t.clientY-start.y);
  // Once the reader starts scrolling vertically, don't turn that scroll into
  // a page change if their finger drifts sideways at the end.
  if(dy>18&&dy>=dx)clear();
 },options);
 root.addEventListener('touchcancel',clear,options);
 root.addEventListener('touchend',e=>{
  const s=start;clear();
  if(!s||e.touches.length!==0||root.querySelector('dialog[open]'))return;
  const t=Array.from(e.changedTouches).find(t=>t.identifier===s.id);
  if(!t)return;
  const dx=t.clientX-s.x,dy=t.clientY-s.y;
  if(Math.abs(dx)>=64&&Math.abs(dx)>=1.7*Math.abs(dy))navigate(dx<0?1:-1);
 },options);
}


// One editorial frame, heading and result component for every report.
export const storyFocal=(number,label,context)=>'<div class="story-focal"><strong class="story-number">'+esc(number)+'</strong><div><strong>'+esc(label)+'</strong><p>'+esc(context)+'</p></div></div>';
export function reportTabs(label,key,options,selected){
 return '<div class="experiment-controls"><div class="milestone-label">'+esc(label)+'</div><div class="report-tabs" role="tablist" aria-label="'+esc(label)+'">'+options.map(([value,text])=>'<button role="tab" data-'+esc(key)+'="'+esc(value)+'" aria-selected="'+(value===selected)+'">'+esc(text)+'</button>').join('')+'</div></div>';
}
export const storyMethod=html=>'<details class="story-method"><summary>Experiment methodology</summary>'+html+'</details>';
export const storyTakeaway=text=>'<p class="story-takeaway">'+esc(text)+'</p>';
export const storyQuestion=text=>'<div class="story-question"><strong>'+esc(text)+'</strong></div>';
export function reportFrame({name,titles,page,body,hero=''}){
 return '<article class="report-frame story-frame"><div class="report-top"><span class="story-report-name">'+esc(name)+'</span><div class="report-toolbar"><span class="report-step" aria-live="polite">'+(page+1)+' / '+titles.length+'</span><button id="fullscreen" class="secondary" aria-label="Toggle fullscreen">Full screen</button></div></div><div class="report-progress"><i style="width:'+((page+1)/titles.length*100)+'%"></i></div><section class="report-slide"><header class="story-hero"><div class="story-heading"><button id="prev" class="report-arrow" aria-label="Previous slide" '+(page===0?'disabled':'')+'>‹</button><h1>'+esc(titles[page])+'</h1><button id="next" class="report-arrow" aria-label="Next slide" '+(page===titles.length-1?'disabled':'')+'>›</button>'+'</div>'+hero+'</header>'+body+'</section><div class="report-bottom"><nav class="report-dots" aria-label="Report slides">'+titles.map((t,i)=>'<button data-slide="'+i+'" title="'+esc(t)+'" aria-label="'+esc(t)+'" '+(i===page?'aria-current="step"':'')+'>'+(i+1)+'</button>').join('')+'</nav></div></article>';
}

// Keep interpretation ahead of optional data while retaining material methodology.
export function storyEvidence(body,takeaway,question,qualification=''){
 const disclosures=[],methods=[];
 body=body.replace(/<details class="report-data">[\s\S]*?<\/details>/g,m=>{disclosures.push(m);return '';});
 body=body.replace(/<details class="story-method"><summary>Experiment methodology<\/summary>([\s\S]*?)<\/details>/g,(_,html)=>{methods.push(html);return '';});
 // Only trailing hint paragraphs contain supporting methodology. Important
 // limitations are kept in the main prose or in a chart caption.
 const suffix=body.match(/(?:<p class="hint">(?:(?!<\/p>)[\s\S])*<\/p>\s*)+$/)?.[0]??'';
 if(suffix){methods.push(suffix.replaceAll('class="hint"',''));body=body.slice(0,-suffix.length);}
 if(methods.length)disclosures.push(storyMethod(methods.join('')+'<p>On-demand detection in the fixed-scope model with the legacy decision policy uses repeated economic timing, comparing detection now with building and detecting later, including possible subsequent detection. Scheduled detection is mandatory at its checkpoints.</p>'));
 return body+(qualification?'<p class="chart-qualification">'+esc(qualification)+'</p>':'')+(takeaway?storyTakeaway(takeaway):'')+(question?storyQuestion(question):'')+(disclosures.length?'<div class="story-disclosures">'+disclosures.join('')+'</div>':'');
}
