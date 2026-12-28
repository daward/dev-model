import {simulate} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {scenarioConfig,defaultEnvironment} from '../dist/ui/configuration.js';
import {pairedDifference} from './paired-statistics.mjs';
const cases=[{cap:'Senior',decay:.025,progress:[33,4,4],time:[2,1,1]},{cap:'Continuously aligned',decay:.025,progress:[25,2,2],time:[7,1,1]},{cap:'Senior',decay:.05,progress:[10,2,2],time:[30,4,4]},{cap:'Continuously aligned',decay:.05,progress:[15,2,2],time:[3,2,2]}];
for(const [idx,c] of cases.entries()){
 const s=presetScenario('Matched','Agile',c.cap);s.environment.confidence_decay=c.decay;
 const base=scenarioConfig({size:200,people:10,environment:defaultEnvironment()},s);
 const definitions=[['progress',...c.progress],['time',...c.time],['economic',undefined,1,1],['repeated',undefined,1,1]];
 const data=definitions.map(([trigger,interval,e,f])=>{const p={...base,examination_trigger:trigger==='repeated'?'economic':trigger,examination_interval:interval,thetaI:1/e,thetaF:1/f};const rows=Array.from({length:96},(_,i)=>{const seed=151000+idx*96+i,r=simulate(p,seed,{budget:10000,...(trigger==='repeated'?{timingAnalytic:'repeated'}:trigger==='economic'?{timingAnalytic:false}:{})});return {seed,complete:true,adjusted:r.expenditure.includingRemainingBuild,panic:r.release?.panicDays,effort:r.expenditure.total};});return {trigger,rows,adjusted:rows.reduce((a,r)=>a+r.adjusted,0)/96,panic:rows.reduce((a,r)=>a+r.panic,0)/96};});
 const diff=pairedDifference(data[3].rows,data[2].rows,r=>r.adjusted);
 console.log(JSON.stringify({c,results:data.map(({rows,...r})=>r),difference:{mean:diff.mean,lo:diff.lo,hi:diff.hi}}));
}
