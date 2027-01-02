import {legacyFeedbackEffectiveness} from '../model.js';
import {defaultEnvironment,defaultCapabilities,capabilityPresets,defaultStrategy,newScenario,applyStrategyPreset,channelNames,type Scenario,type Environment,type Strategy,type ScenarioEnvironment,type ProcessOverrides,type Capabilities} from './configuration.js';
export const categories=['Environment','Codebase','Process','Capabilities'] as const;
export type Category=typeof categories[number];
type Env=Pick<ScenarioEnvironment,'confidence_decay'|'scope_change_magnitude'>;
type Codebase=Pick<ScenarioEnvironment,'requirements_complexity'|'code_complexity'|'density'>;
type Process={strategy:Strategy;process:Required<ProcessOverrides>;review:Pick<Capabilities,'reviewRequired'|'fDB'|'tDB'>};
type Capability={team:Omit<Capabilities,'reviewRequired'|'fDB'|'tDB'>;build_variability:number};
export type PresetValues={Environment:Env;Codebase:Codebase;Process:Process;Capabilities:Capability};
export type PresetLibrary={[K in Category]:Record<string,PresetValues[K]>};
const clone=<T>(v:T):T=>structuredClone(v);
export function values<K extends Category>(category:K,s:Scenario,base:Environment):PresetValues[K]{
 const e={...base,...s.environment},c=s.capabilities;
 const {reviewRequired,fDB,tDB,...team}=c;
 const all:PresetValues={
 Environment:{confidence_decay:e.confidence_decay,scope_change_magnitude:e.scope_change_magnitude},
 Codebase:{requirements_complexity:e.requirements_complexity,code_complexity:e.code_complexity,density:e.density},
 Process:{strategy:clone(s.strategy),process:{CG:base.CG,release_rule:base.release_rule,...Object.fromEntries(Object.entries(s.process??{}).filter(([k])=>k==='CG'||k==='release_rule'))},review:{reviewRequired,fDB,tDB}},
 Capabilities:{team:clone(team),build_variability:e.build_variability}};
 return all[category];
}
export function apply<K extends Category>(category:K,s:Scenario,v:PresetValues[K]):void{
 const x=clone(v);
 if(category==='Environment'||category==='Codebase'){s.environment={...s.environment,...x};}
 else if(category==='Process'){const p=x as Process;s.strategy={...defaultStrategy(),...p.strategy};s.process={CG:p.process.CG,release_rule:p.process.release_rule};Object.assign(s.capabilities,p.review);}
 else {const p=x as Capability;Object.assign(s.capabilities,p.team);s.environment={...s.environment,build_variability:p.build_variability};}
}
const base=defaultEnvironment();
const normal=values('Environment',newScenario('Normal'),base);
function process(name:string):Process{const s=newScenario(name);applyStrategyPreset(s,name);return values('Process',s,base);}
function scheduledProcess(name:string,trigger:'progress'|'time',interval:number):Process{const p=process(name);p.strategy.examination_trigger=trigger;p.strategy.examination_interval=interval;return p;}
function capability(kind:'Junior'|'Senior'|'Senior (short detection)'|'Continuously aligned'):Capability{
 const c=defaultCapabilities();if(kind==='Junior'){Object.assign(c,{kB:.75,kR:.75,kDB:legacyFeedbackEffectiveness(3),betaB:.03});c.channels=c.channels.map(x=>({...x,rate:.175}));}
 if(kind==='Senior (short detection)')Object.assign(c,clone(capabilityPresets.Agile));
 if(kind==='Continuously aligned'){Object.assign(c,{kR:2,fR:.05});c.channels=c.channels.map(()=>({cost:.25,rate:.5}));}
 const {reviewRequired,fDB,tDB,...team}=c;return {team,build_variability:0};
}
export const builtInPresets:PresetLibrary={
 Environment:{Stable:{...normal,confidence_decay:.005,scope_change_magnitude:.5},Normal:normal,Chaotic:{...normal,confidence_decay:.1,scope_change_magnitude:2}},
 Codebase:{Default:{requirements_complexity:base.requirements_complexity,code_complexity:base.code_complexity,density:base.density},'Intricate monolith':{requirements_complexity:.8,code_complexity:1,density:base.density},Monolith:{requirements_complexity:.5,code_complexity:.5,density:base.density},'Microservice ecosystem':{requirements_complexity:.65,code_complexity:.5,density:base.density},'Microservice product':{requirements_complexity:.25,code_complexity:.25,density:base.density}},
 Process:{Agile:scheduledProcess('Agile','time',10),'Agile (10-day cycle)':scheduledProcess('Agile','time',10),'Economic Agile':process('Agile'),Waterfall:scheduledProcess('Waterfall','progress',25),'Waterfall (25% progress)':scheduledProcess('Waterfall','progress',25),'Economic Waterfall':process('Waterfall'),TSP:process('TSP')},
 Capabilities:{Junior:capability('Junior'),Senior:capability('Senior'),'Senior (short detection)':capability('Senior (short detection)'),'Continuously aligned':capability('Continuously aligned')}
};
export function presetScenario(name:string,processName='Agile',capabilityName=processName==='Agile'||processName==='Agile (10-day cycle)'?'Senior (short detection)':'Senior'):Scenario{
 const s=newScenario(name);
 apply('Environment',s,builtInPresets.Environment.Normal);apply('Codebase',s,builtInPresets.Codebase.Default);
 apply('Process',s,builtInPresets.Process[processName]);apply('Capabilities',s,builtInPresets.Capabilities[capabilityName]);return s;
}
export const playgroundScenarios=()=>[presetScenario('Waterfall','Waterfall'),presetScenario('Agile','Agile'),presetScenario('CA','Economic Agile','Continuously aligned')];
function canonical(v:unknown):unknown{if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)]));return v;}
export function matchingPreset<K extends Category>(category:K,s:Scenario,e:Environment,library:PresetLibrary):string{
 const actual=JSON.stringify(canonical(values(category,s,e)));return Object.keys(library[category]).find(k=>JSON.stringify(canonical(library[category][k]))===actual)??'';
}

/** Shared initial experiment for the playground and build-time preview. */
export const defaultJob=():import('./configuration.js').Job=>({environment:defaultEnvironment(),scenarios:playgroundScenarios(),size:200,people:10,runs:24,seed:83000,checkpoint:100,branches:16,deadline:30,forecastInterval:1,expenditure_multiplier:10});
