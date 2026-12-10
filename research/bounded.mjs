import {Worker} from 'node:worker_threads';
export function bounded(name,args,{timeout=18000,workerUrl=new URL('./worker.mjs',import.meta.url)}={}){
 return new Promise((resolve,reject)=>{
  const w=new Worker(workerUrl,{workerData:{name,args},resourceLimits:{maxOldGenerationSizeMb:192,maxYoungGenerationSizeMb:32,stackSizeMb:4}});
  let done=false;
  const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);void w.terminate();if(error)reject(error);else resolve(value);};
  const timer=setTimeout(()=>finish(Error('Research execution time limit reached. No partial results returned; reduce grid size or seed count.')),timeout);
  w.once('message',r=>r.ok?finish(null,r.value):finish(Error(r.error)));
  w.once('error',()=>finish(Error('Research worker failed or exceeded memory limit.')));
  w.once('exit',()=>finish(Error('Research worker exited before returning a result.')));
 });
}
