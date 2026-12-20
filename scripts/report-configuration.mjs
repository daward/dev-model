// Pin the model configuration used by this report edition in every reproduction link.
// Economic examination is retained to make the v0.20 and v0.21 experiments comparable.
import {newScenario as newCurrentScenario,scenarioConfig as currentConfig} from '../dist/ui/configuration.js';
import {presetScenario as currentPreset} from '../dist/ui/presets.js';
export {defaultEnvironment,priorityToSensitivity} from '../dist/ui/configuration.js';
const reportStrategy={world_model:'actual_scope',action_dependent_decay:true,risk_transfer_on_build:true,examination_trigger:'economic'};
const reportScenario=s=>({...s,strategy:{...s.strategy,...reportStrategy,examination_trigger:s.strategy.examination_trigger??reportStrategy.examination_trigger}});
export const newScenario=(...args)=>reportScenario(newCurrentScenario(...args));
export const presetScenario=(...args)=>reportScenario(currentPreset(...args));
export const scenarioConfig=(job,s)=>currentConfig(job,reportScenario(s));
