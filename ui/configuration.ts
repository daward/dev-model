import { config, defaults, type Config } from '../model.js';
export const environmentKeys = ['CG','story_size','build_variability','density','decay_external_I','decay_internal_I','decay_external_F','decay_internal_F','CI0','CF0','I0','tG','nI','nF','rI','rF','c_range','release_rule','valuation_basis'] as const;
export const strategyKeys = ['thetaI','thetaF','thetaR','decision_policy'] as const;
export const capabilityKeys = ['fD','kD','fR','kR','kB','betaB'] as const;
export type Environment = Pick<Config,typeof environmentKeys[number]>;
export type Strategy = Pick<Config,typeof strategyKeys[number]>;
export type Capabilities = Pick<Config,typeof capabilityKeys[number]>;
export type Scenario = {name:string; strategy:Strategy; capabilities:Capabilities};
export type Job = {scenarios:Scenario[];environment:Environment;size:number;people:number;runs:number;seed:number;checkpoint:number;branches:number;deadline?:number;forecastInterval?:number};
function pick<K extends keyof Config>(source:Config, keys:readonly K[]):Pick<Config,K>{return Object.fromEntries(keys.map(k=>[k,structuredClone(source[k])])) as Pick<Config,K>}
export const defaultEnvironment=()=>pick(defaults,environmentKeys);
export const defaultStrategy=()=>pick(defaults,strategyKeys);
export const defaultCapabilities=()=>pick(defaults,capabilityKeys);
export const strategies:Record<string,Partial<Strategy>>={Waterfall:{thetaI:1,thetaF:.1},Agile:{thetaI:.25,thetaF:1},Balanced:{}};
export const capabilityPresets:Record<string,Partial<Capabilities>>={Traditional:{},CA:{fD:.25,fR:.05,kD:100,kR:2}};
export function newScenario(name:string,strategy='Balanced',capability='Traditional'):Scenario{return {name,strategy:{...defaultStrategy(),...strategies[strategy]},capabilities:{...defaultCapabilities(),...capabilityPresets[capability]}}}
export const defaultScenarios=()=>[newScenario('Waterfall','Waterfall'),newScenario('Agile','Agile'),newScenario('Agile + CA','Agile','CA')];
export function scenarioConfig(j:Job,s:Scenario):Config{return config({...pick({...defaults,...s.strategy},strategyKeys),...pick({...defaults,...s.capabilities},capabilityKeys),...pick({...defaults,...j.environment},environmentKeys),T0:j.size,R:j.people})}
export function migrateScenario(s:{name:string;strategy?:Partial<Strategy>;capabilities?:Partial<Capabilities>;overrides?:Partial<Config>}):Scenario{return {name:s.name,strategy:pick({...defaults,...s.overrides,...s.strategy},strategyKeys),capabilities:pick({...defaults,...s.overrides,...s.capabilities},capabilityKeys)}}

/** Display priority as the reciprocal of the engine's cost multiplier. */
export const sensitivityToPriority=(theta:number)=>1/theta;
export const priorityToSensitivity=(priority:number)=>1/priority;
