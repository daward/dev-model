// Previously published reports deliberately reproduce the v0.20 mathematical
// configuration, with explicit legacy options in every reproduction link.
import {newScenario as newCurrentScenario,scenarioConfig as currentConfig} from '../dist/ui/configuration.js';
import {presetScenario as currentPreset} from '../dist/ui/presets.js';
export {defaultEnvironment,priorityToSensitivity} from '../dist/ui/configuration.js';
const legacy={world_model:'legacy',action_dependent_decay:false,risk_transfer_on_build:false,examination_trigger:'economic'};
const historical=s=>({...s,strategy:{...s.strategy,...legacy}});
export const newScenario=(...args)=>historical(newCurrentScenario(...args));
export const presetScenario=(...args)=>historical(currentPreset(...args));
export const scenarioConfig=(job,s)=>currentConfig(job,historical(s));
