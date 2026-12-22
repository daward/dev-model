// Update the selected comparison without rebuilding the slide frame or its controls.
export function updateComparison(root,body){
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
  if(el===oldTabs){[...el.querySelectorAll('button')].forEach((b,j)=>b.setAttribute('aria-selected',newTabs.querySelectorAll('button')[j].getAttribute('aria-selected')));return;}
  if(el.classList.contains('report-controls')){const metric=el.querySelector('.metric');if(metric)metric.textContent=replacement.querySelector('.metric').textContent;const input=el.querySelector('input');if(input)input.checked=replacement.querySelector('input').checked;return;}
  el.replaceWith(replacement);
 });
 slide.scrollTop=top;window.scrollTo(outerX,outerY);return true;
}
export function comparisonImpact(paragraphs,selected){
 const escape=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
 return '<div class="sensitivity-impact">'+paragraphs.map((p,i)=>'<p'+(i===selected?'':' aria-hidden="true" class="impact-hidden"')+'>'+escape(p)+'</p>').join('')+'</div>';
}


const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=(inner,label,w,h)=>'<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(label)+'">'+inner+'</svg>';
export const compactChart=(inner,label,w,h,xlabel,ylabel='')=>
 '<div class="compact-chart">'+(ylabel?'<div class="chart-axis-title">'+esc(ylabel)+'</div>':'')+svg(inner,label,w,h)+(xlabel?'<div class="chart-axis-title chart-x-title">'+esc(xlabel)+'</div>':'')+'</div>';
export function mobileBars(rows,max,caption){
 const inlineNotes=rows.every(r=>r.note);
 return '<div class="mobile-bars" role="group" aria-label="'+esc(caption)+'"><div class="chart-axis-title">'+esc(caption)+'</div>'+rows.map(r=>
 '<div class="mobile-bar-row"><div class="mobile-bar-heading"><strong>'+esc(r.name)+'</strong><span>'+esc(r.value)+'</span></div><div class="mobile-bar-line"><div class="mobile-bar-track" aria-hidden="true">'+r.segments.map(([v,c])=>'<i style="width:'+Math.max(0,v/max*100)+'%;background:'+c+'"></i>').join('')+'</div>'+(inlineNotes?'<span class="mobile-bar-note">'+esc(r.note)+'</span>':'')+'</div>'+(!inlineNotes&&r.note?'<div class="mobile-bar-note">'+esc(r.note)+'</div>':'')+'</div>').join('')+'</div>';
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
 ['Resolution',['resolution capabilities','resolution cost','resolution effectiveness','resolution','resolving'],'Deliberate effort to answer a known question, determine what needs to change, and reconcile the affected requirements, designs or implementation. Where detection discovers unknown unknowns, resolution addresses known unknowns.','Decide whether a customer needs a feature, then reconcile affected requirements and implementation. Building effort required for changes is accounted for separately.'],
 ['Re-alignment',['re-alignment','re-align','realignment'],'Reconcile the connected information and work affected by a resolution so the organization can proceed with a consistent understanding. The simulation represents this through resolution and any resulting building effort.','A changed approval requirement must be reflected in designs, implementation and tests.'],
 ['Total project work',['total project work','total work'],'Effort through delivery plus the estimated corrective building needed to address remaining problems at release. It is not detection effort alone, elapsed calendar time or full lifecycle cost.','A team uses 300 person-days to deliver and has an estimated 20 person-days of corrective building remaining: total project work is 320 person-days.'],
 ['Existing-what confidence',['existing-what confidence','existing what'],'The estimated probability that there are no further undiscovered problems with what the already-built software should do.','Do we satisfy the intended customer need in the features we have built?'],
 ['Existing-how confidence',['existing-how confidence','existing how'],'The estimated probability that there are no further undiscovered problems with how the already-built software works.','Does the existing implementation behave correctly and reliably?'],
 ['Future-what confidence',['future-what confidence','future what'],'The estimated probability that there are no further undiscovered problems with what remains to be built.','Do we understand the requirements of the next feature?'],
 ['Future-how confidence',['future-how confidence','future how'],'The estimated probability that there are no further undiscovered problems with how the remaining work should be implemented.','Do we understand how the next feature will integrate with existing systems?'],
 ['Existing confidence',['existing confidence'],'The estimated probability that already-built work has no further undiscovered consequential problems. Alignment needs are tracked separately.','A team can have high existing confidence and still know about a specific unresolved requirement.'],
 ['Future confidence',['future confidence'],'The estimated probability that there are no further undiscovered consequential problems with work yet to be built.','A prototype can make the team more confident about a design it has not implemented.'],
 ['Confidence decay',['daily confidence decay','confidence decay'],'The rate at which confidence declines as knowledge becomes stale or new unknowns develop. It is not a count of alignment needs.','A customer changes their business process, making yesterday’s understanding less reliable.'],
 ['Confidence',['confidence measures','confidence requirement','confidence target','confidence thresholds','confidence threshold','confidence'],'The model’s estimated probability that there are no further undiscovered consequential problems in the relevant work. It is not the number of open alignment needs.','90% confidence estimates a 10% probability that at least one more consequential problem exists.'],
 ['Alignment need',['alignment needs discovered','open alignment needs','unresolved alignment needs','alignment needs','alignment need','known uncertainties','known uncertainty','open questions','unresolved questions'],'An identified question, contradiction or misunderstanding about what we should build or how we should build it that requires resolution. Alignment needs are known unknowns, not undiscovered problems.','We know the customer has not decided which approval workflow they want.'],
 ['Existing work',['existing work'],'Work that has already been implemented, including implementation awaiting review where the measure uses exposed work.','A working approval screen that has not yet been reviewed.'],
 ['Future work',['future work'],'Work that has not yet been implemented. Its requirements and implementation can both be investigated before building.','An approval notification feature the team plans to build next.'],
 ['Implementation progress',['percentage of known implementation work completed','implementation milestone','implementation progress'],'The share of currently understood implementation scope built so far.','Build 100 of 100 known units, then discover 10 more: progress falls to about 91%.'],
 ['First implementation completion',['first implementation completion','first completion'],'The first time all currently understood implementation work has been built. Further detection or resolution can reveal additional work.','A team finishes all planned features before a demo reveals a missing requirement.'],
 ['Release panic',['release panic'],'Time or effort between first finishing all currently known implementation and meeting the conditions for delivery.','A team finishes its planned features, then spends two weeks resolving questions and rebuilding before release.'],
 ['Strict release',['strict release','strict-release'],'Delivery requires both confidence measures to reach the target and every alignment need to be resolved.','A discovered missing requirement must be settled before the project can deliver.'],
 ['Permissive release',['permissive release','permissive-release'],'Delivery still requires the same confidence target, but alignment needs may remain unresolved if resolving them is not economically justified.','Ship with a known unanswered requirement judged too expensive to address now.'],
 ['Building units',['building units','building unit'],'A model unit of implementation scope, separate from the time spent building, detection, code review and resolution.','At one unit per person-day, 400 building units require 400 person-days of pure building before other work.'],
 ['Person-days',['person-days','person-day'],'A measure of effort: one person working for one day. It is not elapsed calendar time.','Ten people each working for one day contribute ten person-days.'],
 ['Team capacity',['team capacity'],'The proportion of the team’s available time spent on an activity in a period.','50% building means half of the represented team time is spent implementing.'],
 ['Requirements complexity',['requirements complexity','requirements and code complexity'],'How widely a change or misunderstanding about intended behavior affects the work. In the model, greater complexity increases detection and resolution effort and the work that can be invalidated.','A change to the definition of an account may affect many features rather than one screen.'],
 ['Code complexity',['code complexity'],'How widely an implementation problem can affect other code. Higher modeled complexity increases the cost of detecting problems or changing connected work.','A tightly coupled service may require several changes to fix one mistake.'],
 ['Corrective building',['estimated remaining corrective building','estimated corrective building','corrective building','audit repair','release audit','release-audit adjustment'],'The model’s estimate of additional implementation needed to correct remaining problems at delivery. It excludes the later cost of discovering and resolving them.','If an unresolved requirement invalidates five building units, estimated corrective building includes replacing those units.'],
 ['Matched seeds',['matched seeds','single-seed','matched seed'],'Each compared configuration uses the same random seeds so simulated variability is more comparable across configurations.','Run Waterfall and Agile using the same 16 seed values, then compare paired outcomes.'],
 ['Paired interval',['paired 95% percentile bootstrap interval','paired 95% bootstrap interval','95% bootstrap interval','paired intervals','paired interval'],'An estimated interval for the mean difference using resampled pairs of simulations with matching seeds. If it includes zero, this experiment does not establish a clear winner.','An interval of −10 to +5 person-days is consistent with either strategy costing less.'],
 ['Percentile range',['p10–p90','10th to 90th percentiles','10th and 90th percentiles','middle 80%'],'A range from the 10th to 90th percentile of completed simulation outcomes. It describes their spread, not a prediction interval for a real team.','If the range is 80–350 person-days, eight out of ten modeled outcomes are approximately within it.'],
 ['Median',['median'],'The middle outcome of a set of observations, with half on each side.','For remaining efforts of 10, 30 and 100 person-days, the median is 30.'],
 ['Conditional on delivery',['conditional on delivery','among completed simulations','completed simulations'],'The statistic uses only simulations that finished within the allowed resources. It does not count unfinished simulations as successes.','If 14 of 16 runs deliver, a conditional mean is based on those 14.'],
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

