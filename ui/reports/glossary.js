import {vocabulary} from './comparison-layout.js';
const root=document.querySelector('#terms');
const priority=['Detection','Alignment need','Resolution','Re-alignment','Confidence','Confidence decay','Detection cost','Detection effectiveness','Detection priority','Scheduled detection','On-demand detection','Total project work'];
const ordered=[...priority.map(name=>vocabulary.find(row=>row[0]===name)),...vocabulary.filter(row=>!priority.includes(row[0]))].filter(Boolean);
for(const [title,,definition,example] of ordered){
 const card=document.createElement('section');card.className='panel';
 const heading=document.createElement('h2');heading.textContent=title;
 const p=document.createElement('p');p.textContent=definition;
 const e=document.createElement('p');e.className='hint';e.textContent='Example: '+example;
 card.append(heading,p,e);root.append(card);
}
