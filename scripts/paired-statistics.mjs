// Matched-seed differences; resample pairs, not independent scenario means.
// Percentile bootstrap intervals describe Monte Carlo variation only.
export function pairedDifference(a,b,measure,{resamples=4000,seed=1729}={}){
 const bySeed=new Map(b.filter(r=>r.complete).map(r=>[r.seed,r]));
 const differences=a.filter(r=>r.complete&&bySeed.has(r.seed)).map(r=>{const x=measure(r),y=measure(bySeed.get(r.seed));return Number.isFinite(x)&&Number.isFinite(y)?x-y:null;}).filter(Number.isFinite);
 const n=differences.length;if(!n)return {n,mean:null,lo:null,hi:null,identical:0};
 const mean=differences.reduce((s,x)=>s+x,0)/n,identical=differences.filter(x=>Math.abs(x)<1e-8).length;
 let state=seed>>>0;const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 const samples=Array.from({length:resamples},()=>{let s=0;for(let j=0;j<n;j++)s+=differences[Math.floor(random()*n)];return s/n;}).sort((a,b)=>a-b);
 return {n,mean,lo:n>1?samples[Math.floor(.025*resamples)]:null,hi:n>1?samples[Math.ceil(.975*resamples)-1]:null,identical,wins:differences.filter(x=>x<0).length,losses:differences.filter(x=>x>0).length,differences};
}
