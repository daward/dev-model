import {mkdirSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import {bucketActivity,activeActivityRuns,activities} from '../dist/ui/activity.js';
import {experiment,people,seed,limit,scenarios} from './release-panic-experiment.mjs';
const sizes=[100,200,400,800],n=16;
const cached=process.env.CA_RELEASE_PANIC_CACHE?JSON.parse(readFileSync(process.env.CA_RELEASE_PANIC_CACHE,'utf8')):null;
const scale=sizes.map(size=>experiment({size,n,trace:size===400,cached:cached?.scale.flat()}));
const permissive=experiment({size:400,n,scenarios:scenarios.map(s=>({...structuredClone(s),process:{...s.process,release_rule:'permissive'}}))});
const profile=scale[2],maxDay=Math.ceil(Math.max(...profile.flatMap(r=>r.traces.map(t=>t.end)))/30)*30,bins=100;
for(const r of profile){r.activity=bucketActivity(r.traces,maxDay,bins);r.active=activeActivityRuns(r.traces,maxDay,bins);}
for(const r of scale.flat())delete r.traces;
for(const r of permissive)delete r.traces;
const data={people,seed,limit,activities,maxDay,bins,sizes,scale,permissive,simulations:n*(sizes.length+1)*scenarios.length};
mkdirSync('dist/reports',{recursive:true});
writeFileSync('dist/reports/release-panic.json',JSON.stringify(data));
for(const file of ['viewer.js','viewer.css','release-panic.html','index.html','comparison-layout.js'])copyFileSync('ui/reports/'+file,'dist/reports/'+file);
console.log('Release panic report: '+data.simulations+' outcomes');
for(const r of [...scale.flat(),...permissive])console.log(r.size,r.name,r.completed+'/'+r.attempted,'panic days',r.panicDays);
