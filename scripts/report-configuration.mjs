// Pin the model configuration used by this report edition in every reproduction link.
// Preserve economic examination except when explicitly comparing schedules.
// Every configuration pins its delivery rule, including permissive control runs.
import {newScenario as newCurrentScenario,scenarioConfig as currentConfig} from '../dist/ui/configuration.js';
import {presetScenario as currentPreset} from '../dist/ui/presets.js';
export {defaultEnvironment,priorityToSensitivity} from '../dist/ui/configuration.js';
const reportStrategy={world_model:process.env.CA_REPORT_WORLD_MODEL??'fixed_scope',action_dependent_decay:true,risk_transfer_on_build:true,examination_trigger:'economic',economic_timing:'repeated'};
const reportScenario=s=>({...s,process:{...s.process,release_rule:s.process?.release_rule??'strict'},strategy:{...s.strategy,...reportStrategy,examination_trigger:s.strategy.examination_trigger??reportStrategy.examination_trigger}});
export const newScenario=(...args)=>reportScenario(newCurrentScenario(...args));
export const presetScenario=(...args)=>reportScenario(currentPreset(...args));
export const scenarioConfig=(job,s)=>currentConfig(job,reportScenario(s));
