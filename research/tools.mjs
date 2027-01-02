import {simulate,legacyFeedbackEffectiveness} from '../dist/model.js';
import {readFileSync} from 'node:fs';
import {defaultEnvironment, newScenario, scenarioConfig, capabilityPresets, strategies} from '../dist/ui/configuration.js';
import {activityTrace,bucketActivity,activities} from '../dist/ui/activity.js';
import {z} from 'zod';
import {researchParameterDefinitions,priorityDefinitions,examinationLabels,parameterGroups,complexityLabels} from '../dist/ui/parameter-definitions.js';
import {priorityToSensitivity} from '../dist/ui/configuration.js';
// The research API retains its published names; the simulator does not.
const legacyMetricNames={
  buildingEffort:'build',
  resolutionEffort:'resolution',
  invalidatedWork:'rework',
  existingConfidence:'CI',
  futureConfidence:'CF',
  existingWhatConfidence:'CIwhat',
  existingHowConfidence:'CIhow',
  futureWhatConfidence:'CFwhat',
  futureHowConfidence:'CFhow',
  existingDetectionEffort:'detect_I',
  futureDetectionEffort:'detect_F',
  firstBuildEffort:'first_build',
  futureConfidenceAtFirstBuild:'first_CF',
  existingQuestions:'questions_I',
  futureQuestions:'questions_F',
  codeReviewQuestions:'questions_B',
  meanExistingConfidence:'mean_CI',
  meanFutureConfidence:'mean_CF',
  existingConfidenceGap:'gap_I',
  futureConfidenceGap:'gap_F',
  resolvedStories:'story_resolutions',
  storiesCompleted:'stories_completed',
  storiesCancelled:'stories_cancelled',
  storiesAdded:'stories_added',
  builtUnits:'building_units',
  scopeCorrection:'newwork',
  meanDays:'mean_days',
  lowerDays:'lo_days',
  upperDays:'hi_days',
  reviewEffort:'review_effort',
  actualScope:'actual_scope',
  actualRemainingWork:'actual_remaining_work',
  meanEffort:'mean',
  lowerEffort:'lo',
  upperEffort:'hi',
  completionFraction:'completion',
};
function legacyMetrics(record){
  const names=record.action
      ? {...legacyMetricNames,acceptedWork:'I',pendingWork:'P',expenditure:'E',understoodScope:'T'}
      : {...legacyMetricNames,acceptedWork:'investment',understoodScope:'scope',pendingWork:'pending'};
  return Object.fromEntries(Object.entries(record).map(([name,value])=>
    [names[name]??name,value]));
}
function legacyResult(result){
  return {
    days: result.days,
    effort: result.expenditure.total,
    expenditure_limit: result.expenditure.limit,
    build: result.expenditure.building,
    resolution: result.expenditure.resolution,
    detect_I: result.expenditure.existingDetection,
    detect_F: result.expenditure.futureDetection,
    examination_existing_what: result.expenditure.existingWhatDetection,
    examination_future_what: result.expenditure.futureWhatDetection,
    examination_existing_how: result.expenditure.existingHowDetection,
    examination_future_how: result.expenditure.futureHowDetection,
    first_build: result.expenditure.beforeFirstBuild,
    delivery_plus_remaining_build_effort: result.expenditure.includingRemainingBuild,
    investment: result.implementation.acceptedWork,
    scope: result.implementation.understoodScope,
    rework: result.implementation.invalidatedWork,
    newwork: result.implementation.scopeCorrection,
    building_units: result.implementation.builtUnits,
    stories_completed: result.implementation.storiesCompleted,
    stories_cancelled: result.implementation.storiesCancelled,
    stories_added: result.implementation.storiesAdded,
    story_resolutions: result.implementation.resolvedStories,
    initial_understood_scope: result.implementation.initialUnderstoodScope,
    actual_scope: result.implementation.actual?.scope,
    actual_remaining_work: result.implementation.actual?.remainingWork,
    initial_actual_scope: result.implementation.actual?.initialScope,
    initial_actual_remaining_work: result.implementation.actual?.initialRemainingWork,
    actual_useful_work: result.implementation.actual?.usefulWork,
    actual_unnecessary_work: result.implementation.actual?.unnecessaryWork,
    total_building_waste_units: result.implementation.actual?.wasteUnits,
    actual_completion_fraction: result.implementation.actual?.completionFraction,
    CI: result.confidence.existing,
    CF: result.confidence.future,
    CIwhat: result.confidence.existingWhat,
    CIhow: result.confidence.existingHow,
    CFwhat: result.confidence.futureWhat,
    CFhow: result.confidence.futureHow,
    mean_CI: result.confidence.meanExisting,
    mean_CF: result.confidence.meanFuture,
    gap_I: result.confidence.existingGap,
    gap_F: result.confidence.futureGap,
    first_CF: result.confidence.futureBeforeFirstBuild,
    alignment_needs_identified: result.alignmentNeeds.identified,
    alignment_needs_open: result.alignmentNeeds.open,
    implementation_needs_identified: result.alignmentNeeds.implementationIdentified,
    implementation_needs_open: result.alignmentNeeds.implementationOpen,
    open_questions: result.alignmentNeeds.openQuestions,
    questions_I: result.alignmentNeeds.existingQuestions,
    questions_F: result.alignmentNeeds.futureQuestions,
    questions_B: result.alignmentNeeds.codeReviewQuestions,
    discoveries_existing_what: result.alignmentNeeds.existingWhat,
    discoveries_future_what: result.alignmentNeeds.futureWhat,
    discoveries_existing_how: result.alignmentNeeds.existingHow,
    discoveries_future_how: result.alignmentNeeds.futureHow,
    review_effort: result.reviews?.effort,
    idle_days: result.reviews?.idleDays,
    reviewed_batches: result.reviews?.batches,
    peak_pending: result.reviews?.peakPending,
    mean_pending: result.reviews?.meanPending,
    pending_investment: result.reviews?.pendingWork,
    known_U: result.audit?.knownConsequenceProbability,
    latent_questions: result.audit?.latentQuestions,
    qa_build_effort: result.audit?.repairEffort,
    first_implementation_effort: result.release?.implementationEffort,
    first_implementation_day: result.release?.implementationDay,
    first_implementation_CI: result.release?.existingConfidenceAtImplementation,
    first_implementation_CF: result.release?.futureConfidenceAtImplementation,
    release_panic_effort: result.release?.panicEffort,
    release_panic_pct: result.release?.panicPercentage,
    release_panic_days: result.release?.panicDays,
    scheduled_detections: result.timing?.scheduledDetections,
    known_bugs: result.audit?.known.bugs,
    known_changes: result.audit?.known.changes,
    known_invalidated: result.audit?.known.invalidatedWork,
    known_scope_added: result.audit?.known.scopeAdded,
    known_scope_removed: result.audit?.known.scopeRemoved,
    known_repair: result.audit?.known.repair,
    known_surplus: result.audit?.known.surplus,
    latent_bugs: result.audit?.latent.bugs,
    latent_changes: result.audit?.latent.changes,
    latent_invalidated: result.audit?.latent.invalidatedWork,
    latent_scope_added: result.audit?.latent.scopeAdded,
    latent_scope_removed: result.audit?.latent.scopeRemoved,
    latent_repair: result.audit?.latent.repair,
    latent_surplus: result.audit?.latent.surplus,
    qa_bugs: result.audit?.combined.bugs,
    qa_changes: result.audit?.combined.changes,
    qa_invalidated: result.audit?.combined.invalidatedWork,
    qa_scope_added: result.audit?.combined.scopeAdded,
    qa_scope_removed: result.audit?.combined.scopeRemoved,
    qa_repair: result.audit?.combined.repair,
    qa_surplus: result.audit?.combined.surplus,
    ...(result.checkpoints?{checkpoints:result.checkpoints.map(checkpoint=>legacyMetrics(checkpoint))}:{}),
    forecasts:result.forecasts.map(legacyMetrics),
    ...(result.events?{events:result.events.map(event=>legacyMetrics(event))}:{}),
  };
}
function modelSnapshot(snapshot){
  const {I,T,H,E,known,gross,trial,pending,openPending,openOpportunities,
    elapsed,carried_rate,examination_policy_state,detection_schedule}=snapshot;
  return {
    acceptedWork:I,understoodScope:T,hiddenNeeds:H,expenditure:E,
    knownNeeds:known.map(([channel,resolutionWork,scopeCorrection,severity])=>
      ({channel,resolutionWork,scopeCorrection,severity})),
    totalBuiltUnits:gross,nextBuildUnit:trial,
    pendingReviews:pending.map(review=>({
      workUnits:review.amount,readyDay:review.ready,
      feedbackOpportunities:review.opportunities,
      requirementsComplexity:review.requirements_complexity,
      codeComplexity:review.code_complexity,
    })),
    unsubmittedWork:openPending,unsubmittedReviewOpportunities:openOpportunities,
    elapsedDays:elapsed,carriedBuildRate:carried_rate,
    examinationPolicyState:examination_policy_state,
    detectionSchedule:detection_schedule,
  };
}
function runResearchSimulation(configuration,seed,options){
  const {snapshot,onPartial,...rest}=options;
  return legacyResult(simulate(configuration,seed,{
    ...rest,
    ...(snapshot?{snapshot:modelSnapshot(snapshot)}:{}),
    ...(onPartial?{onPartial:(result,reason)=>onPartial(legacyResult(result),reason)}:{}),
  }));
}

const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const revision=process.env.MODEL_REVISION??version, baseUrl='http://dev-model-dward.s3-website-us-east-1.amazonaws.com';
const finite=(min,max)=>z.number().finite().min(min).max(max);
const priority=finite(.01,10);
const channelCapability=z.object({cost:finite(0,100).optional(),rate:finite(0,1).optional()}).strict();
const envSchema=z.object({CG:finite(.5,.95).optional(),requirements_complexity:finite(0,1).optional().describe(complexityLabels.requirements_complexity+': 0 local, 1 project-wide; governs what examination and affected work.'),code_complexity:finite(0,1).optional().describe(complexityLabels.code_complexity+': 0 local, 1 project-wide; governs how examination and affected work.'),density:finite(0,10).optional().describe('Expected unknown questions per unit of confidence deficit. Default 1; zero eliminates unknown questions, not the confidence gap.'),build_variability:finite(0,.5).optional(),confidence_decay:finite(0,1).optional().describe('Combined confidence exponential decay per elapsed day for a ten-person reference team; effective rate scales with the square root of team size relative to ten people, equally for existing and future work.'),I0:finite(0,5000).optional(),CI0:finite(.000001,1).nullable().optional(),CF0:finite(.000001,1).nullable().optional(),tG:finite(0,10000).nullable().optional(),scope_change_magnitude:finite(0,10).optional(),initial_understood_scope:finite(0,10000).optional().describe('Optional starting team estimate; actual project scope is size in fixed_scope mode').describe('Multiplier on the magnitude of discovered scope changes; 1 is normal and 0 disables scope changes.'),release_rule:z.enum(['strict','permissive']).optional().describe('Default strict: resolve every known uncertainty before delivery; permissive allows economically deferred uncertainty.')}).strict();
const legacyScenarioSchema=z.object({name:z.string().min(1).max(80),capability:z.enum(['Traditional','Waterfall','Agile','CA']).default('Traditional'),strategy:z.enum(['Balanced','Waterfall','Agile']).default('Balanced'),existing_priority:priority.optional(),future_priority:priority.optional(),existing_what_priority:priority.optional().describe('Priority for detecting whether existing work meets the requirements; overrides existing_priority.'),future_what_priority:priority.optional().describe('Priority for detecting whether planned requirements are correct; overrides future_priority.'),existing_how_priority:priority.optional().describe('Priority for detecting technical problems in existing work; overrides existing_priority.'),future_how_priority:priority.optional().describe('Priority for detecting problems in planned implementation or design; overrides future_priority.'),resolution_priority:priority.optional(),review_latency:finite(0,10).optional(),existing_cost:finite(0,32).optional(),future_cost:finite(0,32).optional(),existing_rate:finite(0,1).optional(),future_rate:finite(0,1).optional(),building_rate:finite(.5,5).optional(),review_required:z.boolean().optional(),review_cost:finite(.001,100).optional(),review_rate:finite(0,1000).optional(),resolution_cost:finite(0,100).optional(),resolution_rate:finite(0,1).optional(),building_confidence:finite(0,1).optional(),risk_transfer_on_build:z.boolean().optional().describe('Transfer future what/how hazard into existing what/how in proportion to remaining work built; default true.'),action_dependent_decay:z.boolean().optional().describe('Extra existing-what confidence decay during building and resolution, proportional to lack of future-what confidence; default true.'),world_model:z.enum(['legacy','actual_scope','fixed_scope']).optional().describe('Fixed true scope; resolving discovered corrections updates the team estimate and may invalidate work. actual_scope is an alias for fixed_scope; legacy allows true scope changes.'),examination_trigger:z.enum(['economic','progress','time']).optional().describe('Deliberate examination scheduling; economic is the default; progress and time increase discovery valuation at each channel’s due milestone; sessions compete with other investments and ordinary priorities still apply. The legacy strategy field controls priorities, not the cadence.'),examination_interval:finite(.01,50000).optional().describe('Percent of current known scope (progress; max 100) or elapsed days (time). Required for scheduled triggers.'),decision_policy:z.enum(['legacy','net_value']).optional(),channels:z.array(channelCapability).length(4).optional()}).strict();
const definitions=researchParameterDefinitions;
const aliases=Object.fromEntries(definitions.map(p=>[p.legacy,p.name]));
const scenarioSchema=legacyScenarioSchema.extend(Object.fromEntries(definitions.flatMap(p=>[[p.name,(p.legacy==='review_rate'?finite(0,1-Number.EPSILON).optional():legacyScenarioSchema.shape[p.legacy]).describe(p.label+': '+p.description+' Model: '+p.symbol)],[p.legacy,legacyScenarioSchema.shape[p.legacy].describe(p.legacy==='review_rate'?'Deprecated legacy acquisition coefficient; converted to fractional code_review_effectiveness.':'Deprecated alias for '+p.name)]])));
function normalizeScenario(input){const s={...input};for(const p of definitions){if(s[p.legacy]!==undefined){const value=p.legacy==='review_rate'?legacyFeedbackEffectiveness(s[p.legacy]):s[p.legacy];if(s[p.name]!==undefined&&s[p.name]!==value)throw Error('Conflicting values for '+p.name+' and '+p.legacy);s[p.name]=value;delete s[p.legacy];}}return s;}
const snapshotSchema=z.object({I:finite(0,5000),T:finite(0,5000),H:z.array(finite(0,100)).length(5),E:finite(0,50000),elapsed:finite(0,50000).optional(),known:z.array(z.tuple([z.number().int().min(0).max(4),finite(0,5000),finite(-500,500),finite(0,1)])).max(1000).default([]),gross:finite(0,5000).default(0),trial:z.number().int().min(1).max(5001).default(1),pending:z.array(z.object({amount:finite(.000001,5000),ready:finite(0,50000),opportunities:finite(0,5000),requirements_complexity:finite(0,1).optional(),code_complexity:finite(0,1).optional()}).strict()).max(500).default([]),openPending:finite(0,5000).default(0),openOpportunities:finite(0,5000).default(0),carried_rate:finite(.000001,10).nullable().optional(),detection_schedule:z.object({'0':z.number().int().min(0),'1':z.number().int().min(0),'3':z.number().int().min(0),'4':z.number().int().min(0)}).strict().optional(),examination_policy_state:z.object({next:z.number().int().min(0).max(1e9),active:z.boolean(),reviewed:z.boolean().optional()}).strict().optional()}).strict().refine(s=>s.H[2]===0&&s.gross<=s.trial&&s.gross>=s.trial-1&&s.I+s.openPending+s.pending.reduce((n,p)=>n+p.amount,0)<=s.T+1e-8,'inconsistent snapshot');
const common={expenditure_multiplier:finite(1,50).default(10),size:z.number().int().min(10).max(5000).default(200),people:z.number().int().min(2).max(30).default(5),seed:z.number().int().min(0).max(1e9).default(83000),runs:z.number().int().min(1).max(24).default(4),environment:envSchema.default({}),checkpoints:z.array(finite(0,50000)).max(8).default([]),branches:z.number().int().min(0).max(24).default(0),deadline:finite(0,50000).default(30),snapshot:snapshotSchema.optional()};
const metric=z.enum(['days','effort','rework','qa_repair']);
const axis=z.object({parameter:z.enum(['size','CG','density','build_variability','requirements_complexity','code_complexity','confidence_decay','scope_change_magnitude','initial_understood_scope','I0','CI0','CF0','tG',...priorityDefinitions.map(p=>p.name),'review_latency','existing_cost','future_cost','existing_rate','future_rate','building_rate','review_cost','review_rate','resolution_cost','resolution_rate','building_confidence','people','examination_interval',...definitions.map(p=>p.name)]),values:z.array(z.number().finite()).min(2).max(8)}).strict();
const limits={max_simulations:96,max_size:5000,max_expenditure_multiplier:50,default_expenditure_multiplier:10,max_runs_per_configuration:24,max_grid_cells:32,max_elapsed_ms_between_simulations:15000};
function prepare(x,scenarios){
 const env=defaultEnvironment();Object.assign(env,x.environment);if(env.I0>x.size)throw Error('Initial investment exceeds initial scope');
 const ss=scenarios.map(input=>{const s=normalizeScenario(scenarioSchema.parse(input)),out=newScenario(s.name,s.strategy,s.capability),c=out.capabilities;
 for(const {name:key,symbol:k} of priorityDefinitions)if(s[key]!==undefined)out.strategy[k]=priorityToSensitivity(s[key]);
 for(const [key,k] of [['review_required','reviewRequired'],...definitions.filter(p=>!p.symbol.startsWith('channels')).map(p=>[p.name,p.symbol])])if(s[key]!==undefined)c[k]=s[key];
 c.channels.forEach((ch,i)=>{const k=i%2?'future':'existing';if(s[k+'_examination_fixed_cost']!==undefined)ch.cost=s[k+'_examination_fixed_cost'];if(s[k+'_examination_effectiveness']!==undefined)ch.rate=s[k+'_examination_effectiveness'];});
 if(x.environment.release_rule!==undefined)out.process={...out.process,release_rule:x.environment.release_rule};
 const trigger=s.examination_trigger??'economic', interval=s.examination_interval;
 if(trigger==='economic' ? interval!==undefined : interval===undefined||(trigger==='progress'&&interval>100))throw Error('Invalid examination interval for trigger');
 if(s.risk_transfer_on_build!==undefined)out.strategy.risk_transfer_on_build=s.risk_transfer_on_build;
 if(s.action_dependent_decay!==undefined)out.strategy.action_dependent_decay=s.action_dependent_decay;
 if(s.world_model!==undefined)out.strategy.world_model=s.world_model;
 if(s.examination_trigger!==undefined)out.strategy.examination_trigger=trigger;
 if(interval!==undefined)out.strategy.examination_interval=interval;
 if(s.decision_policy!==undefined)out.strategy.decision_policy=s.decision_policy;
 if(s.channels)c.channels=c.channels.map((ch,i)=>({...ch,...s.channels[i]}));
 return out;});
 return {expenditure_multiplier:x.expenditure_multiplier,size:x.size,people:x.people,seed:x.seed,runs:x.runs,environment:env,scenarios:ss,checkpoint:x.checkpoints[0]??100,branches:x.branches,deadline:x.deadline,forecastInterval:1,researchCheckpoints:[...new Set(x.checkpoints)].sort((a,b)=>a-b),...(x.snapshot?{researchSnapshot:x.snapshot}:{})};
}
const metadata=()=>({model_version:version,model_revision:revision,units:{effort:'person-days',days:'elapsed days',rework:'investment units invalidated',qa_repair:'release audit of remaining building requirements'},limitations:['Illustrative, uncalibrated stochastic model. Strict release is the v0.22 default; explicit permissive release remains supported.','v0.24+ economic examination compares expected remaining expenditure across repeated examination opportunities in the fixed-scope world. Scheduled progress/time milestones add the estimated project building effort to the value per expected discovery for each due channel; completing detection services that channel’s milestone. Scheduling does not mandate detection or prevent implementation. Legacy strategy labels set priorities rather than choosing a schedule; specify examination_trigger explicitly. The objective does not separately minimize release panic.','Means and percentiles are conditional on delivery.','Rework is invalidated investment, not necessarily corrected effort.','QA repair is not full lifecycle liability.','Reviewer effort per batch is now a minimum; actual review expenditure scales with batch size and both complexities. Resolution work is derived from complexity at discovery; v0.28 compares remaining expenditure from resolving a specific known need now versus at delivery using realized severity and scope correction. Economic timing predicts this rule from the existing consequence distribution. Initial uncertainty and decay use fixed equal what/how weights. v0.20 scales the unified decay rate linearly with team size, preserving ten-person trajectories; historical results at other team sizes may differ. The default fixed_scope world keeps the true work target constant. Discoveries correct the team estimate; the historical actual_scope world allows realized scope changes. Neither pre-generates undiscovered consequences. Default risk transfer moves undiscovered-problem risk between existing and future channels during building only, without changing ordinary decay. Default action-dependent decay adds existing-what hazard during building and resolution only; it does not change examination sizing. Fixed actual scope is not affected by discoveries; the terminal audit estimates remaining required building and invalid work. v0.17 changes invalidation semantics; pre-v0.17 snapshots and results are not comparable. Checkpoints report the first reached action boundary at or after requested expenditure; activity totals exclude any pre-snapshot effort.']});
// Arbitrary snapshots/checkpoint lists cannot be reproduced by the current playground.
const link=j=>j.researchSnapshot||j.branches||j.size>500?null:baseUrl+'/#'+encodeURIComponent(JSON.stringify(j));
const cost=j=>1+j.branches*j.researchCheckpoints.length;
function options(j,p){const s=j.researchSnapshot,budget=j.expenditure_multiplier*p.T0/p.kB;if(j.branches&&!j.researchCheckpoints.length)throw Error('Forecast branches require checkpoints');if(s){if(p.examination_trigger&&p.examination_trigger!=='economic'&&!s.examination_policy_state&&!s.detection_schedule)throw Error('Scheduled examination snapshot requires policy state');if((s.examination_policy_state||s.detection_schedule)&&(!p.examination_trigger||p.examination_trigger==='economic'))throw Error('Economic snapshot cannot have scheduled examination policy state');if(!p.reviewRequired&&(s.pending.length||s.openPending))throw Error('Pending review requires review gate');if(s.openPending>0)throw Error('External snapshots must be captured between implementation needs');if(s.E>budget)throw Error('Snapshot exceeds resource budget');}return {budget,checkpoints:j.researchCheckpoints,branches:j.branches,...(s?{snapshot:s}:{})};}
const forecastRows=r=>r.forecasts.map(f=>Object.fromEntries(Object.entries(f).map(([k,v])=>[k,Number.isFinite(v)?v:null])));
const stats=values=>{const a=values.filter(Number.isFinite).sort((a,b)=>a-b);if(!a.length)return null;const q=p=>a[Math.max(0,Math.ceil(p*a.length)-1)];return {n:a.length,mean:a.reduce((s,v)=>s+v,0)/a.length,p10:q(.1),median:q(.5),p90:q(.9)};};
const keys=['investment','scope','actual_scope','actual_remaining_work','initial_understood_scope','actual_useful_work','actual_unnecessary_work','total_building_waste_units','actual_completion_fraction','delivery_plus_remaining_build_effort','initial_actual_scope','initial_actual_remaining_work','expenditure_limit','examination_existing_what','examination_future_what','examination_existing_how','examination_future_how','discoveries_existing_what','discoveries_future_what','discoveries_existing_how','discoveries_future_how','open_questions','known_U','latent_questions','qa_bugs','qa_changes','qa_invalidated','qa_scope_added','qa_scope_removed','qa_surplus','qa_build_effort','days','effort','rework','qa_repair','build','detect_I','detect_F','resolution','review_effort','idle_days','CI','CF','CIwhat','CIhow','CFwhat','CFhow','mean_CI','mean_CF','gap_I','gap_F','questions_I','questions_F','questions_B','reviewed_batches','peak_pending','mean_pending','pending_investment','newwork','alignment_needs_identified','alignment_needs_open','implementation_needs_identified','implementation_needs_open','stories_completed','stories_cancelled','stories_added','building_units','scheduled_detections','first_build','first_CF','first_implementation_effort','first_implementation_day','first_implementation_CI','first_implementation_CF','release_panic_effort','release_panic_pct','release_panic_days'];
function evaluate(job,s,budget){
 const p=scenarioConfig(job,s),rows=[],opts=options(job,p);
 for(let i=0;i<job.runs;i++){
  if(Date.now()>budget.until||budget.used+cost(job)>limits.max_simulations)break;
  budget.used+=cost(job);const seed=job.seed+i;
  let partial;
  try{const r=runResearchSimulation(p,seed,{...opts,onPartial:r=>{partial=r;}});rows.push({seed,complete:true,...(job.researchCheckpoints.length?{checkpoints:r.checkpoints??[]} : {}),...(job.branches?{forecasts:forecastRows(r)}:{}),...Object.fromEntries(keys.map(k=>[k,Number.isFinite(r[k])?r[k]:null]))});}
  catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;rows.push({seed,complete:false,reason:e.message,...(partial?{...(job.researchCheckpoints.length?{checkpoints:partial.checkpoints??[]} : {}),...(job.branches?{forecasts:forecastRows(partial)}:{}),...Object.fromEntries(keys.map(k=>[k,Number.isFinite(partial[k])?partial[k]:null]))}:{})});}
 }
 const ok=rows.filter(r=>r.complete);
 return {name:s.name,config:p,scenario:s,requested:job.runs,attempted:rows.length,completed:ok.length,completion_rate:rows.length?ok.length/rows.length:null,metrics:Object.fromEntries(keys.map(k=>[k,stats(ok.map(r=>r[k]))])),rows};
}
const clock=()=>({used:0,until:Date.now()+limits.max_elapsed_ms_between_simulations});
function execute(x){const job=prepare(x,x.scenarios);if(job.runs*job.scenarios.length*cost(job)>limits.max_simulations)throw Error('Too many simulations; split into smaller matched-seed batches.');const b=clock(),results=job.scenarios.map(s=>evaluate(job,s,b));return {...metadata(),job,playground_url:link(job),results,truncated:results.some(r=>r.attempted<job.runs)};}
function cellInput(x,c){const {people,size,...rest}=c,environment={...x.environment},scenario=normalizeScenario(x.scenario);for(const [k,v] of Object.entries(rest)){if(k in envSchema.shape)environment[k]=v;else scenario[aliases[k]??k]=k==='review_rate'?legacyFeedbackEffectiveness(legacyScenarioSchema.shape.review_rate.parse(v)):v;}return {...x,people:z.number().int().min(2).max(30).parse(people??x.people),size:z.number().int().min(10).max(5000).parse(size??x.size),environment:envSchema.parse(environment),scenario:scenarioSchema.parse(scenario)};}
function grid(x){
 const axes=x.axes;if(new Set(axes.map(a=>aliases[a.parameter]??a.parameter)).size!==axes.length)throw Error('Axes must be distinct');
 let cells=[{}];for(const a of axes)cells=cells.flatMap(c=>a.values.map(v=>({...c,[a.parameter]:v})));
 if(cells.length>limits.max_grid_cells||cells.length*x.runs*(1+x.branches*x.checkpoints.length)>limits.max_simulations)throw Error('Grid exceeds compute budget; reduce cells or runs.');
 // Validate every cell before spending compute.
 const jobs=cells.map(c=>{const input=cellInput(x,c);return prepare(input,[input.scenario]);});
 const b=clock(),results=jobs.map((j,i)=>({parameters:cells[i],people:j.people,...evaluate(j,j.scenarios[0],b)}));
 return {...metadata(),axes,environment:x.environment,base_scenario:x.scenario,size:x.size,people:x.people,seed:x.seed,runs:x.runs,expenditure_multiplier:x.expenditure_multiplier,results,truncated:results.some(r=>r.attempted<x.runs)};
}
function describeSchema(s){const out=describeSchemaCore(s);return s.description?{...out,description:s.description}:out;}
function describeSchemaCore(s){
 const d=s._def,t=d.typeName;
 if(t==='ZodOptional')return {...describeSchema(d.innerType),optional:true};
 if(t==='ZodDefault')return {...describeSchema(d.innerType),optional:true,default:d.defaultValue()};
 if(t==='ZodNullable')return {...describeSchema(d.innerType),nullable:true};
 if(t==='ZodEffects')return {...describeSchema(d.schema),additional_validation:true};
 if(t==='ZodObject')return {type:'object',properties:Object.fromEntries(Object.entries(s.shape).map(([k,v])=>[k,describeSchema(v)])),required:Object.entries(s.shape).filter(([,v])=>!v.isOptional()).map(([k])=>k),additionalProperties:false};
 if(t==='ZodArray')return {type:'array',items:describeSchema(d.type),...(d.minLength?{minItems:d.minLength.value}:{}),...(d.maxLength?{maxItems:d.maxLength.value}:{}),...(d.exactLength?{minItems:d.exactLength.value,maxItems:d.exactLength.value}:{})};
 if(t==='ZodTuple')return {type:'array',items:d.items.map(describeSchema),minItems:d.items.length,maxItems:d.items.length};
 if(t==='ZodEnum')return {type:'string',enum:d.values};
 if(t==='ZodBoolean')return {type:'boolean'};
 if(t==='ZodNumber'||t==='ZodString'){const out={type:t==='ZodNumber'?'number':'string'};for(const c of d.checks??[]){if(c.kind==='int')out.type='integer';if(c.kind==='min')out[t==='ZodNumber'?'minimum':'minLength']=c.value;if(c.kind==='max')out[t==='ZodNumber'?'maximum':'maxLength']=c.value;}return out;}
 return {type:'unknown'};
}
const define=(description,schema,run)=>({description,schema,run});
export const tools={
 research_json:define('Stable research entry point. Set request_json to a JSON string with operation (describe_model, run_experiment, sweep_parameters, optimize_strategy, inspect_trajectory, create_playground_link, or schema) and arguments (object). Use operation schema with arguments {} to discover current argument schemas. All requests use the same validation and compute limits as typed tools.',z.object({request_json:z.string().min(2).max(24000)}).strict(),({request_json})=>{
  let parsed;try{parsed=JSON.parse(request_json);}catch{throw Error('request_json must contain valid JSON');}
  const envelope=z.object({operation:z.enum(['schema','describe_model','run_experiment','sweep_parameters','optimize_strategy','inspect_trajectory','create_playground_link']),arguments:z.record(z.unknown()).default({})}).strict().parse(parsed);
  if(envelope.operation==='schema'){
   z.object({}).strict().parse(envelope.arguments);
   return {...metadata(),limits,operations:Object.fromEntries(Object.entries(tools).filter(([name])=>name!=='research_json').map(([name,t])=>[name,{description:t.description,input_schema:describeSchema(t.schema)}]))};
  }
  return invoke(envelope.operation,envelope.arguments);
 }),
 describe_model:define('Describe model, defaults, supported parameters and limits. Read this before designing an experiment.',z.object({}).strict(),()=>({...metadata(),limits,environment_defaults:defaultEnvironment(),capability_presets:capabilityPresets,strategy_presets:strategies,risk_transfer_on_build:{experimental:false,default:true,description:'Each build action transfers the fraction of future what/how hazard corresponding to the fraction of remaining work implemented, conserving combined hazard. Uses actual remaining work in fixed_scope and historical actual_scope modes. No known questions are moved or seeded. Ordinary decay and action-dependent decay are unchanged.'},action_dependent_decay:{experimental:false,default:true,description:'During building and resolution only, existing-what hazard grows at an additional ordinary per-channel decay rate multiplied by (1 - future-what confidence), integrated over the action. No new decay parameter or seeded questions. Other channels and activities are unchanged.'},world_model:{experimental:false,default:'fixed_scope',options:['legacy','actual_scope','fixed_scope'],description:'Fixed scope uses project size as the true target. The team estimate can be wrong; what discoveries correct it without changing the target. Historical actual_scope mode tracks one scalar from the original stochastic discoveries. Discovered scope changes affect actual scope immediately and understood scope on resolution. Actual remaining work includes realized unresolved invalidation; future examination and resolution size use it. Neither individual questions nor hidden initial scope are seeded. Undiscovered consequences remain stochastic; terminal QA still estimates them.'},parameter_groups:{...parameterGroups,model_settings:[...parameterGroups.model_settings,'world_model','action_dependent_decay','risk_transfer_on_build'],process:[...parameterGroups.process,'examination_trigger','examination_interval']},examination_policy:{experimental:false,default:'economic',triggers:['economic','progress','time'],interval_units:{progress:'percent of current known scope, including pending built work',time:'elapsed days'},initial_milestone:true,description:'Each channel values discovery more highly when its progress or elapsed-day milestone is due (including zero). Its preference increases by estimated project building effort per expected discovery. Completing a session consumes milestones through the current position. No execution gates; release and code review requirements are unchanged.'},parameter_definitions:definitions,question_density:{default:1,description:'Expected unknown questions per unit of confidence deficit (-log confidence), independent of initial confidence, decay, restoration and individual question severity.'},priority_definitions:priorityDefinitions,examination_labels:examinationLabels,priority_convention:'Higher priority means greater willingness to spend effort; theta=1/priority. The four channel priorities override existing_priority/future_priority individually. Unset channels inherit their existing/future priority. Priorities change economic evaluation, not detection cost or effectiveness; they are not expenditure quotas.',comparison_guidance:'Use identical environments and seeds; compare completion rates first. Validate screening winners on fresh seeds.',schema_guidance:'Scenario fields override capability and strategy presets. Use UI-aligned parameter names; legacy aliases are deprecated and conflicting aliases are rejected. Fixed examination cost and effectiveness apply to both what/how within existing or future unless overridden by channels. Channel order: existing what, future what, existing how, future how. Project complexities determine examination scale and affected work; independent invalidation and valuation controls have been removed. Scope change magnitude scales fixed discovery distributions; scenario channels override cost and rate. Confidence decay is one environment rate referenced to ten people; effective elapsed-day decay is confidence_decay × sqrt(people / 10).'})),
 run_experiment:define('Compare up to six scenarios on matched seeds. Returns per-seed results, cumulative activity effort at requested expenditure checkpoints (without requiring forecast branches), conditional metrics, failures and a reproducible playground link.',z.object({...common,scenarios:z.array(scenarioSchema).min(1).max(6)}).strict(),execute),
 sweep_parameters:define('Evaluate a one- or two-dimensional grid of supported parameters. Suitable for sensitivity charts and heatmaps.',z.object({...common,scenario:scenarioSchema,axes:z.array(axis).min(1).max(2)}).strict(),grid),
 optimize_strategy:define('Screen a bounded priority/parameter grid, rank fully completed configurations by a chosen metric; optionally constrain mean delivery days. Not a global optimum; validate with fresh seeds.',z.object({...common,scenario:scenarioSchema,axes:z.array(axis).min(1).max(2),objective:metric,max_mean_days:finite(1,1e5).optional()}).strict(),x=>{const g=grid(x),ranked=g.results.filter(r=>r.attempted===x.runs&&r.completed===x.runs&&r.metrics[x.objective]&&(x.max_mean_days===undefined||r.metrics.days.mean<=x.max_mean_days)).sort((a,b)=>a.metrics[x.objective].mean-b.metrics[x.objective].mean);return {...g,objective:x.objective,max_mean_days:x.max_mean_days??null,ranking:ranked.map(r=>({parameters:r.parameters,mean:r.metrics[x.objective].mean})),best:ranked.length?{parameters:ranked[0].parameters,playground_url:link(prepare(cellInput(x,ranked[0].parameters),[cellInput(x,ranked[0].parameters).scenario]))}:null};}),
 inspect_trajectory:define('Inspect one seed for one scenario. Returns bounded time buckets of activity and sampled confidence/investment, including incomplete runs.',z.object({...common,scenario:scenarioSchema,buckets:z.number().int().min(5).max(100).default(40)}).strict(),x=>{const j=prepare(x,[x.scenario]),p=scenarioConfig(j,j.scenarios[0]),t=activityTrace(p.R),events=[];let complete=false,result=null,reason=null;if(cost(j)>limits.max_simulations)throw Error('Forecast exceeds compute budget');if(x.snapshot)throw Error('Use run_experiment for snapshot initialization; trajectory buckets require a fresh start');try{const r=runResearchSimulation(p,x.seed,{...options(j,p),onPartial:r=>{result={...Object.fromEntries(keys.map(k=>[k,r[k]??null])),...(j.researchCheckpoints.length?{checkpoints:r.checkpoints??[]} : {}),...(j.branches?{forecasts:forecastRows(r)}:{})};},onEvent:e=>{t.observe(e);events.push(legacyMetrics(e));}});complete=true;result={...Object.fromEntries(keys.map(k=>[k,r[k]??null])),...(j.researchCheckpoints.length?{checkpoints:r.checkpoints??[]} : {}),...(j.branches?{forecasts:forecastRows(r)}:{})};}catch(e){if(!['resource limit','step limit'].includes(e.message))throw e;reason=e.message;}const a=t.finish(complete),b=bucketActivity([a],Math.max(a.end,1e-9),x.buckets);let i=0;const samples=b.map((v,k)=>{const day=(k+1)*a.end/x.buckets;while(i+1<events.length&&Number(events[i+1].day??events[i+1].E/p.R)<=day)i++;const e=events[i];return {day,activity:Object.fromEntries(activities.map((n,j)=>[n,v[j]])),state:e&&Number(e.day??e.E/p.R)<=day?e:null};});const scheduled=events.filter(e=>e.action==='review'&&e.milestone!==undefined);return {...metadata(),seed:x.seed,config:p,complete,reason,result,samples,...(p.examination_trigger&&p.examination_trigger!=='economic'?{scheduled_detection_events:scheduled.slice(0,200),scheduled_detection_events_truncated:scheduled.length>200}:{}),playground_url:link(j)};}),
 create_playground_link:define('Create a shareable playground URL using the same configuration mapping as experiments; does not run simulations.',z.object({...common,scenarios:z.array(scenarioSchema).min(1).max(6)}).strict(),x=>{const job=prepare(x,x.scenarios);return {...metadata(),job,playground_url:link(job)};})
};
export function invoke(name,args){if(!Object.hasOwn(tools,name))throw Error('Unknown research tool');const t=tools[name];return t.run(t.schema.parse(args));}


