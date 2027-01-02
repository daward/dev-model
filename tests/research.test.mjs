import {createNeedFactory} from './model-fixtures.mjs';
import {resolveConfiguration} from '../dist/model/config.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invoke,tools} from '../research/tools.mjs';
import {simulate,config,legacyFeedbackEffectiveness} from '../dist/model.js';
import {complexityAdjustedSize} from '../dist/model/common/utils.js';
import {DetectionChannel} from '../dist/model/detection/index.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
const base={size:20,people:5,runs:2,seed:42,environment:{CG:.7,density:1,CI0:1,CF0:1,confidence_decay:0}};
const scenario={name:'CA',capability:'CA',review_latency:1};
test('matched seeds, reproducible engine configuration and link',()=>{const a=invoke('run_experiment',{...base,scenarios:[scenario,{...scenario,name:'control'}]});assert.equal(a.truncated,false);assert.deepEqual(a.results[0].rows,a.results[1].rows);assert.equal(a.results[0].completed,2);assert.equal(a.results[0].rows[0].days,simulate(a.results[0].config,42).days);assert.deepEqual(JSON.parse(decodeURIComponent(new URL(a.playground_url).hash.slice(1))),JSON.parse(JSON.stringify(a.job)));});
test('sweep and constrained ranking',()=>{const q={...base,scenario,axes:[{parameter:'existing_priority',values:[.5,1]},{parameter:'people',values:[3,5]}]};const g=invoke('sweep_parameters',q);assert.equal(g.results.length,4);assert.ok(g.results.every(r=>r.completed===2));const o=invoke('optimize_strategy',{...q,objective:'days'});assert.equal(o.ranking.length,4);assert.ok(o.ranking[0].mean<=o.ranking[3].mean);assert.equal(invoke('optimize_strategy',{...q,objective:'days',max_mean_days:1}).best,null);});
test('reject invalid or oversized experiment',()=>{assert.throws(()=>invoke('run_experiment',{...base,size:10000,scenarios:[scenario]}));assert.throws(()=>invoke('sweep_parameters',{...base,runs:24,scenario,axes:[{parameter:'people',values:[2,3,4,5,6]}]}),/budget/);assert.throws(()=>invoke('sweep_parameters',{...base,scenario,axes:[{parameter:'people',values:[1,5]}]}));});
test('trajectory includes actual elapsed time and waiting',()=>{const r=invoke('inspect_trajectory',{...base,scenario:{...scenario,review_latency:5}});assert.equal(r.complete,true);assert.equal(r.samples.length,40);assert.ok(r.samples.some(s=>s.activity.Waiting>0));assert.ok(Math.abs(r.samples.at(-1).day-r.result.days)<1e-8);});
test('MCP stdio end to end',async()=>{const c=new Client({name:'research-test',version:'1.0.0'});const t=new StdioClientTransport({command:process.execPath,args:['research/server.mjs']});try{await c.connect(t);const list=await c.listTools();assert.deepEqual(list.tools.map(t=>t.name).sort(),['describe_model','research_json']);const r=await c.callTool({name:'research_json',arguments:{request_json:JSON.stringify({operation:'run_experiment',arguments:{...base,scenarios:[scenario]}})}});assert.notEqual(r.isError,true);assert.equal(JSON.parse(r.content[0].text).results[0].completed,2);}finally{await c.close();}});

test('configuration mapping covers playground keys',()=>{
 const a=invoke('create_playground_link',{...base,environment:{...base.environment,I0:2,CI0:.8,CF0:.7,scope_change_magnitude:2},scenarios:[{...scenario,review_required:false,review_cost:2,review_rate:8,resolution_cost:1,resolution_rate:3,building_confidence:.2,decision_policy:'net_value',channels:[{cost:2,rate:20},{},{cost:3,rate:30},{}]}]});
 const c=a.job.scenarios[0];assert.equal(c.capabilities.fDB,2);assert.equal(c.capabilities.kDB,legacyFeedbackEffectiveness(8));assert.equal(c.capabilities.reviewRequired,false);assert.equal(c.capabilities.fR,1);assert.equal(c.capabilities.kR,3);assert.equal(c.capabilities.betaB,.2);assert.equal(c.strategy.decision_policy,'net_value');assert.equal(c.capabilities.channels[2].rate,30);assert.equal(a.job.environment.scope_change_magnitude,2);assert.equal(a.job.environment.I0,2);
});
test('environment sweep and best link preserve selected values',()=>{
 const q={...base,scenario,axes:[{parameter:'density',values:[0,2]},{parameter:'size',values:[20,30]}]};const g=invoke('sweep_parameters',q);assert.equal(g.results.length,4);for(const r of g.results){assert.equal(r.config.density,r.parameters.density);assert.equal(r.config.T0,r.parameters.size);}
 const o=invoke('optimize_strategy',{...q,objective:'days'});assert.ok(o.best);const j=JSON.parse(decodeURIComponent(new URL(o.best.playground_url).hash.slice(1)));assert.equal(j.environment.density,o.best.parameters.density);assert.equal(j.size,o.best.parameters.size);
});
test('bounded forecast branches return checkpoint distributions',()=>{
 const a=invoke('run_experiment',{...base,runs:1,checkpoints:[0,2],branches:3,scenarios:[scenario]});assert.equal(a.results[0].completed,1);const f=a.results[0].rows[0].forecasts;assert.deepEqual(f.map(x=>x.checkpoint),[0,2]);assert.ok(f.every(x=>x.completion>=0&&x.completion<=1));assert.equal(a.playground_url,null);
 assert.throws(()=>invoke('run_experiment',{...base,runs:24,checkpoints:[0,1],branches:24,scenarios:[scenario]}),/simulations/);
});
test('initialize an observed project state without pretending it is exact replay',()=>{
 const snapshot={I:10,T:20,H:[0,0,0,0,0],E:12,elapsed:4};const a=invoke('run_experiment',{...base,runs:1,snapshot,scenarios:[{...scenario,review_required:false}]});assert.equal(a.results[0].completed,1);const r=a.results[0].rows[0];assert.equal(r.build,10);assert.equal(r.effort,22);assert.equal(a.playground_url,null);
 assert.throws(()=>invoke('run_experiment',{...base,snapshot:{...snapshot,I:30},scenarios:[scenario]}),/snapshot/);
});

test('stable JSON operation dispatch and live schema discovery',()=>{
 const call=(operation,args={})=>invoke('research_json',{request_json:JSON.stringify({operation,arguments:args})});
 const q={...base,scenarios:[{...scenario,review_cost:2}]};
 assert.deepEqual(call('run_experiment',q),invoke('run_experiment',q));
 const schema=call('schema').operations.run_experiment.input_schema;
 assert.equal(schema.properties.scenarios.items.properties.review_cost.type,'number');
 assert.equal(schema.properties.branches.maximum,24);
 assert.throws(()=>call('run_experiment',{...q,scenarios:[{...scenario,unknown:1}]}));
 assert.throws(()=>call('research_json',{}));
 assert.throws(()=>invoke('research_json',{request_json:'not json'}),/valid JSON/);
 assert.throws(()=>call('run_experiment',{...q,runs:24,branches:24,checkpoints:[0,1]}),/simulations/);
});

test('larger project and configurable expenditure limit retain completed accounting',()=>{
 const a=invoke('run_experiment',{...base,size:5000,runs:1,expenditure_multiplier:20,scenarios:[{...scenario,review_required:false}]});
 const row=a.results[0].rows[0];assert.equal(row.complete,true);assert.equal(row.expenditure_limit,100000);assert.equal(a.playground_url,null);
});
test('censored rows preserve partial expenditure, scope, investment and examination accounting',()=>{
 const q={...base,runs:1,expenditure_multiplier:1,environment:{...base.environment,CI0:.1,CF0:.1},scenarios:[{...scenario,review_cost:5}]};
 const a=invoke('run_experiment',q),r=a.results[0].rows[0];assert.equal(r.complete,false);assert.equal(r.reason,'resource limit');assert.ok(r.effort<=r.expenditure_limit);assert.ok(Number.isFinite(r.investment)&&Number.isFinite(r.scope));assert.equal(r.qa_bugs,null);
 assert.ok(Math.abs(r.effort-r.build-r.detect_I-r.detect_F-r.resolution-r.review_effort)<1e-6);
 assert.ok(Math.abs(r.detect_I-r.examination_existing_what-r.examination_existing_how)<1e-6);
 assert.ok(Math.abs(r.detect_F-r.examination_future_what-r.examination_future_how)<1e-6);
 assert.equal(a.results[0].metrics.effort,null);
 const t=invoke('inspect_trajectory',{...base,expenditure_multiplier:1,environment:q.environment,scenario:q.scenarios[0]});assert.equal(t.complete,false);assert.ok(Number.isFinite(t.result.effort));
});
test('confidence channel accounting reconciles for completed run',()=>{
 const a=invoke('run_experiment',{...base,runs:1,environment:{...base.environment,CI0:.6,CF0:.6},scenarios:[scenario]});
 const r=a.results[0].rows[0];assert.equal(r.complete,true);assert.ok(r.detect_I+r.detect_F>0);
 assert.ok(Math.abs(r.detect_I-r.examination_existing_what-r.examination_existing_how)<1e-6);
 assert.ok(Math.abs(r.detect_F-r.examination_future_what-r.examination_future_how)<1e-6);
 assert.equal(r.questions_I,r.discoveries_existing_what+r.discoveries_existing_how+r.questions_B);
 assert.equal(r.questions_F,r.discoveries_future_what+r.discoveries_future_how);
});

test('complexity scales examination without reference normalization',()=>{
 assert.equal(complexityAdjustedSize(1000,1),1000);
 assert.equal(complexityAdjustedSize(1000,0),1);
 for(const c of [0,.25,.5,.75,1])assert.equal(complexityAdjustedSize(1,c),1);
 for(const size of [10,50,100,1000,5000]){assert.ok(complexityAdjustedSize(size,.25)<=complexityAdjustedSize(size,.5));assert.ok(complexityAdjustedSize(size,.5)<=complexityAdjustedSize(size,1));}
 assert.ok(Math.abs(complexityAdjustedSize(1000,.5)-Math.sqrt(1000))<1e-10);
 assert.ok(Number.isFinite(complexityAdjustedSize(0,.5)));
 assert.throws(()=>complexityAdjustedSize(100,1.1),/complexity/);
});
test('complexity is an environmental sweep and defaults preserve results',()=>{
 const q={...base,runs:1,environment:{...base.environment,CI0:.5,CF0:.5},scenarios:[scenario]};
 const a=invoke('run_experiment',q),b=invoke('run_experiment',{...q,environment:{...q.environment,requirements_complexity:.5}});
 assert.deepEqual(a.results[0].rows,b.results[0].rows);
 const g=invoke('sweep_parameters',{...base,runs:1,scenario,axes:[{parameter:'requirements_complexity',values:[0,.5,1]}]});
 assert.deepEqual(g.results.map(r=>r.config.requirements_complexity),[0,.5,1]);
 assert.throws(()=>invoke('run_experiment',{...q,environment:{requirements_complexity:1.1}}));
});

test('activity checkpoints without forecast branches preserve outcome and effort accounting',()=>{
 const q={...base,runs:1,environment:{...base.environment,CI0:.5,CF0:.5},scenarios:[scenario]};
 const plain=invoke('run_experiment',q).results[0].rows[0];
 const r=invoke('run_experiment',{...q,checkpoints:[0,1,5,10,15],branches:0}).results[0].rows[0];
 const {checkpoints,...rest}=r;assert.deepEqual(rest,plain);
 assert.equal(checkpoints[0].expenditure,0);assert.equal(checkpoints[0].build,0);
 assert.ok(checkpoints.length>1);assert.ok(!('forecasts' in r));
 for(let i=0;i<checkpoints.length;i++){
  const c=checkpoints[i];assert.ok(c.expenditure+1e-8>=c.checkpoint);
  assert.ok(Math.abs(c.expenditure-c.build-c.detect_I-c.detect_F-c.resolution-c.review_effort)<1e-6);
  if(i)assert.ok(c.build>=checkpoints[i-1].build&&c.expenditure>=checkpoints[i-1].expenditure);
  assert.ok(c.build<=r.build+1e-8);
 }
 const withForecast=invoke('run_experiment',{...q,checkpoints:[0,1,5,10,15],branches:1}).results[0].rows[0];
 assert.deepEqual(withForecast.checkpoints,checkpoints);
 assert.ok(withForecast.forecasts.length>0);
});
test('failed runs retain activity checkpoints',()=>{
 const r=invoke('run_experiment',{...base,runs:1,expenditure_multiplier:1,checkpoints:[0,1,2],environment:{...base.environment,CI0:.1,CF0:.1},scenarios:[{...scenario,review_cost:5}]}).results[0].rows[0];
 assert.equal(r.complete,false);assert.ok(r.checkpoints.length>0);
 assert.equal(r.checkpoints[0].checkpoint,0);assert.equal(r.checkpoints[0].build,0);
 for(const c of r.checkpoints)assert.ok(Math.abs(c.expenditure-c.build-c.detect_I-c.detect_F-c.resolution-c.review_effort)<1e-6);
});

test('UI-aligned MCP vocabulary maps identically to deprecated aliases',()=>{
 const old={name:'same',building_rate:2,building_confidence:.1,review_rate:7,review_cost:2,review_latency:1,resolution_rate:3,resolution_cost:.4,existing_cost:.5,future_cost:.6,existing_rate:60,future_rate:70,existing_priority:2};
 const modern={name:'same',building_effectiveness:2,learning_by_doing_probability:.1,code_review_effectiveness:legacyFeedbackEffectiveness(7),reviewer_effort_per_batch:2,review_waiting_time:1,resolution_effectiveness:3,resolution_fixed_cost:.4,existing_examination_fixed_cost:.5,future_examination_fixed_cost:.6,existing_examination_effectiveness:60,future_examination_effectiveness:70,existing_priority:2};
 const q={...base,runs:1,scenarios:[old,modern]};
 const [a,b]=invoke('run_experiment',q).results;assert.deepEqual(a.config,b.config);assert.deepEqual(a.rows,b.rows);
 assert.equal(b.config.kB,2);assert.equal(b.config.betaB,.1);assert.equal(b.config.kDB,legacyFeedbackEffectiveness(7));assert.equal(b.config.fDB,2);assert.equal(b.config.tDB,1);assert.equal(b.config.kR,3);assert.equal(b.config.fR,.4);assert.equal(b.config.thetaI,.5);
 assert.deepEqual(b.config.channels.map(c=>[c.cost,c.rate]),[[.5,60],[.6,70],[.5,60],[.6,70]]);
 assert.throws(()=>invoke('run_experiment',{...q,scenarios:[{...modern,building_rate:3}]}),/Conflicting values/);
 const grid=invoke('sweep_parameters',{...base,runs:1,scenario:old,axes:[{parameter:'building_effectiveness',values:[1,2]}]});
 assert.deepEqual(grid.results.map(r=>r.config.kB),[1,2]);
 assert.throws(()=>invoke('sweep_parameters',{...base,runs:1,scenario:old,axes:[{parameter:'building_effectiveness',values:[1,2]},{parameter:'building_rate',values:[1,2]}]}),/distinct/);
 const desc=invoke('describe_model',{});assert.ok(desc.parameter_definitions.some(p=>p.name==='building_effectiveness'&&p.symbol==='kB'));
 const schema=invoke('research_json',{request_json:JSON.stringify({operation:'schema'})}).operations.run_experiment.input_schema.properties.scenarios.items.properties;
 assert.match(schema.building_effectiveness.description,/Building effectiveness/);assert.match(schema.building_rate.description,/Deprecated alias/);
});

test('requirements and code complexity independently govern examination and loss',()=>{
 const a=config({requirements_complexity:0,code_complexity:1}),b=config({requirements_complexity:1,code_complexity:0});
 for(const j of [0,1,2,3,4]){
  const isWhat=j===0||j===1;
  assert.equal(new DetectionChannel({configuration: resolveConfiguration(a).detection.channels[j],id: j,initial: {scope:0}}).questionComplexity,isWhat?0:1);
  const invalidatedWork=(configuration,channel,exposedWork,severity)=>
    createNeedFactory(configuration,0).restoreQuestions({snapshots: [{channel,severity,
      scopeCorrection:0,resolutionWork:0}]})[0].resolve({exposedWork,
      understoodScope:exposedWork}).implementationInvalidated;
  assert.equal(invalidatedWork(a,j,100,1),isWhat?1:100);
  assert.equal(invalidatedWork(b,j,100,1),isWhat?100:1);
  assert.equal(invalidatedWork(a,j,0,1),0);
  assert.ok(invalidatedWork(a,j,.5,1)<=.5);
 }
 assert.equal(createNeedFactory(config({requirements_complexity:.5}),0)
   .restoreQuestions({snapshots: [{channel:0,severity:1,scopeCorrection:0,resolutionWork:0}]})[0]
   .resolve({exposedWork:100,understoodScope:100}).implementationInvalidated,10);
 const q={...base,runs:1,scenario,axes:[{parameter:'requirements_complexity',values:[0,1]},{parameter:'code_complexity',values:[0,1]}]};
 const r=invoke('sweep_parameters',q);assert.equal(r.results.length,4);
 for(const x of r.results){assert.equal(x.config.requirements_complexity,x.parameters.requirements_complexity);assert.equal(x.config.code_complexity,x.parameters.code_complexity);}
 for(const env of [{logical_coupling:.5},{valuation_basis:'split'},{rI:[1,0,.2]},{invalidation_max:.1},{channels:[{invalidation:[1,0,.2]},{},{},{}]}])assert.throws(()=>invoke('run_experiment',{...base,runs:1,environment:env,scenarios:[scenario]}));
});

test('retired howShare is rejected by experiment and sweep schemas',()=>{assert.throws(()=>invoke('run_experiment',{...base,runs:1,environment:{...base.environment,howShare:.3},scenarios:[scenario]}));assert.throws(()=>invoke('sweep_parameters',{...base,runs:1,scenario,axes:[{parameter:'howShare',values:[.2,.8]}]}));});

test('retired resolution distributions are rejected',()=>{for(const environment of [{c_range:[1,2]},{c_range_B:[1,2]},{channels:[{resolution:[1,2]},{},{},{}]}])assert.throws(()=>invoke('run_experiment',{...base,runs:1,environment:{...base.environment,...environment},scenarios:[scenario]}));});

test('MCP review expense uses minimum and actual implementation need size',()=>{const p={...base,size:20,runs:1,environment:{...base.environment,requirements_complexity:0,code_complexity:0,CI0:1,CF0:1},scenarios:[{...scenario,review_latency:0,building_effectiveness:2,reviewer_effort_per_batch:.1,learning_by_doing_probability:0}]};const a=invoke('run_experiment',p).results[0];assert.equal(a.completed,1);assert.equal(a.config.fDB,.1);assert.ok(Math.abs(a.rows[0].review_effort-(.1*a.rows[0].reviewed_batches+1))<1e-8);});

test('unified decay is the only accepted decay parameter',()=>{const q={...base,runs:1,scenarios:[scenario]};for(const environment of [{decay_external_I:.01},{decay_internal_I:.01},{decay_external_F:.01},{decay_internal_F:.01},{channels:[{externalDecay:.01},{},{},{}]},{channels:[{internalDecay:.01},{},{},{}]}])assert.throws(()=>invoke('run_experiment',{...q,environment}));assert.throws(()=>invoke('run_experiment',{...q,scenarios:[{...scenario,future_decay_multiplier:0}]}));const g=invoke('sweep_parameters',{...base,runs:1,scenario,axes:[{parameter:'confidence_decay',values:[0,.05]}]});assert.deepEqual(g.results.map(r=>r.config.confidence_decay),[0,.05]);});

test('scope change magnitude is sweepable and retired distributions are rejected',()=>{const g=invoke('sweep_parameters',{...base,runs:1,scenario,axes:[{parameter:'scope_change_magnitude',values:[0,2]}]});assert.deepEqual(g.results.map(r=>r.config.scope_change_magnitude),[0,2]);for(const environment of [{nI:[[1,0]]},{nF:[[1,0]]},{nB:[[1,0]]},{channels:[{scope:[[1,0]]},{},{},{}]}])assert.throws(()=>invoke('run_experiment',{...base,environment,scenarios:[scenario]}));});

test('extended resource budget is preserved in a playground link',()=>{const a=invoke('create_playground_link',{...base,expenditure_multiplier:50,scenarios:[scenario]});assert.equal(JSON.parse(decodeURIComponent(new URL(a.playground_url).hash.slice(1))).expenditure_multiplier,50);});

test('examination policy is discoverable, sweepable and linked to the playground',()=>{
 const profile={...scenario,examination_trigger:'progress',examination_interval:50};
 const a=invoke('run_experiment',{...base,runs:1,scenarios:[profile]});
 assert.equal(a.results[0].config.examination_interval,50);
 assert.equal(a.results[0].config.examination_trigger,'progress');
 assert.equal(JSON.parse(decodeURIComponent(new URL(a.playground_url).hash.slice(1))).scenarios[0].strategy.examination_trigger,'progress');
 assert.ok(a.results[0].rows[0].scheduled_detections>=1);
 const g=invoke('sweep_parameters',{...base,runs:1,scenario:profile,axes:[{parameter:'examination_interval',values:[25,100]}]});
 assert.deepEqual(g.results.map(r=>r.config.examination_interval),[25,100]);
 const t=invoke('inspect_trajectory',{...base,scenario:profile});
 assert.ok(t.scheduled_detection_events.some(e=>e.action==='review'&&e.milestone===0));
 assert.equal(invoke('describe_model',{}).examination_policy.default,'economic');
 const schema=invoke('research_json',{request_json:JSON.stringify({operation:'schema',arguments:{}})}).operations.run_experiment.input_schema.properties.scenarios.items.properties;
 assert.deepEqual(schema.examination_trigger.enum,['economic','progress','time']);
 for(const invalid of [{examination_trigger:'time'},{examination_trigger:'progress',examination_interval:101},{examination_interval:10}])
 assert.throws(()=>invoke('run_experiment',{...base,runs:1,scenarios:[{...scenario,...invalid}]}),/examination interval/i);
});

test('scalar actual scope mode is exposed and the seeded world is removed',()=>{
 const profile={...scenario,world_model:'actual_scope'};
 const a=invoke('run_experiment',{...base,size:100,runs:2,scenarios:[profile,{...scenario,name:'Legacy',world_model:'legacy',action_dependent_decay:false,risk_transfer_on_build:false}]});
 assert.equal(a.results[0].config.world_model,'actual_scope');assert.ok(a.playground_url);
 assert.ok(a.results[0].rows.every(r=>r.initial_actual_scope===100&&Number.isFinite(r.actual_scope)));
 assert.equal(a.results[1].rows[0].actual_scope,null);
 assert.equal(invoke('describe_model',{}).world_model.default,'fixed_scope');
 assert.throws(()=>invoke('run_experiment',{...base,runs:1,scenarios:[{...scenario,world_model:'latent_scope'}]}));
 const s=invoke('research_json',{request_json:JSON.stringify({operation:'schema',arguments:{}})}).operations.run_experiment.input_schema.properties.scenarios.items.properties;
 assert.deepEqual(s.world_model.enum,['legacy','actual_scope','fixed_scope']);
});

test('action-dependent decay is enabled by default and mapped to the engine by the research API',()=>{
 const profile={...scenario,action_dependent_decay:true,world_model:'actual_scope',examination_trigger:'progress',examination_interval:25};
 const a=invoke('run_experiment',{...base,runs:1,environment:{...base.environment,confidence_decay:.025},scenarios:[profile,{...scenario,name:'Default'}]});
 assert.equal(a.results[0].config.action_dependent_decay,true);
 assert.equal(a.results[1].config.action_dependent_decay,true);
 assert.ok(a.playground_url);
 assert.ok(invoke('create_playground_link',{...base,scenarios:[{...scenario,action_dependent_decay:true}]}).playground_url);
 assert.equal(invoke('describe_model',{}).action_dependent_decay.default,true);
 const s=invoke('research_json',{request_json:JSON.stringify({operation:'schema',arguments:{}})}).operations.run_experiment.input_schema.properties.scenarios.items.properties;
 assert.equal(s.action_dependent_decay.type,'boolean');
});

test('build risk transfer is enabled by default and independently selectable on research scenarios',()=>{
 const profile={...scenario,risk_transfer_on_build:true,action_dependent_decay:true,world_model:'actual_scope'};
 const a=invoke('run_experiment',{...base,runs:1,scenarios:[profile,{...scenario,name:'Default'}]});
 assert.equal(a.results[0].config.risk_transfer_on_build,true);
 assert.equal(a.results[0].config.action_dependent_decay,true);
 assert.equal(a.results[1].config.risk_transfer_on_build,true);
 assert.ok(invoke('create_playground_link',{...base,scenarios:[{...scenario,risk_transfer_on_build:true}]}).playground_url);
 assert.equal(invoke('describe_model',{}).risk_transfer_on_build.default,true);
 const s=invoke('research_json',{request_json:JSON.stringify({operation:'schema',arguments:{}})}).operations.run_experiment.input_schema.properties.scenarios.items.properties;
 assert.equal(s.risk_transfer_on_build.type,'boolean');
});

test('strict release is default for every research strategy; an explicit permissive release survives preset application',()=>{
 const scenarios=['Balanced','Waterfall','Agile'].map(strategy=>({name:strategy,strategy}));
 const d=invoke('describe_model',{});assert.equal(d.environment_defaults.release_rule,'strict');
 const defaults=invoke('run_experiment',{...base,runs:1,scenarios});assert.ok(defaults.results.every(r=>r.config.release_rule==='strict'));
 for(const release_rule of ['strict','permissive']){
  const x=invoke('run_experiment',{...base,runs:1,environment:{release_rule},scenarios});
  for(const r of x.results)assert.equal(r.config.release_rule,release_rule);
  const y=invoke('create_playground_link',{...base,environment:{release_rule},scenarios});
  const job=JSON.parse(decodeURIComponent(new URL(y.playground_url).hash.slice(1)));
  assert.equal(job.environment.release_rule,release_rule);
  for(const s of job.scenarios)assert.equal(s.process.release_rule,release_rule);
 }
});

test('default research world fixes true scope and reports delivery completeness',()=>{
 const a=invoke('run_experiment',{...base,size:200,runs:2,environment:{initial_understood_scope:170},scenarios:[scenario]});
 assert.equal(a.results[0].config.world_model,'fixed_scope');
 for(const r of a.results[0].rows){assert.equal(r.actual_scope,200);assert.ok(r.initial_understood_scope===170);assert.ok(Math.abs(r.actual_useful_work+r.actual_remaining_work-200)<1e-8);}
});

