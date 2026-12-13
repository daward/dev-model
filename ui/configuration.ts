import { config, defaults, type Config } from '../model.js';
type Channel=NonNullable<Config['channels']>[number];
export const channelNames=['Existing what','Future what','Existing how','Future how'] as const;
export const environmentKeys = ['CG','story_size','build_variability','requirements_complexity','code_complexity','density','decay_external_I','decay_internal_I','decay_external_F','decay_internal_F','CI0','CF0','I0','tG','nI','nF','nB','release_rule'] as const;
export const strategyKeys = ['thetaI','thetaF','thetaR','decision_policy'] as const;
export const capabilityKeys = ['fR','kR','kB','betaB','reviewRequired','tDB','fDB','kDB'] as const;
export type Environment = Pick<Config,typeof environmentKeys[number]> & {channels:Channel[]};
export type Strategy = Pick<Config,typeof strategyKeys[number]>;
export type Capabilities = Pick<Config,typeof capabilityKeys[number]> & {channels:{cost:number;rate:number}[];futureDecayScale:number};
export type ProcessOverrides = Partial<Pick<Config,'CG'|'story_size'|'release_rule'>>;
export type Scenario = {name:string; strategy:Strategy; capabilities:Capabilities; process?:ProcessOverrides};
export type Job = {scenarios:Scenario[];environment:Environment;size:number;people:number;runs:number;seed:number;checkpoint:number;branches:number;deadline?:number;forecastInterval?:number};
function pick<K extends keyof Config>(source:Config, keys:readonly K[]):Pick<Config,K>{return Object.fromEntries(keys.map(k=>[k,structuredClone(source[k])])) as Pick<Config,K>}
const channels=(ic:number,fc:number,ir:number,fr:number)=>[{cost:ic,rate:ir},{cost:fc,rate:fr},{cost:ic,rate:ir},{cost:fc,rate:fr}];
export const defaultEnvironment=():Environment=>({...pick(defaults,environmentKeys),nB:[[.98,0],[.02,1]],channels:[{},{},{},{}]});
export const defaultStrategy=():Strategy=>({...pick(defaults,strategyKeys),thetaR:1});
export const defaultCapabilities=():Capabilities=>({...pick(defaults,capabilityKeys),reviewRequired:true,tDB:0,fDB:.25,kDB:5,channels:channels(4,4,50,50),futureDecayScale:1});
export const strategies:Record<string,Partial<Strategy>>={Waterfall:{thetaI:1,thetaF:.1,thetaR:.25},Agile:{thetaI:1,thetaF:1,thetaR:.1},'Agile (original)':{thetaI:.25,thetaF:1,thetaR:.25},Balanced:{thetaI:1,thetaF:1,thetaR:1},TSP:{thetaI:1,thetaF:1/8,thetaR:1/10}};
export const capabilityPresets:Record<string,Partial<Capabilities>>={Traditional:{},'Waterfall':{channels:channels(16,4,50,50),futureDecayScale:0},'Agile':{channels:channels(.25,4,100,50)},CA:{channels:channels(.25,.25,100,100),fR:.05,kR:2}};
// Empirically informed process reference points, not universal methodology configurations.
export function applyStrategyPreset(s:Scenario,preset:string):void {
 s.strategy={...defaultStrategy(),...strategies[preset]};
 if(preset==='Agile'){
  s.process={CG:.9,story_size:2.7,release_rule:'permissive'};
  Object.assign(s.capabilities,{reviewRequired:true,tDB:0,fDB:.081,fR:1});
  s.capabilities.channels=s.capabilities.channels.map((c,i)=>({...c,cost:i%2===0?1:4}));
  return;
 }
 if(preset!=='TSP')return;
 s.process={CG:.9,story_size:2.27,release_rule:'permissive'};
 Object.assign(s.capabilities,{reviewRequired:true,tDB:0,fDB:.155,fR:.5});
 s.capabilities.channels=s.capabilities.channels.map((c,i)=>({...c,cost:i%2===0?1:2}));
}
export function newScenario(name:string,strategy='Balanced',capability='Traditional'):Scenario{const s:Scenario={name,strategy:defaultStrategy(),capabilities:{...defaultCapabilities(),...structuredClone(capabilityPresets[capability])}};applyStrategyPreset(s,strategy);return s;}
export const defaultScenarios=()=>[newScenario('Waterfall','Balanced','Waterfall'),newScenario('Agile','Balanced','Agile'),newScenario('CA','Balanced','CA')];
export function scenarioConfig(j:Job,s:Scenario):Config{
 const env=j.environment,cap=s.capabilities;
 const combined=channelNames.map((_,i)=>{
  const c=env.channels?.[i]??{},future=i%2===1;
  const external=c.externalDecay??(future?env.decay_external_F:env.decay_external_I),internal=c.internalDecay??(future?env.decay_internal_F:env.decay_internal_I);
  return {scope:c.scope,...cap.channels[i],externalDecay:external*(future?cap.futureDecayScale:1),internalDecay:internal*(future?cap.futureDecayScale:1)};
 });
 return config({...pick({...defaults,...s.strategy},strategyKeys),...pick({...defaults,...cap},capabilityKeys),...pick({...defaults,...env},environmentKeys),...s.process,channels:combined,T0:j.size,R:j.people});
}
export function migrateScenario(s:{name:string;strategy?:Partial<Strategy>;capabilities?:Partial<Capabilities>&Partial<Config>;overrides?:Partial<Config>;process?:ProcessOverrides}):Scenario{
 const legacy={...defaults,...s.overrides,...s.capabilities};
 const cap={...defaultCapabilities(),...pick(legacy,capabilityKeys)};
 for(const k of ['reviewRequired','tDB','fDB','kDB'] as const)if(cap[k]===undefined)(cap as Record<string,unknown>)[k]=defaultCapabilities()[k];
 cap.channels=channelNames.map((_,i)=>({cost:s.capabilities?.channels?.[i]?.cost??legacy.channels?.[i]?.cost??(i%2?legacy.fDF:legacy.fDI)??legacy.fD,rate:s.capabilities?.channels?.[i]?.rate??legacy.channels?.[i]?.rate??(i%2?legacy.kDF:legacy.kDI)??legacy.kD}));
 cap.futureDecayScale=s.capabilities?.futureDecayScale??1;
 const process:ProcessOverrides={};
 if(s.process?.CG!=null)process.CG=s.process.CG;
 if(s.process?.story_size!=null)process.story_size=s.process.story_size;
 if(s.process?.release_rule!=null)process.release_rule=s.process.release_rule;
 return {name:s.name,strategy:pick({...defaults,...s.overrides,...s.strategy},strategyKeys),capabilities:cap,...(Object.keys(process).length?{process}:{})};
}
export function migrateEnvironment(source:Partial<Environment>):Environment{
 const out=defaultEnvironment();const legacy=source as Partial<Environment>&{logical_coupling?:number};if(typeof legacy.logical_coupling==='number'){out.requirements_complexity=legacy.logical_coupling;out.code_complexity=legacy.logical_coupling;}for(const key of environmentKeys)if(Object.prototype.hasOwnProperty.call(source,key))(out as Record<string,unknown>)[key]=structuredClone(source[key]);
 if(source.channels)out.channels=channelNames.map((_,i)=>{const c=source.channels?.[i]??{};return {scope:c.scope,externalDecay:c.externalDecay,internalDecay:c.internalDecay}});
 return out;
}
export const sensitivityToPriority=(theta:number)=>1/theta;
export const priorityToSensitivity=(priority:number)=>1/priority;
