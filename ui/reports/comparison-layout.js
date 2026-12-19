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
