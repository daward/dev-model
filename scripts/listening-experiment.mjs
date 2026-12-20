// Shared workload for Economics of Listening and the economic regression test.
// Reports may pin model versions; tests deliberately exercise current defaults.
import {defaultEnvironment,newScenario,priorityToSensitivity} from '../dist/ui/configuration.js';

export function listeningJob({cost,existing,future=existing,decay=.025,n=16,seed=95000,limit=20,scenarioFactory=newScenario}){
 const s=scenarioFactory('Agile','Agile','Traditional');
 Object.assign(s.strategy,{thetaI:priorityToSensitivity(existing),thetaF:priorityToSensitivity(future),thetaR:priorityToSensitivity(1)});
 Object.assign(s.capabilities,{fR:.25,kR:1,channels:Array.from({length:4},()=>({cost,rate:50}))});
 return {environment:{...defaultEnvironment(),confidence_decay:decay,requirements_complexity:.5,code_complexity:.5,story_size:2.7},scenarios:[s],size:200,people:10,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit};
}
