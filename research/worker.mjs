import {parentPort,workerData} from 'node:worker_threads';
import {invoke} from './tools.mjs';
try{parentPort.postMessage({ok:true,value:invoke(workerData.name,workerData.args)});}
catch(e){parentPort.postMessage({ok:false,error:e instanceof Error?e.message:'Research tool failed'});}
