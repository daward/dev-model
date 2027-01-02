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

// A report's typical expenditure excludes one observation at each end.
// For paired comparisons, select and bootstrap by the signed difference,
// retaining both outcomes of every selected seed. Never trim stalled runs.
export function trimmedMean(values){
 const sorted=values.slice().sort((a,b)=>a-b);
 const retained=sorted.length>2?sorted.slice(1,-1):sorted;
 return retained.length?retained.reduce((sum,x)=>sum+x,0)/retained.length:null;
}

export function trimmedPairedDifference(a,b,measure,{resamples=4000,seed=1729}={}){
 if(a.some(r=>!r.complete)||b.some(r=>!r.complete)||a.length!==b.length)
  return {...pairedDifference(a,b,measure,{resamples,seed}),excludedSeeds:[],means:null,support:null};
 const bySeed=new Map(b.map(r=>[r.seed,r]));
 const pairs=a.map(r=>({seed:r.seed,x:measure(r),y:bySeed.has(r.seed)?measure(bySeed.get(r.seed)):NaN}))
  .filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))
  .map(p=>({...p,difference:p.x-p.y}));
 if(pairs.length!==a.length)throw Error('Incomplete matched measurements');
 const ordered=pairs.slice().sort((a,b)=>a.difference-b.difference||a.seed-b.seed);
 const n=pairs.length,retained=n>2?ordered.slice(1,-1):ordered;
 const excludedSeeds=n>2?[ordered[0].seed,ordered.at(-1).seed]:[];
 const differences=pairs.map(p=>p.difference);
 const average=xs=>xs.length?xs.reduce((sum,x)=>sum+x,0)/xs.length:null;
 const means=['x','y'].map(k=>average(retained.map(p=>p[k])));
 const mean=average(retained.map(p=>p.difference));
 if(!n)return {n,mean,lo:null,hi:null,identical:0,excludedSeeds,means,support:null,differences};
 let state=seed>>>0;
 const samples=Array.from({length:resamples},()=>{
  let sum=0,min=Infinity,max=-Infinity;
  for(let j=0;j<n;j++){
   state=(Math.imul(state,1664525)+1013904223)>>>0;
   const x=differences[Math.floor(state/4294967296*n)];
   sum+=x;min=Math.min(min,x);max=Math.max(max,x);
  }
  return n>2?(sum-min-max)/(n-2):sum/n;
 }).sort((a,b)=>a-b);
 const support=samples.reduce((sum,x)=>sum+(x < -1e-8?1:Math.abs(x)<=1e-8?.5:0),0)/resamples;
 return {n,mean,lo:n>1?samples[Math.floor(.025*resamples)]:null,hi:n>1?samples[Math.ceil(.975*resamples)-1]:null,
  identical:differences.filter(x=>Math.abs(x)<1e-8).length,wins:differences.filter(x=>x<0).length,losses:differences.filter(x=>x>0).length,
  differences,excludedSeeds,means,support,retained:n-excludedSeeds.length,untrimmedMean:average(differences)};
}
