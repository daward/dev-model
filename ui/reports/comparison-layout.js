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

// Keep charts and their supporting tables together on wide screens. The
// source order stays chart, legend, table for narrow screens.
export function evidenceLayout(body){
 return body.replace(/(<svg [\s\S]*?<\/svg>)(<div class="legend">[\s\S]*?<\/div>)?(<div class="tablewrap(?: [^"]*)?">[\s\S]*?<\/table><\/div>)/g,(_,chart,legend,table)=>'<div class="evidence-pair"><div class="evidence-chart">'+chart+(legend??'')+'</div>'+table+'</div>');
}
