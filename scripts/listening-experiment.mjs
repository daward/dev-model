// Shared workload for Economics of Listening and the economic regression test.
// Start from the current defaults; vary only the detection experiment inputs.
import {defaultEnvironment,newScenario,priorityToSensitivity} from '../dist/ui/configuration.js';

export function listeningJob({cost,existing,future=existing,decay=defaultEnvironment().confidence_decay,n=16,seed=95000,limit=20,scenarioFactory=newScenario}){
 const s=scenarioFactory('Agile');
 Object.assign(s.strategy,{thetaI:priorityToSensitivity(existing),thetaF:priorityToSensitivity(future)});
 s.capabilities.channels=s.capabilities.channels.map(c=>({...c,cost}));
 return {environment:{...defaultEnvironment(),confidence_decay:decay},scenarios:[s],size:200,people:10,runs:n,seed,checkpoint:100,branches:0,deadline:30,forecastInterval:1,expenditure_multiplier:limit};
}

