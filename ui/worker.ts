import { config, simulate, type Config, type Event } from '../model.js';
export type Scenario = { name: string; overrides: Partial<Config> };
export type Job = { scenarios: Scenario[]; size: number; people: number; runs: number; seed: number; checkpoint: number; branches: number };
export type Run = { scenario: number; seed: number; complete: boolean; effort?: number; days?: number; rework?: number; qa?: number; open?: number; questions?: number; reviews?: number; build?: number; detection?: number; resolution?: number; other?: number; error?: number; width?: number; coverage?: number; branchCompletion?: number; events?: Event[]; reason?: string };
self.onmessage = (message: MessageEvent<Job>) => {
 const j=message.data;
 for(let s=0;s<j.scenarios.length;s++){
   const p=config({...j.scenarios[s].overrides,T0:j.size,R:j.people});
   let traced=false;
   for(let i=0;i<j.runs;i++){
     const seed=j.seed+i; let row:Run={scenario:s,seed,complete:false};
     try{
       const r=simulate(p,seed,{trace:true,checkpoints:[j.checkpoint],branches:j.branches});
       const f=r.forecasts[0], usable=f && Number.isFinite(f.lo)&&Number.isFinite(f.hi)&&Number.isFinite(f.mean);
       row={scenario:s,seed,complete:true,effort:r.effort,days:r.days,rework:r.rework,qa:Number(r.qa_repair),open:Number(r.open_questions),questions:r.questions_I+r.questions_F,reviews:r.events?.filter(e=>e.action==='review').length??0,build:r.build,detection:r.detect_I+r.detect_F,resolution:r.resolution,other:Math.max(0,r.effort-r.build-r.detect_I-r.detect_F-r.resolution),error:usable?Math.abs(r.effort-f.mean):undefined,width:usable?f.hi-f.lo:undefined,coverage:usable?Number(r.effort>=f.lo&&r.effort<=f.hi):undefined,branchCompletion:f?.completion};
       if(!traced){row.events=r.events;traced=true;}
     }catch(e){row.reason=e instanceof Error?e.message:String(e);}
     self.postMessage({type:'run',row});
   }
 }
 self.postMessage({type:'done'});
};
