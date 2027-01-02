import { config, defaults, legacyDetectionEffectiveness, legacyFeedbackEffectiveness, DEFAULT_FEEDBACK_EFFECTIVENESS, type Config } from '../model.js';
export const channelNames=['Existing what','Future what','Existing how','Future how'] as const;
export const environmentKeys = ['CG','build_variability','requirements_complexity','code_complexity','density','confidence_decay','CI0','CF0','I0','initial_understood_scope','tG','scope_change_magnitude','release_rule'] as const;
export const strategyKeys = ['thetaI','thetaF','thetaIW','thetaFW','thetaIH','thetaFH','thetaR','decision_policy','examination_trigger','examination_interval','world_model','action_dependent_decay','risk_transfer_on_build'] as const;
export const capabilityKeys = ['fR','kR','kB','betaB','reviewRequired','tDB','fDB','kDB'] as const;
export type Environment = Pick<Config,typeof environmentKeys[number]>;
export type Strategy = Pick<Config,typeof strategyKeys[number]>;
export type Capabilities = Pick<Config,typeof capabilityKeys[number]> & {channels:{cost:number;rate:number}[]};
export type ProcessOverrides = Partial<Pick<Config,'CG'|'release_rule'>>;
export type ScenarioEnvironment = Pick<Environment,'confidence_decay'|'density'|'requirements_complexity'|'code_complexity'|'build_variability'|'scope_change_magnitude'>;
export type Scenario = {feedbackEffectivenessScale?:'fraction';environment?:Partial<ScenarioEnvironment>;name:string; strategy:Strategy; capabilities:Capabilities; process?:ProcessOverrides};
export type Job = {scenarios:Scenario[];environment:Environment;size:number;people:number;runs:number;seed:number;checkpoint:number;branches:number;deadline?:number;forecastInterval?:number;expenditure_multiplier?:number};
function pick<K extends keyof Config>(source:Config, keys:readonly K[]):Pick<Config,K>{return Object.fromEntries(keys.filter(k=>source[k]!==undefined).map(k=>[k,structuredClone(source[k])])) as Pick<Config,K>}
const channels=(ic:number,fc:number,ir:number,fr:number)=>[{cost:ic,rate:ir},{cost:fc,rate:fr},{cost:ic,rate:ir},{cost:fc,rate:fr}];
export const defaultEnvironment=():Environment=>pick(defaults,environmentKeys);
export const defaultStrategy=():Strategy=>pick(defaults,strategyKeys);
export const defaultCapabilities=():Capabilities=>({...pick(defaults,capabilityKeys),reviewRequired:true,tDB:0,fDB:.25,kDB:DEFAULT_FEEDBACK_EFFECTIVENESS,channels:channels(defaults.fD,defaults.fD,defaults.kD,defaults.kD)});
export const strategies:Record<string,Partial<Strategy>>={Waterfall:{thetaI:1,thetaF:.1,thetaR:.25},Agile:{thetaI:1,thetaF:1,thetaR:.1},'Agile (original)':{thetaI:.25,thetaF:1,thetaR:.25},Balanced:{thetaI:1,thetaF:1,thetaR:1},TSP:{thetaI:1,thetaF:1/8,thetaR:1/10}};
// Shorter Agile detection trades some restoration efficiency for flexibility.
const agileDuration=defaults.fD/2,agileEffectiveness=defaults.kD/2;
export const capabilityPresets:Record<string,Partial<Capabilities>>={Traditional:{},'Waterfall':{channels:channels(16,4,.25,.25)},'Agile':{channels:channels(agileDuration,agileDuration,agileEffectiveness,agileEffectiveness)},CA:{channels:channels(.25,.25,.5,.5),fR:.05,kR:2}};
// Empirically informed process reference points, not universal methodology configurations.
export function applyStrategyPreset(s:Scenario,preset:string):void {
 s.strategy={...defaultStrategy(),...strategies[preset]};
 if(preset==='Agile'){
  s.process={CG:.9,release_rule:'strict'};
  Object.assign(s.capabilities,{reviewRequired:true,tDB:0,fDB:.081,fR:1});
  s.capabilities.channels=s.capabilities.channels.map((c,i)=>({...c,cost:i%2===0?1:4}));
  return;
 }
 if(preset!=='TSP')return;
 s.process={CG:.9,release_rule:'strict'};
 Object.assign(s.capabilities,{reviewRequired:true,tDB:0,fDB:.155,fR:.5});
 s.capabilities.channels=s.capabilities.channels.map((c,i)=>({...c,cost:i%2===0?1:2}));
}
export function newScenario(name:string,strategy='Balanced',capability='Traditional'):Scenario{const s:Scenario={name,feedbackEffectivenessScale:'fraction',strategy:defaultStrategy(),capabilities:{...defaultCapabilities(),...structuredClone(capabilityPresets[capability])}};applyStrategyPreset(s,strategy);return s;}
export const defaultScenarios=()=>[newScenario('Waterfall','Balanced','Waterfall'),newScenario('Agile','Balanced','Agile'),newScenario('CA','Balanced','CA')];
export function scenarioConfig(j:Job,s:Scenario):Config{
 const env={...j.environment,...s.environment},cap=s.capabilities;
 const combined=structuredClone(cap.channels);
 return config({...pick({...defaults,...s.strategy},strategyKeys),...pick({...defaults,...cap},capabilityKeys),...pick({...defaults,...env},environmentKeys),...Object.fromEntries(Object.entries(s.process??{}).filter(([k])=>k==='CG'||k==='release_rule')),channels:combined,T0:j.size,R:j.people});
}
export function migrateScenario(s:{name:string;feedbackEffectivenessScale?:'fraction';strategy?:Partial<Strategy>;capabilities?:Partial<Capabilities>&Partial<Config>;overrides?:Partial<Config>;process?:ProcessOverrides;environment?:Partial<ScenarioEnvironment>}):Scenario{
 const legacy={...defaults,...s.overrides,...s.capabilities};
 const cap={...defaultCapabilities(),...pick(legacy,capabilityKeys)};
 const savedFeedback=s.capabilities?.kDB??s.overrides?.kDB;
 if(s.feedbackEffectivenessScale!=='fraction'&&savedFeedback!==undefined)cap.kDB=legacyFeedbackEffectiveness(savedFeedback);
 for(const k of ['reviewRequired','tDB','fDB','kDB'] as const)if(cap[k]===undefined)(cap as Record<string,unknown>)[k]=defaultCapabilities()[k];
 cap.channels=channelNames.map((_,i)=>({cost:s.capabilities?.channels?.[i]?.cost??legacy.channels?.[i]?.cost??(i%2?legacy.fDF:legacy.fDI)??legacy.fD,rate:s.capabilities?.channels?.[i]?.rate??legacy.channels?.[i]?.rate??(i%2?legacy.kDF:legacy.kDI)??legacy.kD}));
 cap.channels=cap.channels.map(c=>({...c,rate:c.rate>1?legacyDetectionEffectiveness(c.rate):c.rate}));
 const process:ProcessOverrides={};
 if(s.process?.CG!=null)process.CG=s.process.CG;
 if(s.process?.release_rule!=null)process.release_rule=s.process.release_rule;
 return {name:s.name,feedbackEffectivenessScale:'fraction',strategy:pick({...defaults,...s.overrides,...s.strategy},strategyKeys),capabilities:cap,...(s.environment?{environment:Object.fromEntries(Object.entries(s.environment).filter(([k])=>['confidence_decay','density','requirements_complexity','code_complexity','build_variability','scope_change_magnitude'].includes(k)))}:{}),...(Object.keys(process).length?{process}:{})};
}
export function migrateEnvironment(source:Partial<Environment>):Environment{
 const out=defaultEnvironment();const legacy=source as Partial<Environment>&{logical_coupling?:number};if(typeof legacy.logical_coupling==='number'){out.requirements_complexity=legacy.logical_coupling;out.code_complexity=legacy.logical_coupling;}for(const key of environmentKeys)if(Object.prototype.hasOwnProperty.call(source,key))(out as Record<string,unknown>)[key]=structuredClone(source[key]);
 return out;
}
export const sensitivityToPriority=(theta:number)=>1/theta;
export const priorityToSensitivity=(priority:number)=>1/priority;
