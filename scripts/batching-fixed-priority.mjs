import {simulate} from '../dist/model.js';
import {presetScenario} from '../dist/ui/presets.js';
import {defaultEnvironment,scenarioConfig} from '../dist/ui/configuration.js';
import {writeFileSync} from 'node:fs';
const out=[];
const output=process.argv[2]??'batching-fixed-priority.json';
for(const capability of ['Senior','Continuously aligned']){
 const s=presetScenario('Matched','Agile',capability),job={environment:defaultEnvironment(),size:200,people:10};const base=scenarioConfig(job,s);
 const results=[];
 for(const [trigger,intervals] of Object.entries({progress:[100,50,25,10,5,1],time:[30,20,10,5,2,1,.25],economic:[undefined]}))for(const interval of intervals){
  const p={...base,examination_trigger:trigger,examination_interval:interval,thetaI:1,thetaF:1};
  const xs=Array.from({length:96},(_,i)=>simulate(p,115000+i,{budget:50*200/p.kB}));
  const mean=read=>xs.reduce((v,x)=>v+read(x),0)/xs.length;
  results.push({trigger,interval,adjusted:mean(x=>x.expenditure.includingRemainingBuild),panic:mean(x=>x.release?.panicDays),exam:mean(x=>x.expenditure.existingDetection)+mean(x=>x.expenditure.futureDetection),waste:mean(x=>x.implementation.actual?.wasteUnits)});
 }
 out.push({capability,results});console.log(capability,results);writeFileSync(output,JSON.stringify(out));
}
