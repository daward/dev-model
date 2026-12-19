import {executeExperiment} from './experiment.js';
import type {Job} from './configuration.js';
export type {Run} from './experiment.js';
self.onmessage=(message:MessageEvent<Job>)=>{
 executeExperiment(message.data,row=>self.postMessage({type:'run',row}));
 self.postMessage({type:'done'});
};
