import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,simulate,resolutionWork,reviewCost,REVIEW_EFFORT_MAX_MULTIPLIER} from '../dist/model.js';
import {defaultEnvironment,defaultScenarios,scenarioConfig,migrateScenario,migrateEnvironment,newScenario,applyStrategyPreset} from '../dist/ui/configuration.js';
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const simple={release_rule:'permissive',world_model:"legacy",action_dependent_decay:false,risk_transfer_on_build:false,requirements_complexity:1,code_complexity:1,T0:10,R:5,CG:.7,CI0:.81,CF0:.81,density:0,confidence_decay:0,betaB:0,story_size:5,reviewRequired:true,fDB:.5/16,kDB:5,thetaI:100,thetaF:100};
test('repeatable seeded trajectory and accounting',()=>{const p=config({...simple,T0:50});const a=simulate(p,42,{trace:true});assert.deepEqual(a,simulate(p,42,{trace:true}));near(a.effort,a.build+a.detect_I+a.detect_F+a.resolution+a.review_effort);near(a.pending_investment,0);near(a.CI,a.CIwhat*a.CIhow);near(a.CF,a.CFwhat*a.CFhow);assert.ok(a.CI>=p.CG-1e-8&&a.CF>=p.CG-1e-8);});
test('pending investment and actual waiting time',()=>{const a=simulate(config({...simple,tDB:0}),1,{trace:true}),b=simulate(config({...simple,tDB:3}),1,{trace:true,checkpoints:[5],branches:2});near(a.effort,11);near(b.effort,11);near(a.days,2.2);near(b.days,5.1);near(b.idle_days,2.9);near(b.peak_pending,10);near(b.pending_investment,0);near(b.events[0].I,0);near(b.events[0].P,1);near(b.events[0].CI,.81);near(b.events[0].CIwhat,.9);near(b.events[0].CIhow,.9);near(b.forecasts[0].mean_days,b.days);});
test('code review changes existing how only, absent decay',()=>{const r=simulate(config({...simple,betaB:1,kDB:5,tDB:1}),1,{trace:true});for(const [i,e] of r.events.entries())if(e.action==='code_review'){const prev=r.events[i-1];near(e.CIwhat,prev.CIwhat);near(e.CFwhat,prev.CFwhat);near(e.CFhow,prev.CFhow);assert.ok(e.CIhow>prev.CIhow);}});
test('combined decay includes waiting',()=>{const r=simulate(config({...simple,tDB:3,confidence_decay:.01}),1,{trace:true});let n=0;for(const [i,e] of r.events.entries())if(e.action==='wait_review'){n++;const prev=r.events[i-1];near(e.CI/prev.CI,Math.exp(-.01*simple.R/10*e.duration));near(e.CF/prev.CF,Math.exp(-.01*simple.R/10*e.duration));}assert.ok(n>0);});
test('actual elapsed forecast observer',()=>{let observed;const p=config({...simple,tDB:3}),o={checkpoints:[5],branches:2};const a=simulate(p,1,o),b=simulate(p,1,{...o,onForecastSamples:(c,e,s,day,days)=>{observed={c,e,s,day,days}}});assert.deepEqual(a,b);assert.equal(observed.days.length,2);near(observed.days[0],a.days);near(observed.s[0],a.effort);});
test('optional review and single-person validation',()=>{const p=config({...simple,reviewRequired:false,R:1});const r=simulate(p,1);near(r.effort,10);near(r.days,10);assert.throws(()=>simulate(config({...simple,R:1}),1),/invalid review configuration/);});
test('neutral era presets and shared environment',()=>{const environment=defaultEnvironment(),scenarios=defaultScenarios();const j={environment,scenarios,size:100,people:5,runs:1,seed:42,checkpoint:10,branches:0};for(const s of scenarios){const p=scenarioConfig(j,s);assert.equal(p.thetaI,1);assert.equal(p.thetaF,1);assert.equal(p.thetaR,1);assert.equal(p.T0,100);assert.equal(p.R,5);assert.equal(p.density,environment.density);assert.equal(p.reviewRequired,true);assert.equal(p.channels.length,4);}const [w,a,c]=scenarios.map(s=>scenarioConfig(j,s));assert.deepEqual(w.channels.map(x=>x.cost),[16,4,16,4]);assert.equal(w.confidence_decay,environment.confidence_decay);assert.equal(a.confidence_decay,w.confidence_decay);assert.equal(c.confidence_decay,w.confidence_decay);assert.deepEqual(a.channels.map(x=>x.rate),[100,50,100,50]);assert.deepEqual(c.channels.map(x=>x.cost),[.25,.25,.25,.25]);assert.equal(c.kR,2);});
test('legacy migration and round trip',()=>{const s=migrateScenario({name:'legacy',overrides:{CG:.5,density:.9,story_size:99,kD:100,thetaI:.25}});const env=migrateEnvironment({CG:.85,density:.04});const p=scenarioConfig({environment:env,size:200,people:10},s);assert.equal(p.CG,.85);assert.equal(p.density,.04);assert.equal(p.story_size,10);assert.deepEqual(p.channels.map(x=>x.rate),[100,100,100,100]);assert.equal(p.thetaI,.25);const original=newScenario('CA','Balanced','CA');assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(original))),original);assert.deepEqual(JSON.parse(JSON.stringify(migrateEnvironment(JSON.parse(JSON.stringify(env))))),JSON.parse(JSON.stringify(env)));});
test('environment scope magnitude and preset independence',()=>{const env=defaultEnvironment();env.scope_change_magnitude=2;const s=newScenario('CA','Balanced','CA'),t=newScenario('CA','Balanced','CA');s.capabilities.channels[2].rate=77;const p=scenarioConfig({environment:env,size:100,people:5},s);assert.equal(p.channels[2].rate,77);assert.equal(p.scope_change_magnitude,2);assert.equal(t.capabilities.channels[2].rate,100);});
test('event observer and budget failure',()=>{const p=config({...simple});const events=[];const a=simulate(p,42,{trace:true});const b=simulate(p,42,{onEvent:e=>events.push(e)});assert.deepEqual(events,a.events);const {events:ignored,story_resolutions:ignoredStories,...scalar}=a;assert.deepEqual(b,scalar);const partial=[];assert.throws(()=>simulate(p,42,{budget:2,onEvent:e=>partial.push(e)}),/resource limit/);assert.ok(partial.length>0);assert.ok(partial.every(e=>e.E<=2));});
import { completionCDF, summarizeFinish } from '../dist/ui/forecast-charts.js';
test('completion CDF includes non-delivery and exact deadline ties',()=>{const samples=[10,20,20,Infinity];assert.deepEqual(completionCDF(samples),[{day:0,probability:0},{day:10,probability:0},{day:10,probability:.25},{day:20,probability:.25},{day:20,probability:.75}]);const s=summarizeFinish(samples,20);assert.equal(s.probability,.75);assert.equal(s.hi,Infinity);assert.equal(s.lo,10);assert.equal(s.mean,50/3);});
test('forecast sample observer does not change results',()=>{const p=config({...simple,T0:20}),options={checkpoints:[5],branches:4};let samples;const a=simulate(p,42,options),b=simulate(p,42,{...options,onForecastSamples:(_c,_e,v)=>samples=v});assert.deepEqual(a,b);assert.equal(samples.length,4);assert.equal(samples.filter(Number.isFinite).length/4,b.forecasts[0].completion);});

import { forecastSchedule, forecastEvolution } from '../dist/ui/forecast-charts.js';
test('evolving forecasts use actual observation times and retain non-delivery',()=>{const points=forecastEvolution([{day:0,samples:[20,40,Infinity]},{day:10,samples:[20,25,30]}],25,23);assert.deepEqual(points.map(p=>p.day),[0,10,23]);assert.deepEqual(points.map(p=>p.probability),[1/3,2/3,1]);assert.equal(points[0].hi,Infinity);assert.equal(points[2].mean,23);});
test('forecast schedule starts at zero and bounds long-project sampling',()=>{assert.deepEqual(forecastSchedule(10,1,3),[0,10,20,30]);assert.ok(forecastSchedule(10,1,1000).length<=121);});

import { sensitivityToPriority, priorityToSensitivity } from '../dist/ui/configuration.js';
test('priority display preserves underlying strategy sensitivities',()=>{for(const theta of [.01,.1,.25,1,4,100])assert.ok(Math.abs(priorityToSensitivity(sensitivityToPriority(theta))-theta)<1e-12);assert.equal(sensitivityToPriority(.1),10);assert.equal(sensitivityToPriority(.25),4);});

import {activityTrace,bucketActivity,activities,activeActivityRuns} from '../dist/ui/activity.js';
test('activity buckets distinguish work, waiting, and time after delivery',()=>{
 const t=activityTrace(2),e=(action,E,day,channel)=>({action,E,day,channel,I:0,T:10,CI:1,CF:1});
 t.observe(e('build',2,1));t.observe(e('review',4,2,1));t.observe(e('wait_review',4,3));t.observe(e('code_review',6,4));t.observe(e('incidental',6,4,3));
 const a=t.finish(true),b=bucketActivity([a],5,5);assert.equal(b[0][0],100);assert.equal(b[1][2],100);assert.equal(b[2][7],100);assert.equal(b[3][4],100);assert.equal(b[4].reduce((x,y)=>x+y,0),0);
 const avg=bucketActivity([a,{intervals:[],end:0,complete:false}],5,5);assert.equal(avg[0][0],100);assert.equal(bucketActivity([a,{intervals:[],end:0,complete:false}],5,5,false)[0][0],50);
});
test('activity trace reconciles with actual simulation elapsed time and effort',()=>{
 const p=config({...simple,T0:20,tDB:3}),t=activityTrace(p.R),r=simulate(p,1,{onEvent:e=>t.observe(e)}),a=t.finish(true);
 near(a.end,r.days);const total=k=>a.intervals.filter(i=>i.activity===k).reduce((n,i)=>n+i.end-i.start,0);
 near(total(0)*p.R,r.build);near(total(1)*p.R,r.resolution);near(total(4)*p.R,r.review_effort);near(total(7),r.idle_days);near([2,3,5,6].reduce((n,k)=>n+total(k),0)*p.R,r.detect_I+r.detect_F);near(total(8),0);
});
test('activity preset labels are plain names',()=>assert.deepEqual(defaultScenarios().map(s=>s.name),['Waterfall','Agile','CA']));

test('legacy coupling maps to both complexity controls',()=>{
 const env=migrateEnvironment({logical_coupling:.4,rI:[.5,0,.2],valuation_basis:'W'});
 assert.equal(env.requirements_complexity,.4);assert.equal(env.code_complexity,.4);
 assert.ok(!('rI' in env)&&!('valuation_basis' in env)&&!('logical_coupling' in env));
});

test('wrong what and how decisions invalidate actual work according to their own complexity',()=>{
 const initial={I:100,T:100,H:[0,0,0,0,0],E:0};
 const base=config({...simple,T0:100,I0:100,reviewRequired:false,release_rule:'strict',CG:.7,betaB:0});
 for(const j of [0,1,2,3,4]){
  const isWhat=j===0||j===1;
  const run=(requirements_complexity,code_complexity)=>simulate(config({...base,requirements_complexity,code_complexity}),42,{snapshot:{...initial,known:[[j,1,0,1]]},trace:true});
  const a=run(0,1),b=run(1,0);
  near(a.rework,isWhat?1:100);near(b.rework,isWhat?100:1);
  near(a.build,a.rework);near(b.build,b.rework);
  near(a.investment,100);near(b.investment,100);
  near(a.effort,a.build+a.resolution);near(b.effort,b.build+b.resolution);
 }
});

test('equal what/how weights and retired allocation migration',()=>{const env=migrateEnvironment({howShare:.2});assert.ok(!('howShare' in env));const r=simulate(config({...simple,betaB:0}),1,{trace:true});near(r.events[0].CIwhat,.9);near(r.events[0].CIhow,.9);near(r.events[0].CFwhat,.9);near(r.events[0].CFhow,.9);});

test('resolution work depends only on appropriate complexity and relevant size',()=>{const p=config({requirements_complexity:0,code_complexity:1});for(const j of [0,1])near(resolutionWork(p,j,100),1);for(const j of [2,3,4])near(resolutionWork(p,j,100),100);near(resolutionWork(p,3,0),0);near(resolutionWork(config({code_complexity:.5}),3,100),10);const env=migrateEnvironment({c_range:[1,2],c_range_B:[1,2],channels:[{resolution:[1,2]},{},{},{}]});assert.ok(!('c_range' in env)&&!('c_range_B' in env)&&!('channels' in env));});

test('review expense scales with actual batch size and both complexities, within empirical relative bounds',()=>{const p=config({fDB:.1,kB:2,requirements_complexity:0,code_complexity:0});near(reviewCost(p,0),.1);near(reviewCost(p,2),.2);near(reviewCost(p,4),.3);near(reviewCost({...p,requirements_complexity:1},2),.3);near(reviewCost({...p,code_complexity:1},2),.3);near(reviewCost({...p,requirements_complexity:1,code_complexity:1},2),.4);near(reviewCost(p,10000),.1*REVIEW_EFFORT_MAX_MULTIPLIER);near(reviewCost({...p,kB:4},4),reviewCost(p,2));});
test('actual partial review batch is cheaper than a full batch, with accounting preserved',()=>{const p=config({...simple,T0:7,fDB:.1,story_size:5});const r=simulate(p,42,{trace:true});const reviews=r.events.filter(e=>e.action==='code_review');assert.equal(reviews.length,2);near(reviews[0].accepted,5);near(reviews[1].accepted,2);near(reviews[0].cost,reviewCost(p,5));near(reviews[1].cost,reviewCost(p,2));assert.ok(reviews[0].cost>reviews[1].cost);near(r.review_effort,reviews.reduce((n,e)=>n+e.cost,0));near(r.effort,r.build+r.review_effort+r.detect_I+r.detect_F+r.resolution);});

 test('TSP process preset preserves team effectiveness and shared environment',()=>{const environment=defaultEnvironment();environment.CG=.8;environment.story_size=7;environment.release_rule='strict';const s=newScenario('test'),other=newScenario('other');s.capabilities.kB=3.5;s.capabilities.kR=.7;s.capabilities.kDB=9;s.capabilities.betaB=.12;s.capabilities.channels.forEach((c,i)=>c.rate=i+1);const before=structuredClone(s.capabilities);applyStrategyPreset(s,'TSP');const j={environment,size:200,people:10};const p=scenarioConfig(j,s);assert.deepEqual([p.thetaI,p.thetaF,p.thetaR],[1,.125,.1]);assert.deepEqual([p.CG,p.story_size,p.release_rule],[.9,2.27,'strict']);assert.deepEqual([p.reviewRequired,p.tDB,p.fDB,p.fR],[true,0,.155,.5]);assert.deepEqual(p.channels.map(c=>c.cost),[1,2,1,2]);assert.deepEqual(p.channels.map(c=>c.rate),[1,2,3,4]);for(const k of ['kB','kR','kDB','betaB'])assert.equal(p[k],before[k]);assert.equal(p.density,environment.density);assert.deepEqual([environment.CG,environment.story_size,environment.release_rule],[.8,7,'strict']);assert.equal(scenarioConfig(j,other).CG,.8);assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(s))),s);assert.equal(scenarioConfig(j,newScenario('TSP','TSP')).fDB,.155);});

test('average activity conditions on observed active duration and preserves waiting',()=>{
 const short={intervals:[{start:0,end:1.5,activity:0}],end:1.5,complete:true};
 const long={intervals:[{start:0,end:1,activity:0},{start:1,end:3,activity:7}],end:3,complete:false};
 const empty={intervals:[],end:0,complete:false};
 const runs=[short,long,empty],b=bucketActivity(runs,4,4);
 assert.deepEqual(activeActivityRuns(runs,4,4),[2,2,1,0]);
 near(b[0][0],100);near(b[1][0],100/3);near(b[1][7],200/3);near(b[2][7],100);near(b[3].reduce((s,n)=>s+n,0),0);
 assert.equal(bucketActivity([short],4,4,false)[1][0],50);
});

 test('empirical Agile process preset preserves team capabilities',()=>{const environment=defaultEnvironment();environment.story_size=7;environment.CG=.8;const s=newScenario('test');s.capabilities.kB=3;s.capabilities.kR=.7;s.capabilities.kDB=9;s.capabilities.betaB=.12;s.capabilities.channels.forEach((c,i)=>c.rate=i+1);applyStrategyPreset(s,'Agile');const p=scenarioConfig({environment,size:200,people:10},s);assert.deepEqual([p.thetaI,p.thetaF,p.thetaR],[1,1,.1]);assert.deepEqual([p.CG,p.story_size,p.release_rule],[.9,2.7,'strict']);assert.deepEqual([p.reviewRequired,p.tDB,p.fDB,p.fR],[true,0,.081,1]);assert.deepEqual(p.channels.map(c=>c.cost),[1,4,1,4]);assert.deepEqual(p.channels.map(c=>c.rate),[1,2,3,4]);assert.deepEqual([p.kB,p.kR,p.kDB,p.betaB],[3,.7,9,.12]);assert.equal(environment.story_size,7);assert.equal(environment.CG,.8);assert.deepEqual(migrateScenario(JSON.parse(JSON.stringify(s))),s);});

test('one exponential decay rate scales linearly with team size equally across channels',()=>{for(const R of [2,5,10,20]){const r=simulate(config({...simple,R,tDB:3,confidence_decay:.01}),1,{trace:true});let n=0;for(const [i,e] of r.events.entries())if(e.action==='wait_review'){n++;const prev=r.events[i-1];for(const k of ['CIwhat','CIhow','CFwhat','CFhow'])near(e[k]/prev[k],Math.exp(-.005*R/10*e.duration));}assert.ok(n>0);}});

import {categories,builtInPresets,values,apply,matchingPreset,presetScenario} from '../dist/ui/presets.js';
test('four independent playground preset categories round trip and do not change other categories',()=>{const e=defaultEnvironment(),s=presetScenario('test');for(const k of categories){const before=Object.fromEntries(categories.map(c=>[c,values(c,s,e)]));const [name,p]=Object.entries(builtInPresets[k])[0];apply(k,s,p);assert.equal(matchingPreset(k,s,e,builtInPresets),name);for(const c of categories.filter(x=>x!==k))assert.deepEqual(values(c,s,e),before[c]);}const restored=migrateScenario(JSON.parse(JSON.stringify(s)));assert.deepEqual(scenarioConfig({environment:e,size:200,people:10},restored),scenarioConfig({environment:e,size:200,people:10},s));});
test('scenario environment and codebase are independent and project is shared',()=>{const e=defaultEnvironment(),a=presetScenario('a'),b=presetScenario('b');apply('Environment',b,builtInPresets.Environment.Chaotic);apply('Codebase',b,builtInPresets.Codebase['Intricate monolith']);const j={environment:e,size:250,people:8};const pa=scenarioConfig(j,a),pb=scenarioConfig(j,b);assert.equal(pa.confidence_decay,.025);assert.equal(pb.confidence_decay,.1);assert.equal(pa.code_complexity,.5);assert.equal(pb.code_complexity,1);assert.equal(pa.T0,pb.T0);assert.equal(pa.R,pb.R);});

import {prior} from '../dist/model.js';
test('one scope magnitude scales expected absolute scope changes in every channel',()=>{for(const j of [0,1,2,3,4]){const normal=prior(config({scope_change_magnitude:1}),j),large=prior(config({scope_change_magnitude:2}),j),zero=prior(config({scope_change_magnitude:0}),j);near(large[1],normal[1]*2);near(zero[1],0);near(large[0],normal[0]);}});

import {effectiveConfidenceDecay} from '../dist/model.js';
test('effective decay doubles with team size while decay per person-day is constant',()=>{for(const R of [2,5,10,20]){near(effectiveConfidenceDecay({confidence_decay:.025,R}),.025*R/10);near(effectiveConfidenceDecay({confidence_decay:.025,R})/R,.0025);near(effectiveConfidenceDecay({confidence_decay:0,R}),0);}});

test('release panic measures all expenditure after first implementation completion',()=>{const p=config({...simple,T0:10,story_size:5,confidence_decay:0});const r=simulate(p,1,{trace:true});const first=r.events.find(e=>e.I+(e.P??0)>=e.T-1e-9);assert.ok(first);near(r.first_implementation_effort,first.E);near(r.release_panic_effort,r.effort-first.E);near(r.release_panic_pct,100*(r.effort-first.E)/(p.T0/p.kB));assert.ok(r.release_panic_days>=0);});

test('economic examination default is unchanged and explicit economic is identical',()=>{
 for(const decision_policy of ['legacy','efficiency','net_value','exposure','resolution_first','consequence_first']){
 const p=config({...simple,T0:30,density:.025,CI0:.5,CF0:.5,thetaI:1,thetaF:1,decision_policy});
 assert.deepEqual(simulate(p,43,{trace:true}),simulate({...p,examination_trigger:'economic'},43,{trace:true}));
 }
});
test('progress examination starts once per milestone, not on every build or rework',()=>{
 const p=config({...simple,T0:40,CI0:.8,CF0:.4,thetaI:1,thetaF:.1,confidence_decay:.01,scope_change_magnitude:0,examination_trigger:'progress',examination_interval:25});
 const r=simulate(p,21,{trace:true,budget:2000});
 const starts=r.events.filter(e=>e.action==='examination_period_start');
 assert.deepEqual(starts.map(e=>e.milestone),[0,25,50,75]);
 assert.equal(r.examination_periods,4);
 let active=false;
 for(const e of r.events){
 if(e.action==='examination_period_start'){assert.equal(active,false);active=true;assert.ok(e.position+1e-8>=e.milestone);}
 if(e.action==='examination_period_end'){assert.equal(active,true);active=false;}
 if(e.action==='review'&&e.I+(e.P??0)<e.T-1e-8)assert.ok(active,'discretionary review outside scheduled period');
 if(e.action==='build')assert.equal(active,false);
 }
 assert.equal(active,false);assert.ok(r.CI>=p.CG-1e-8&&r.CF>=p.CG-1e-8);
 near(r.effort,r.build+r.detect_I+r.detect_F+r.resolution+r.review_effort);
});
test('100 percent schedule permits only initial discretionary examination and normal release',()=>{
 const r=simulate(config({...simple,CI0:.4,CF0:.4,thetaI:1,thetaF:.1,examination_trigger:'progress',examination_interval:100}),31,{trace:true,budget:2000});
 assert.deepEqual(r.events.filter(e=>e.action==='examination_period_start').map(e=>e.milestone),[0]);
 assert.ok(r.CI>=simple.CG-1e-8&&r.CF>=simple.CG-1e-8);
});
test('time schedule opens at elapsed day boundaries including during review waiting',()=>{
 const p=config({...simple,tDB:3,examination_trigger:'time',examination_interval:1});
 const r=simulate(p,1,{trace:true,checkpoints:[5],branches:2});
 const starts=r.events.filter(e=>e.action==='examination_period_start');
 assert.equal(starts[0].milestone,0);
 assert.ok(starts.every((e,i)=>e.day+1e-8>=e.milestone&&(i===0||e.milestone>starts[i-1].milestone)));
 assert.ok(r.events.some((e,i)=>e.action==='wait_review'&&r.events[i+1]?.action==='examination_period_start'),'time checkpoint reached while waiting');
 assert.ok(r.days>5.1&&r.effort>11,'real reviews now consume time and effort');near(r.forecasts[0].mean_days,r.days);
});
test('scheduled snapshots preserve consumed and active periods',()=>{
 const p=config({...simple,reviewRequired:false,examination_trigger:'progress',examination_interval:25});
 const base={I:5,T:10,H:[.1,.1,0,.1,.1],E:5,known:[],gross:0,trial:1};
 assert.throws(()=>simulate(p,1,{snapshot:base}),/requires policy state/);
 const active=simulate(p,1,{snapshot:{...base,examination_policy_state:{next:3,active:true,reviewed:true}},trace:true});
 assert.equal(active.events[0].action,'examination_period_end');
 const unreviewed=simulate(p,1,{snapshot:{...base,examination_policy_state:{next:3,active:true,reviewed:false}},trace:true});
 assert.equal(unreviewed.events[0].action,'review');assert.equal(unreviewed.events[1].action,'examination_period_end');
 assert.deepEqual(active.events.filter(e=>e.action==='examination_period_start').map(e=>e.milestone),[75]);
 assert.throws(()=>simulate({...p,examination_interval:0},1),/invalid examination policy/);
});

test('scalar actual scope adds only realized scope changes and survives resolution',()=>{
 const p=config({...simple,T0:100,CI0:1,CF0:.08,scope_change_magnitude:1,density:0,confidence_decay:0,thetaI:1,thetaF:1,thetaR:.1,world_model:'actual_scope',release_rule:'strict',reviewRequired:false});
 const snapshot={I:100,T:100,H:[0,1.5,0,0,1.5],E:0,known:[],gross:0,trial:1};
 const r=simulate(p,42,{snapshot,trace:true,budget:10000});
 assert.equal(r.initial_actual_scope,100);assert.equal(r.initial_actual_remaining_work,0);
 const review=r.events.find(e=>e.action==='review'),resolved=r.events.find(e=>e.action==='resolve');
 assert.equal(review.T,100);assert.equal(review.actual_scope,104);assert.equal(review.actual_remaining_work,4);
 assert.equal(resolved.T,102);assert.equal(resolved.actual_scope,104);
 assert.ok(resolved.cost>p.fR);
 near(r.actual_scope,r.scope);near(r.actual_remaining_work,0);
 near(r.effort,r.build+r.detect_I+r.detect_F+r.resolution);
});
test('future examination uses realized remaining work while selection uses the existing estimate',()=>{
 const p=config({...simple,T0:100,CI0:1,CF0:.08,scope_change_magnitude:1,density:0,confidence_decay:0,thetaI:1,thetaF:.1,thetaR:100,world_model:'actual_scope',release_rule:'strict',reviewRequired:false});
 const snapshot={I:50,T:100,H:[0,1.5,0,0,1.5],E:0,known:[[1,100,20,0]],gross:0,trial:1};
 const r=simulate(p,42,{snapshot,trace:true,budget:10000});
 const a=r.events[0];assert.equal(a.action,'review');assert.ok(a.cost>a.estimated_cost);
 assert.equal(r.initial_actual_scope,120);assert.equal(r.initial_actual_remaining_work,70);
});
test('original code review discovery and expenditure stay exactly the same when no future examination intervenes',()=>{
 const p=config({...simple,T0:40,CI0:.75,CF0:1,thetaR:.1,betaB:1,requirements_complexity:.5,code_complexity:.5});
 const a=simulate(p,6,{trace:true,budget:1000}),b=simulate({...p,world_model:'actual_scope'},6,{trace:true,budget:1000});
 assert.ok(a.questions_B>0);assert.equal(a.questions_B,b.questions_B);assert.equal(a.questions_I,b.questions_I);
 const strip=events=>events.map(({actual_scope,actual_remaining_work,cost,...e})=>e.action==='code_review'?{...e,cost}:e);
 assert.deepEqual(strip(a.events),strip(b.events));
 near(a.effort,b.effort);near(a.review_effort,b.review_effort);
});
test('scalar mode does not seed initial unknown scope, and forecast observation preserves outcomes',()=>{
 const p=config({...simple,T0:100,CI0:.8,CF0:.8,requirements_complexity:.5,code_complexity:.5,fD:.25,kD:100,thetaI:1,thetaF:1,world_model:'actual_scope',examination_trigger:'progress',examination_interval:25});
 for(const seed of [1,2,3]){
 const a=simulate(p,seed,{trace:true,budget:10000}),b=simulate(p,seed,{trace:true,budget:10000,checkpoints:[10,50],branches:2});
 assert.equal(a.initial_actual_scope,100);assert.equal(a.initial_actual_remaining_work,100);
 assert.deepEqual(a.events,b.events);near(a.effort,b.effort);
 assert.ok(b.checkpoints.every(x=>Number.isFinite(x.actual_scope)));
 assert.equal(b.forecasts.length,2);
 }
 assert.throws(()=>simulate({...p,world_model:'latent_scope'},1),/invalid world model/);
});
test('release sizing uses physical scope consistently and avoids cycling just below the threshold',()=>{
 const p=config({T0:400,R:10,reviewRequired:true,tDB:0,story_size:10,fDB:.25,kDB:5,thetaI:1,thetaF:.1,thetaR:.25,channels:Array.from({length:4},()=>({cost:.25,rate:50})),examination_trigger:'progress',examination_interval:25,world_model:'actual_scope'});
 const r=simulate(p,94007,{budget:20000});
 assert.ok(r.CI>=p.CG-1e-8&&r.CF>=p.CG-1e-8);
 assert.ok(r.effort<5000,'acceptance solver should not cycle through confidence thresholds');
});

test('action-dependent decay increases existing-what risk during building only to the extent future what is uncertain',()=>{
 const p=config({...simple,reviewRequired:false,CG:.5,confidence_decay:.025,thetaI:1000,thetaF:1000,action_dependent_decay:true});
 for(const CF0 of [1,.81,.04]){
  const r=simulate({...p,CF0},1,{trace:true,budget:1000}),e=r.events[0];
  assert.equal(e.action,'build');
  const a=.025/20*e.E, extra=a+Math.sqrt(CF0)*Math.expm1(-a);
  near(e.CIwhat,Math.sqrt(p.CI0)*Math.exp(-a-extra));
  near(e.CIhow,Math.sqrt(p.CI0)*Math.exp(-a));
  near(e.CFwhat,Math.sqrt(CF0)*Math.exp(-a));
  near(e.CFhow,e.CFwhat);
 }
});
test('resolution adds the same action-dependent decay without creating new questions or scope',()=>{
 const p=config({...simple,reviewRequired:false,CG:.5,confidence_decay:.025,thetaR:.01,action_dependent_decay:true});
 const snapshot={I:5,T:10,H:[.1,1,0,.1,.1],E:0,known:[[1,1,0,0]],gross:0,trial:1};
 const r=simulate(p,1,{snapshot,trace:true,budget:1000}),e=r.events[0];
 assert.equal(e.action,'resolve');assert.equal(e.I,5);assert.equal(e.T,10);
 const a=.025/20*e.E,extra=a+Math.exp(-1)*Math.expm1(-a);
 near(e.CIwhat,Math.exp(-.1-a-extra));near(e.CIhow,Math.exp(-.1-a));
 near(e.CFwhat,Math.exp(-1-a));
});
test('examination, code review and waiting do not incur action-dependent decay',()=>{
 const p=config({...simple,T0:20,tDB:3,CG:.9,confidence_decay:.025,action_dependent_decay:true});
 const r=simulate(p,1,{trace:true,budget:1000});
 const seen=new Set();
 for(const [i,e] of r.events.entries()){
  if(i===0)continue;
  const prev=r.events[i-1];
  if(e.action==='wait_review'||e.action==='code_review'||(e.action==='review'&&e.channel!==0)){
   seen.add(e.action);near(e.CIwhat/prev.CIwhat,Math.exp(-.025*p.R/20*(e.day-prev.day)));
  }
 }
 for(const action of ['wait_review','code_review','review'])assert.ok(seen.has(action),action);
});
test('disabled or zero action-dependent decay preserves the seeded trajectory exactly',()=>{
 const p=config({...simple,T0:40,CF0:.4,confidence_decay:.025});
 assert.deepEqual(simulate({...p,action_dependent_decay:false},42,{trace:true}),simulate(p,42,{trace:true}));
 const z={...p,confidence_decay:0};
 assert.deepEqual(simulate({...z,action_dependent_decay:true},42,{trace:true}),simulate(z,42,{trace:true}));
});

test('build risk transfer conserves what/how confidence products and transfers the proportional hazard',()=>{
 const p=config({...simple,reviewRequired:false,CI0:.81,CF0:.25,thetaI:1000,thetaF:1000,risk_transfer_on_build:true});
 const r=simulate(p,1,{trace:true,budget:1000}),builds=r.events.filter(e=>e.action==='build').slice(0,10);
 assert.equal(builds.length,10);
 for(const e of builds){
  const fraction=e.I/p.T0;
  near(e.CIwhat,.9*Math.pow(.5,fraction));near(e.CIhow,e.CIwhat);
  near(e.CFwhat,Math.pow(.5,1-fraction));near(e.CFhow,e.CFwhat);
  near(e.CIwhat*e.CFwhat,.45);near(e.CIhow*e.CFhow,.45);
 }
 near(builds.at(-1).CF,1);
});
test('risk transfers when building pending work, not again on code review',()=>{
 const p=config({...simple,CI0:.81,CF0:.25,thetaI:1000,thetaF:1000,risk_transfer_on_build:true});
 const r=simulate(p,1,{trace:true,budget:1000});
 for(const [i,e] of r.events.entries()){
  if(e.action==='build'&&e.P>0&&e.E<=r.first_implementation_effort+1e-9){near(e.CFwhat,Math.pow(.5,1-(e.I+e.P)/p.T0));}
  if(e.action==='code_review'){const prev=r.events[i-1];near(e.CFwhat,prev.CFwhat);near(e.CIwhat,prev.CIwhat);near(e.CFhow,prev.CFhow);}
 }
});
test('risk transfer uses actual remaining work when tracking actual scope, without altering known questions',()=>{
 const p=config({...simple,reviewRequired:false,thetaI:1000,thetaF:1000,thetaR:1000,world_model:'actual_scope',risk_transfer_on_build:true});
 const snapshot={I:0,T:10,H:[.1,1,0,.2,2],E:0,known:[[1,100,10,0]],gross:0,trial:1};
 const r=simulate(p,1,{snapshot,trace:true,budget:1000}),e=r.events[0];
 assert.equal(e.action,'build');assert.equal(r.initial_actual_remaining_work,20);
 near(e.CFwhat,Math.exp(-.95));near(e.CIwhat,Math.exp(-.15));
 near(e.CFhow,Math.exp(-1.9));near(e.CIhow,Math.exp(-.3));
 assert.equal(e.actual_scope,20);
});
test('risk transfer disabled preserves seeded results, including with action-dependent decay',()=>{
 const p=config({...simple,confidence_decay:.025,CF0:.4,action_dependent_decay:true});
 assert.deepEqual(simulate({...p,risk_transfer_on_build:false},42,{trace:true}),simulate(p,42,{trace:true}));
});


test('defaults to strict release, fixed scope, action-dependent decay and build risk transfer',()=>{
 const p=config();assert.equal(p.release_rule,'strict');assert.equal(p.world_model,'fixed_scope');assert.equal(p.action_dependent_decay,true);assert.equal(p.risk_transfer_on_build,true);
 const e=defaultEnvironment();
 for(const [name,trigger,interval] of [['Waterfall (25% progress)','progress',25],['Agile (10-day cycle)','time',10]]){
  const s=presetScenario('scheduled',name),j={environment:e,size:100,people:10};
  const c=scenarioConfig(j,s);assert.equal(c.examination_trigger,trigger);assert.equal(c.examination_interval,interval);
  assert.equal(c.world_model,'fixed_scope');assert.equal(c.action_dependent_decay,true);assert.equal(c.risk_transfer_on_build,true);
  assert.deepEqual(scenarioConfig(j,migrateScenario(JSON.parse(JSON.stringify(s)))),c);
  const r=simulate(c,42,{trace:true,budget:5000});assert.ok(r.events.some(e=>e.action==='examination_period_start'));
 }
 const s=migrateScenario({name:'Historical',strategy:{world_model:'legacy',action_dependent_decay:false,risk_transfer_on_build:false}});
 const c=scenarioConfig({environment:e,size:100,people:10},s);
 assert.equal(c.world_model,'legacy');assert.equal(c.action_dependent_decay,false);assert.equal(c.risk_transfer_on_build,false);
});

test('fixed scope: perfect understanding builds exactly the target, without waste',()=>{
 const p=config({T0:200,I0:0,CI0:1,CF0:1,confidence_decay:0,build_variability:0,kB:1});
 const r=simulate(p,42,{trace:true});near(r.build,200);near(r.building_units,200);near(r.actual_scope,200);near(r.actual_useful_work,200);near(r.actual_remaining_work,0);near(r.total_building_waste_units,0);
 assert.ok(r.events.every(e=>e.actual_scope===200));
});
test('fixed scope: discoveries only correct the understood estimate; initial existing confidence is complete',()=>{
 const p=config({T0:200,kB:1,confidence_decay:.025,reviewRequired:true,story_size:2.7,thetaI:.25,thetaF:.25});
 for(const seed of [1,2,42,65]){const r=simulate(p,seed,{trace:true,budget:10000,checkpoints:[10,50],branches:2});
 assert.ok(r.initial_understood_scope<200);assert.ok(r.scope>=r.initial_understood_scope-1e-8&&r.scope<=200+1e-8);
 const pre=r.events.slice(0,r.events.findIndex(e=>e.action==='build'));assert.ok(pre.every(e=>e.CI===1));
 assert.ok(r.events.every(e=>e.actual_scope===200));assert.ok(r.checkpoints.every(e=>e.actual_scope===200));
 near(r.actual_useful_work+r.actual_remaining_work,200);near(r.building_units,r.actual_useful_work+r.total_building_waste_units);
 near(r.delivery_plus_remaining_build_effort,r.effort+r.actual_remaining_work/p.kB);
 }
});
test('fixed scope: understating and overstating work are both visible in delivery accounting',()=>{
 const p=config({T0:200,thetaI:100,thetaF:100,confidence_decay:0,build_variability:0,CI0:null,CF0:.1});
 const under=simulate({...p,initial_understood_scope:150},42,{budget:10000});
 assert.equal(under.actual_scope,200);assert.ok(under.actual_remaining_work>0);assert.ok(under.scope<200);
 const over=simulate({...p,initial_understood_scope:250},42,{budget:10000});
 assert.equal(over.actual_scope,200);assert.ok(over.actual_unnecessary_work>0);assert.ok(over.building_units>200);
 for(const r of [under,over]){near(r.actual_useful_work+r.actual_remaining_work,200);near(r.building_units,r.actual_useful_work+r.total_building_waste_units);}
});

test('scheduled progress and time examine once per checkpoint independent of examination sensitivity',()=>{
 for(const trigger of ['progress','time']){
  const p=config({T0:50,R:10,examination_trigger:trigger,examination_interval:trigger==='time'?2:10,thetaI:1000,thetaF:1000,confidence_decay:.025});
  const r=simulate(p,42,{trace:true,budget:5000});
  let active=false,count=0,out=[];
  for(const e of r.events){if(e.action==='examination_period_start'){active=true;count=0;}if(active&&e.action==='review')count++;if(e.action==='examination_period_end'){out.push(count);active=false;}}
  assert.ok(out.length>2&&out.every(n=>n===1),'each checkpoint includes exactly one examination');
  assert.deepEqual(r,simulate({...p,thetaI:.001,thetaF:.001},42,{trace:true,budget:5000}),'scheduled examination timing and amount ignore sensitivity');
 }
});
test('regular Agile and Waterfall are scheduled; explicitly economic presets remain economic',()=>{
 for(const [name,trigger] of [['Waterfall','progress'],['Agile','time'],['Economic Waterfall','economic'],['Economic Agile','economic']]){
 const s=presetScenario(name,name);assert.equal(s.strategy.examination_trigger??'economic',trigger);
 }
});

test('combined confidence chooses one cheap examination without requiring each channel to reach a half target',async()=>{
 const {nextReleaseExamination}=await import('../dist/model.js');
 const p=config({CG:.9,confidence_decay:0,channels:[{cost:1,rate:.01},{cost:1,rate:1},{cost:1,rate:10},{cost:1,rate:1}]});
 const H=[.08,0,0,.10,0],g=-Math.log(.9);
 const action=nextReleaseExamination(p,[1,1,1,1,1],H);
 assert.equal(action.j,3);
 near(action.x,Math.log(.1/(g-.08))/10,1e-6);
 assert.equal(nextReleaseExamination(p,[1,1,1,1,1],[.08,0,0,.01,0]),undefined);
});
test('local release examination can absorb collateral decay without a sequence search',async()=>{
 const {nextReleaseExamination,flow}=await import('../dist/model.js');
 const p=config({R:10,CG:.9,confidence_decay:.025,channels:Array.from({length:4},()=>({cost:4,rate:2}))});
 const g=-Math.log(p.CG),d=p.confidence_decay/20,S=[1,1,1,1,1];
 let H=[.3,.3,0,.3,.3],effort=0,steps=0;
 for(;steps<20;steps++){
  const a=nextReleaseExamination(p,S,H);if(!a)break;
  const t=4+a.x;H=H.map((h,j)=>j===2?0:j===a.j?flow(h+d*4,d,2,a.x)[0]:h+d*t);effort+=t;
 }
 assert.ok(H[0]+H[3]<=g+1e-10&&H[1]+H[4]<=g+1e-10);
 assert.ok(steps<=6&&effort<30);
});
test('technical discoveries may correct but never enlarge fixed true scope',async()=>{
 const {boundedScopeCorrection}=await import('../dist/model.js');
 for(const j of [0,1,2,3,4]){
  assert.equal(boundedScopeCorrection(j,10,4),4);
  assert.equal(boundedScopeCorrection(j,10,-4),-4);
  assert.equal(boundedScopeCorrection(j,-2,5),2);
  assert.equal(boundedScopeCorrection(j,10,0),0);
 }
});
test('team size scales calendar-day decay, while equal pooled effort has equal ordinary decay',async()=>{
 const {effectiveConfidenceDecay}=await import('../dist/model.js');
 for(const R of [2,10,20]){
  const p=config({R,confidence_decay:.02});
  near(effectiveConfidenceDecay(p),.02*R/10);
  near(effectiveConfidenceDecay(p)*20/R,.04);
 }
});
test('named economic timing methods match explicit research controls',()=>{
 const p=config({T0:20,kB:2,confidence_decay:0,betaB:0,reviewRequired:false});
 for(const [economic_timing,timingAnalytic] of [['myopic',false],['repeated','repeated']]){
  const q={...p,economic_timing};assert.deepEqual(simulate(q,55,{budget:1000}),simulate(q,55,{budget:1000,timingAnalytic}));
 }
 assert.throws(()=>simulate({...p,economic_timing:'unknown'},55),/invalid economic timing/);
 assert.throws(()=>simulate({...p,betaB:2},55),/invalid building confidence probability/);
});

test('a real future-how discovery revises understood scope without revising true scope',()=>{
 const p=config({T0:20,initial_understood_scope:10,CI0:1,CF0:.2,confidence_decay:0,density:0,scope_change_magnitude:1,kB:2,thetaR:.01,thetaF:.01,economic_timing:'myopic',channels:[{cost:1,rate:.01},{cost:1,rate:.01},{cost:1,rate:100},{cost:1,rate:100}]});
 const r=simulate(p,1,{trace:true,budget:1000,timingFirstAction:{review:{j:4,x:1}}});
 assert.ok(r.events.some(e=>e.action==='resolve'&&e.channel===4&&e.T>10));
 assert.ok(r.events.every(e=>e.actual_scope===20&&e.T<=20+1e-9));
});

test('repeated timing charges collateral drift in both pairs rather than repeatedly reviewing the last sliver of work',()=>{
 const p=config({T0:208,R:10,CI0:null,CF0:.4987832383276938,kB:3.5453621509702558,kR:.1,fR:.5767698429664343,confidence_decay:.03630475407861611,thetaI:.025,thetaF:.0625,thetaR:.1,density:.08857555919650138,release_rule:'permissive',story_size:2.27,requirements_complexity:.3903111589374021,code_complexity:.17638790226256598,initial_understood_scope:208,fDB:.1518256913470566,tDB:0,reviewRequired:true,kDB:4.753734502770477,channels:[{rate:1.55157780652909,cost:.939453277968029},{rate:2.68694217933306,cost:3.0883416100258754},{rate:1.55157780652909,cost:.939453277968029},{rate:2.68694217933306,cost:3.0883416100258754}]});
 const r=simulate(p,460000,{budget:10*p.T0/p.kB,trace:true});
 assert.ok(r.events.filter(e=>e.action==='review').length<100,'examination should not dominate hundreds of iterations at the end of building');
 assert.ok(r.CI>=p.CG-1e-9&&r.CF>=p.CG-1e-9);
});
