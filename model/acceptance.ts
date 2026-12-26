import type {Config} from './config.js';
import {sum} from './common.js';
import {decay,detectionCost,detectionRate,flow,ids,combined,uncertaintyShare} from './economics.js';

export function accept(p: Config, S: number, H: number, j: number, goal = -Math.log(p.CG)) { if (H <= goal + 1e-12)
    return 0; if (S <= 0 || detectionRate(p,j) <= 0)
    return Infinity; const b = detectionRate(p,j) / S, eq = decay(p)[j] / p.R / b; if (eq >= goal)
    return Infinity; return detectionCost(p,j) + Math.log((H + decay(p)[j] * detectionCost(p,j) / p.R - eq) / (goal - eq)) / b + 1e-8; }
// Release planner: search one-pass orders, solving for each channel's final target
// with decay during subsequent examinations. Falls back to incremental review.
export function acceptancePlan(p:Config,S:number[],H:number[]):number[][]|null {
 const g=-Math.log(p.CG), a=decay(p).map(d=>d/p.R);
 const perms=(xs:number[]):number[][]=>xs.length?xs.flatMap(j=>perms(xs.filter(k=>k!==j)).map(t=>[j,...t])):[[]];
 let bestPlan:number[][]|null=null,bestCost=Infinity;
 for(const order of perms(ids)){
  let times=order.map(()=>0), feasible=true;
  for(let iter=0;iter<20;iter++){
   const prev=times.slice();let before=0;
   for(let i=0;i<order.length;i++){
    const j=order[i],after=sum(prev.slice(i+1)),target=g*uncertaintyShare-a[j]*after;
    if(target<=0){feasible=false;break;}
    times[i]=accept(p,S[j],H[j]+a[j]*before,j,target);if(!Number.isFinite(times[i])){feasible=false;break;}before+=times[i];
   }
   if(!feasible||Math.max(...times.map((t,i)=>Math.abs(t-prev[i])))<1e-8)break;
  }
  if(!feasible||sum(times)>=bestCost)continue;
  const hs=H.slice();for(let i=0;i<order.length;i++){const j=order[i],t=times[i];if(t===0)continue;const f=detectionCost(p,j);for(const k of ids)hs[k]=k===j?flow(hs[k]+a[k]*f,a[k],detectionRate(p,k)/S[k],t-f)[0]:hs[k]+a[k]*t;}
  if(Math.max(combined(hs,0),combined(hs,1))<=g+1e-9){bestCost=sum(times);bestPlan=order.map((j,i)=>[j,times[i]]).filter(x=>x[1]>0);}
 }
 return bestPlan;
}
export function acceptanceIncrement(p:Config,S:number[],H:number[]){const g=-Math.log(p.CG),a=decay(p).map(d=>d/p.R);const j=ids.reduce((b,k)=>H[k]-g*uncertaintyShare>H[b]-g*uncertaintyShare?k:b);const b=detectionRate(p,j)/S[j];const target=accept(p,S[j],H[j],j,g*uncertaintyShare*.75);return [j,Number.isFinite(target)&&target>detectionCost(p,j)?target-detectionCost(p,j):1/b];}
