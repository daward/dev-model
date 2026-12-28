import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate} from '../dist/model.js';
import {completionCDF,summarizeFinish} from '../dist/ui/forecast-charts.js';
import {forecastSchedule,forecastEvolution} from '../dist/ui/forecast-charts.js';
import {activityTrace,bucketActivity,activeActivityRuns} from '../dist/ui/activity.js';
import {near,simple} from './model-fixtures.mjs';

test('actual elapsed forecast observer',()=>{let observed;const p=config({...simple,tDB:3}),o={checkpoints:[5],branches:2};const a=simulate(p,1,o),b=simulate(p,1,{...o,onForecastSamples:(c,e,s,day,days)=>{observed={c,e,s,day,days}}});assert.deepEqual(a,b);assert.equal(observed.days.length,2);near(observed.days.reduce((x,y)=>x+y,0)/2,a.forecasts[0].meanDays);near(observed.s.reduce((x,y)=>x+y,0)/2,a.forecasts[0].meanEffort);assert.ok(observed.days.every(x=>x>=observed.day));});

test('completion CDF includes non-delivery and exact deadline ties',()=>{const samples=[10,20,20,Infinity];assert.deepEqual(completionCDF(samples),[{day:0,probability:0},{day:10,probability:0},{day:10,probability:.25},{day:20,probability:.25},{day:20,probability:.75}]);const s=summarizeFinish(samples,20);assert.equal(s.probability,.75);assert.equal(s.hi,Infinity);assert.equal(s.lo,10);assert.equal(s.mean,50/3);});

test('forecast sample observer does not change results',()=>{const p=config({...simple,T0:20}),options={checkpoints:[5],branches:4};let samples;const a=simulate(p,42,options),b=simulate(p,42,{...options,onForecastSamples:(_c,_e,v)=>samples=v});assert.deepEqual(a,b);assert.equal(samples.length,4);assert.equal(samples.filter(Number.isFinite).length/4,b.forecasts[0].completionFraction);});

test('evolving forecasts use actual observation times and retain non-delivery',()=>{const points=forecastEvolution([{day:0,samples:[20,40,Infinity]},{day:10,samples:[20,25,30]}],25,23);assert.deepEqual(points.map(p=>p.day),[0,10,23]);assert.deepEqual(points.map(p=>p.probability),[1/3,2/3,1]);assert.equal(points[0].hi,Infinity);assert.equal(points[2].mean,23);});

test('forecast schedule starts at zero and bounds long-project sampling',()=>{assert.deepEqual(forecastSchedule(10,1,3),[0,10,20,30]);assert.ok(forecastSchedule(10,1,1000).length<=121);});

test('activity buckets distinguish work, waiting, and time after delivery',()=>{
 const t=activityTrace(2),e=(action,expenditure,day,channel)=>({action,expenditure,day,channel,acceptedWork:0,understoodScope:10,existingConfidence:1,futureConfidence:1});
 t.observe(e('build',2,1));t.observe(e('review',4,2,1));t.observe(e('wait_review',4,3));t.observe(e('code_review',6,4));t.observe(e('incidental',6,4,3));
 const a=t.finish(true),b=bucketActivity([a],5,5);assert.equal(b[0][0],100);assert.equal(b[1][2],100);assert.equal(b[2][7],100);assert.equal(b[3][4],100);assert.equal(b[4].reduce((x,y)=>x+y,0),0);
 const avg=bucketActivity([a,{intervals:[],end:0,complete:false}],5,5);assert.equal(avg[0][0],100);assert.equal(bucketActivity([a,{intervals:[],end:0,complete:false}],5,5,false)[0][0],50);
});

test('activity trace reconciles with actual simulation elapsed time and effort',()=>{
 const p=config({...simple,T0:20,tDB:3}),t=activityTrace(p.R),r=simulate(p,1,{onEvent:e=>t.observe(e)}),a=t.finish(true);
 near(a.end,r.days);const total=k=>a.intervals.filter(i=>i.activity===k).reduce((n,i)=>n+i.end-i.start,0);
 near(total(0)*p.R,r.expenditure.building);near(total(1)*p.R,r.expenditure.resolution);near(total(4)*p.R,r.reviews?.effort);near(total(7),r.reviews?.idleDays);near([2,3,5,6].reduce((n,k)=>n+total(k),0)*p.R,r.expenditure.existingDetection+r.expenditure.futureDetection);near(total(8),0);
});

test('average activity conditions on observed active duration and preserves waiting',()=>{
 const short={intervals:[{start:0,end:1.5,activity:0}],end:1.5,complete:true};
 const long={intervals:[{start:0,end:1,activity:0},{start:1,end:3,activity:7}],end:3,complete:false};
 const empty={intervals:[],end:0,complete:false};
 const runs=[short,long,empty],b=bucketActivity(runs,4,4);
 assert.deepEqual(activeActivityRuns(runs,4,4),[2,2,1,0]);
 near(b[0][0],100);near(b[1][0],100/3);near(b[1][7],200/3);near(b[2][7],100);near(b[3].reduce((s,n)=>s+n,0),0);
 assert.equal(bucketActivity([short],4,4,false)[1][0],50);
});

test('scalar mode does not seed initial unknown scope, and forecast observation preserves outcomes',()=>{
 const p=config({...simple,T0:100,CI0:.8,CF0:.8,requirements_complexity:.5,code_complexity:.5,fD:.25,kD:100,thetaI:1,thetaF:1,world_model:'actual_scope',examination_trigger:'progress',examination_interval:25});
 for(const seed of [1,2,3]){
 const a=simulate(p,seed,{trace:true,budget:10000}),b=simulate(p,seed,{trace:true,budget:10000,checkpoints:[10,50],branches:2});
 assert.equal(a.implementation.actual?.initialScope,100);assert.equal(a.implementation.actual?.initialRemainingWork,100);
 assert.deepEqual(a.events,b.events);near(a.expenditure.total,b.expenditure.total);
 assert.ok(b.checkpoints.every(x=>Number.isFinite(x.actualScope)));
 assert.equal(b.forecasts.length,2);
 }
 assert.throws(()=>simulate({...p,world_model:'latent_scope'},1),/invalid world model/);
});
