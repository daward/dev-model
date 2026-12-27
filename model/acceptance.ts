import type {Config} from './config.js';
import {sum} from './common.js';
import {decay,detectionCost,detectionRate,flow,ids,combined} from './economics.js';

export function accept(p: Config, S: number, H: number, j: number, goal = -Math.log(p.CG)) { if (H <= goal + 1e-12)
    return 0; if (S <= 0 || detectionRate(p,j) <= 0)
    return Infinity; const b = detectionRate(p,j) / S, eq = decay(p)[j] / p.R / b; if (eq >= goal)
    return Infinity; return detectionCost(p,j) + Math.log((H + decay(p)[j] * detectionCost(p,j) / p.R - eq) / (goal - eq)) / b + 1e-8; }

const pairs=[[0,3],[1,4]];
const permutations=(xs:number[]):number[][]=>xs.length?xs.flatMap(j=>permutations(xs.filter(k=>k!==j)).map(t=>[j,...t])):[[]];
const orders=permutations(ids);

/** Allocate the residual hazard across a confidence pair, not a fixed half per channel.
 * For estimated before/after times, the variable investigation cost is logarithmic
 * in final hazard above its decay floor. Equal marginal investigation costs give
 * the interior allocation; either channel may instead be left untouched to avoid
 * its setup cost. Re-evaluate after the order's elapsed times change. */
function pairTargets(p:Config,S:number[],H:number[],a:number[],b:number[],before:number[],after:number[],g:number,j:number,k:number):number[]|null{
 const upper=[j,k].map(i=>H[i]+a[i]*(before[i]+after[i]));
 const floor=[j,k].map(i=>(b[i]>0?a[i]/b[i]:Infinity)+a[i]*after[i]);
 if(upper[0]+upper[1]<=g)return upper;
 const effort=(i:number,target:number)=>accept(p,S[i],H[i]+a[i]*before[i],i,target-a[i]*after[i]);
 const spare=g-floor[0]-floor[1];
 const candidates:number[][]=[[g-upper[1],upper[1]],[upper[0],g-upper[0]]];
 if(spare>0){
  const x=Math.min(upper[0],Math.max(g-upper[1],floor[0]+spare*b[k]/(b[j]+b[k])));
  candidates.push([x,g-x]);
 }
 let best:number[]|null=null,cost=Infinity;
 for(const t of candidates){
  if(t.some(v=>v<0))continue;
  const c=effort(j,t[0])+effort(k,t[1]);
  if(c<cost){best=t;cost=c;}
 }
 return best;
}

// Retain the existing one-pass order search. Its target is the actual combined
// confidence requirement in each pair; subsequent decay is included in the
// predicted targets. Replan after discoveries rather than committing to a plan.
export function acceptancePlan(p:Config,S:number[],H:number[]):number[][]|null {
 const g=-Math.log(p.CG),a=decay(p).map(d=>d/p.R),b=S.map((s,j)=>detectionRate(p,j)/s);
 let bestPlan:number[][]|null=null,bestCost=Infinity;
 for(const order of orders){
  let times=order.map(()=>0),feasible=true;
  for(let iter=0;iter<20;iter++){
   const prev=times.slice(),before=Array(5).fill(0),after=Array(5).fill(0),targets=Array(5).fill(0);
   let elapsed=0;
   for(let i=0;i<order.length;i++){const j=order[i];before[j]=elapsed;elapsed+=prev[i];after[j]=sum(prev.slice(i+1));}
   for(const [j,k] of pairs){
    const t=pairTargets(p,S,H,a,b,before,after,g,j,k);
    if(!t){feasible=false;break;}
    targets[j]=t[0];targets[k]=t[1];
   }
   if(!feasible)break;
   elapsed=0;
   for(let i=0;i<order.length;i++){
    const j=order[i];
    times[i]=accept(p,S[j],H[j]+a[j]*elapsed,j,targets[j]-a[j]*after[j]);
    if(!Number.isFinite(times[i])){feasible=false;break;}
    elapsed+=times[i];
   }
   if(!feasible||Math.max(...times.map((t,i)=>Math.abs(t-prev[i])))<1e-8)break;
  }
  if(!feasible||sum(times)>=bestCost)continue;
  const hs=H.slice();
  for(let i=0;i<order.length;i++){
   const j=order[i],t=times[i];if(t===0)continue;
   const f=detectionCost(p,j);
   for(const k of ids)hs[k]=k===j?flow(hs[k]+a[k]*f,a[k],b[k],t-f)[0]:hs[k]+a[k]*t;
  }
  if(Math.max(combined(hs,0),combined(hs,1))<=g+1e-10){
   bestCost=sum(times);bestPlan=order.map((j,i)=>[j,times[i]]).filter(x=>x[1]>0);
  }
 }
 return bestPlan;
}

/** If no one-pass plan meets the target, choose a useful incremental examination
 * from the actual confidence deficits, including decay during its setup/work. */
export function acceptanceIncrement(p:Config,S:number[],H:number[]){
 const g=-Math.log(p.CG),a=decay(p).map(d=>d/p.R);
 const deficit=(h:number[])=>Math.max(0,combined(h,0)-g)+Math.max(0,combined(h,1)-g);
 const initial=deficit(H);
 let best=[ids[0],0],score=-Infinity;
 for(const j of ids){
  const k=j<3?j+3:j-3,b=detectionRate(p,j)/S[j],f=detectionCost(p,j);
  if(!(b>0))continue;
  const target=accept(p,S[j],H[j],j,g-H[k]);
  const x=Number.isFinite(target)&&target>f?target-f:1/b;
  const next=H.map((h,i)=>i===j?flow(h+a[i]*f,a[i],b,x)[0]:h+a[i]*(f+x));
  const value=(initial-deficit(next))/(f+x);
  if(value>score){best=[j,x];score=value;}
 }
 if(!Number.isFinite(score))throw Error('resource limit');
 return best;
}
