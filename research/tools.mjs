import {simulate} from '../dist/model.js';
import {defaultEnvironment, newScenario, scenarioConfig, capabilityPresets, strategies} from '../dist/ui/configuration.js';
import {activityTrace,bucketActivity,activities} from '../dist/ui/activity.js';
import {z} from 'zod';
const version='0.16.0', revision='3a94090ea475acf3425015877b136e0ad415bfbd', baseUrl='http://dev-model-dward.s3-website-us-east-1.amazonaws.com';
const finite=(min,max)=>z.number().finite().min(min).max(max);
const priority=finite(.01,10);
const scope=z.array(z.tuple([finite(0,1),finite(-500,500)])).min(1).max(32).refine(a=>Math.abs(a.reduce((s,v)=>s+v[0],0)-1)<1e-8,'probabilities must sum to one');
const invalidation=z.tuple([finite(0,1),finite(0,1),finite(0,1)]).refine(a=>a[1]<=a[2],'invalid range');
const resolution=z.tuple([finite(0,100),finite(0,100)]).refine(a=>a[0]<=a[1],'invalid range');
const channelEnvironment=z.object({scope:scope.optional(),invalidation:invalidation.optional(),resolution:resolution.optional(),externalDecay:finite(0,.1).optional(),internalDecay:finite(0,.1).optional()}).strict();
const channelCapability=z.object({cost:finite(0,100).optional(),rate:finite(.01,1000).optional()}).strict();
const envSchema=z.object({CG:finite(.5,.95).optional(),density:finite(0,.08).optional(),story_size:finite(1,100).optional(),build_variability:finite(0,.5).optional(),decay_external_I:finite(0,.05).optional(),decay_external_F:finite(0,.05).optional(),decay_internal_I:finite(0,.005).optional(),decay_internal_F:finite(0,.005).optional(),invalidation_max:finite(0,.3).optional(),I0:finite(0,500).optional(),CI0:finite(.000001,1).nullable().optional(),CF0:finite(.000001,1).nullable().optional(),tG:finite(0,10000).nullable().optional(),howShare:finite(0,1).optional(),nI:scope.optional(),nF:scope.optional(),nB:scope.optional(),rI:invalidation.optional(),rF:invalidation.optional(),rB:invalidation.optional(),c_range:resolution.optional(),c_range_B:resolution.optional(),release_rule:z.enum(['strict','permissive']).optional(),valuation_basis:z.enum(['W','T','split']).optional(),channels:z.array(channelEnvironment).length(4).optional()}).strict();
const scenarioSchema=z.object({name:z.string().min(1).max(80),capability:z.enum(['Traditional','Waterfall','Agile','CA']).default('Traditional'),strategy:z.enum(['Balanced','Waterfall','Agile']).default('Balanced'),existing_priority:priority.optional(),future_priority:priority.optional(),resolution_priority:priority.optional(),review_latency:finite(0,10).optional(),existing_cost:finite(0,32).optional(),future_cost:finite(0,32).optional(),existing_rate:finite(10,200).optional(),future_rate:finite(10,200).optional(),future_decay_multiplier:finite(0,2).optional(),building_rate:finite(.5,5).optional(),review_required:z.boolean().optional(),review_cost:finite(.001,100).optional(),review_rate:finite(0,1000).optional(),resolution_cost:finite(0,100).optional(),resolution_rate:finite(.01,1000).optional(),building_confidence:finite(0,1).optional(),decision_policy:z.enum(['legacy','efficiency','net_value','exposure','resolution_first','consequence_first']).optional(),channels:z.array(channelCapability).length(4).optional()}).strict();
const common={size:z.number().int().min(10).max(500).default(200),people:z.number().int().min(2).max(30).default(5),seed:z.number().int().min(0).max(1e9).default(83000),runs:z.number().int().min(1).max(24).default(4),environment:envSchema.default({})};
const metric=z.enum(['days','effort','rework','qa_repair']);
const axis=z.object({parameter:z.enum(['existing_priority','future_priority','resolution_priority','review_latency','existing_cost','future_cost','existing_rate','future_rate','future_decay_multiplier','building_rate','review_cost','review_rate','resolution_cost','resolution_rate','building_confidence','people']),values:z.array(z.number().finite()).min(2).max(8)}).strict();
const limits={max_simulations:96,max_size:500,max_runs_per_configuration:24,max_grid_cells:32,max_elapsed_ms_between_simulations:15000};
function prepare(x,scenarios){
 const env=defaultEnvironment();const {invalidation_max,...rest}=x.environment;Object.assign(env,rest);if(env.I0>x.size)throw Error('Initial investment exceeds initial scope');
 if(invalidation_max!==undefined){if(rest.rI||rest.rF)throw Error('Use either invalidation_max or explicit rI/rF');env.rI=[env.rI[0],0,invalidation_max];env.rF=[env.rF[0],0,invalidation_max];}
 const ss=scenarios.map(input=>{const s=scenarioSchema.parse(input),out=newScenario(s.name,s.strategy,s.capability),c=out.capabilities;
 for(const [key,k] of [['existing_priority','thetaI'],['future_priority','thetaF'],['resolution_priority','thetaR']])if(s[key]!==undefined)out.strategy[k]=1/s[key];
 for(const [key,k] of [['review_latency','tDB'],['future_decay_multiplier','futureDecayScale'],['building_rate','kB'],['review_required','reviewRequired'],['review_cost','fDB'],['review_rate','kDB'],['resolution_cost','fR'],['resolution_rate','kR'],['building_confidence','betaB']])if(s[key]!==undefined)c[k]=s[key];
 c.channels.forEach((ch,i)=>{const k=i%2?'future':'existing';if(s[k+'_cost']!==undefined)ch.cost=s[k+'_cost'];if(s[k+'_rate']!==undefined)ch.rate=s[k+'_rate'];});
 if(s.decision_policy!==undefined)out.strategy.decision_policy=s.decision_policy;
 if(s.channels)c.channels=c.channels.map((ch,i)=>({...ch,...s.channels[i]}));
 return out;});
 return {size:x.size,people:x.people,seed:x.seed,runs:x.runs,environment:env,scenarios:ss,checkpoint:100,branches:0,deadline:30,forecastInterval:1};
}
const metadata=()=>({model_version:version,model_revision:revision,units:{effort:'person-days',days:'elapsed days',rework:'investment units invalidated',qa_repair:'release audit of remaining building requirements'},limitations:['Illustrative, uncalibrated stochastic model.','Means and percentiles are conditional on delivery.','Rework is invalidated investment, not necessarily corrected effort.','QA repair is not full lifecycle liability.','Experimental latent initial scope is not included.']});
const link=j=>baseUrl+'/#'+encodeURIComponent(JSON.stringify(j));
const stats=values=>{const a=values.filter(Number.isFinite).sort((a,b)=>a-b);if(!a.length)return null;const q=p=>a[Math.max(0,Math.ceil(p*a.length)-1)];return {n:a.length,mean:a.reduce((s,v)=>s+v,0)/a.length,p10:q(.1),median:q(.5),p90:q(.9)};};
const keys=['days','effort','rework','qa_repair','build','detect_I','detect_F','resolution','review_effort','idle_days','CI','CF','CIwhat','CIhow','CFwhat','CFhow','mean_CI','mean_CF','gap_I','gap_F','questions_I','questions_F','questions_B','reviewed_batches','peak_pending','mean_pending','pending_investment','newwork','stories_completed','stories_cancelled','stories_added','building_units','first_build','first_CF'];
function evaluate(job,s,budget){
 const p=scenarioConfig(job,s),rows=[];
 for(let i=0;i<job.runs;i++){
  if(Date.now()>budget.until||budget.used>=limits.max_simulations)break;
  budget.used++;const seed=job.seed+i;
  try{const r=simulate(p,seed);rows.push({seed,complete:true,...Object.fromEntries(keys.map(k=>[k,Number.isFinite(r[k])?r[k]:null]))});}
  catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;rows.push({seed,complete:false,reason:e.message});}
 }
 const ok=rows.filter(r=>r.complete);
 return {name:s.name,config:p,scenario:s,requested:job.runs,attempted:rows.length,completed:ok.length,completion_rate:rows.length?ok.length/rows.length:null,metrics:Object.fromEntries(keys.map(k=>[k,stats(ok.map(r=>r[k]))])),rows};
}
const clock=()=>({used:0,until:Date.now()+limits.max_elapsed_ms_between_simulations});
function execute(x){const job=prepare(x,x.scenarios);if(job.runs*job.scenarios.length>limits.max_simulations)throw Error('Too many simulations; split into smaller matched-seed batches.');const b=clock(),results=job.scenarios.map(s=>evaluate(job,s,b));return {...metadata(),job,playground_url:link(job),results,truncated:b.used<job.runs*job.scenarios.length};}
function grid(x){
 const axes=x.axes;if(new Set(axes.map(a=>a.parameter)).size!==axes.length)throw Error('Axes must be distinct');
 let cells=[{}];for(const a of axes)cells=cells.flatMap(c=>a.values.map(v=>({...c,[a.parameter]:v})));
 if(cells.length>limits.max_grid_cells||cells.length*x.runs>limits.max_simulations)throw Error('Grid exceeds compute budget; reduce cells or runs.');
 // Validate every cell before spending compute.
 const jobs=cells.map(c=>{const {people,...overrides}=c;const input={...x,people:people??x.people};z.number().int().min(2).max(30).parse(input.people);return prepare(input,[{...x.scenario,...overrides}]);});
 const b=clock(),results=jobs.map((j,i)=>({parameters:cells[i],people:j.people,...evaluate(j,j.scenarios[0],b)}));
 return {...metadata(),axes,environment:x.environment,base_scenario:x.scenario,size:x.size,people:x.people,seed:x.seed,runs:x.runs,results,truncated:b.used<cells.length*x.runs};
}
const define=(description,schema,run)=>({description,schema,run});
export const tools={
 describe_model:define('Describe model, defaults, supported parameters and limits. Read this before designing an experiment.',z.object({}).strict(),()=>({...metadata(),limits,environment_defaults:defaultEnvironment(),capability_presets:capabilityPresets,strategy_presets:strategies,priority_convention:'Higher priority means greater willingness to spend effort; theta=1/priority.',comparison_guidance:'Use identical environments and seeds; compare completion rates first. Validate screening winners on fresh seeds.',schema_guidance:'Scenario fields override capability and strategy presets. Costs/rates apply to both what/how within existing or future unless overridden by channels. Channel order: existing what, future what, existing how, future how. Environment channels override distributions and decay; scenario channels override cost and rate. For same future decay set multiplier 1 in all scenarios.'})),
 run_experiment:define('Compare up to six scenarios on matched seeds. Returns per-seed results, conditional metrics, failures and a reproducible playground link.',z.object({...common,scenarios:z.array(scenarioSchema).min(1).max(6)}).strict(),execute),
 sweep_parameters:define('Evaluate a one- or two-dimensional grid of supported parameters. Suitable for sensitivity charts and heatmaps.',z.object({...common,scenario:scenarioSchema,axes:z.array(axis).min(1).max(2)}).strict(),grid),
 optimize_strategy:define('Screen a bounded priority/parameter grid, rank fully completed configurations by a chosen metric; optionally constrain mean delivery days. Not a global optimum; validate with fresh seeds.',z.object({...common,scenario:scenarioSchema,axes:z.array(axis).min(1).max(2),objective:metric,max_mean_days:finite(1,1e5).optional()}).strict(),x=>{const g=grid(x),ranked=g.results.filter(r=>r.attempted===x.runs&&r.completed===x.runs&&r.metrics[x.objective]&&(x.max_mean_days===undefined||r.metrics.days.mean<=x.max_mean_days)).sort((a,b)=>a.metrics[x.objective].mean-b.metrics[x.objective].mean);return {...g,objective:x.objective,max_mean_days:x.max_mean_days??null,ranking:ranked.map(r=>({parameters:r.parameters,mean:r.metrics[x.objective].mean})),best:ranked.length?{parameters:ranked[0].parameters,playground_url:link(prepare({...x,people:ranked[0].people},[{...x.scenario,...Object.fromEntries(Object.entries(ranked[0].parameters).filter(([k])=>k!=='people'))}]))}:null};}),
 inspect_trajectory:define('Inspect one seed for one scenario. Returns bounded time buckets of activity and sampled confidence/investment, including incomplete runs.',z.object({...common,scenario:scenarioSchema,buckets:z.number().int().min(5).max(100).default(40)}).strict(),x=>{const j=prepare(x,[x.scenario]),p=scenarioConfig(j,j.scenarios[0]),t=activityTrace(p.R),events=[];let complete=false,result=null,reason=null;try{const r=simulate(p,x.seed,{onEvent:e=>{t.observe(e);events.push(e);}});complete=true;result=Object.fromEntries(keys.map(k=>[k,r[k]??null]));}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}const a=t.finish(complete),b=bucketActivity([a],Math.max(a.end,1e-9),x.buckets);let i=0;const samples=b.map((v,k)=>{const day=(k+1)*a.end/x.buckets;while(i+1<events.length&&Number(events[i+1].day??events[i+1].E/p.R)<=day)i++;const e=events[i];return {day,activity:Object.fromEntries(activities.map((n,j)=>[n,v[j]])),state:e&&Number(e.day??e.E/p.R)<=day?e:null};});return {...metadata(),seed:x.seed,config:p,complete,reason,result,samples,playground_url:link(j)};}),
 create_playground_link:define('Create a shareable playground URL using the same configuration mapping as experiments; does not run simulations.',z.object({...common,scenarios:z.array(scenarioSchema).min(1).max(6)}).strict(),x=>{const job=prepare(x,x.scenarios);return {...metadata(),job,playground_url:link(job)};})
};
export function invoke(name,args){if(!Object.hasOwn(tools,name))throw Error('Unknown research tool');const t=tools[name];return t.run(t.schema.parse(args));}
