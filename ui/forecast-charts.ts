/** Non-delivery is represented by +Infinity, never silently excluded. */
export function completionCDF(samples:readonly number[]){
 const sorted=samples.filter(Number.isFinite).sort((a,b)=>a-b);
 const points:{day:number;probability:number}[]=[{day:0,probability:0}];
 if(!samples.length)return points;
 for(let i=0;i<sorted.length;){const day=sorted[i];let end=i+1;while(end<sorted.length&&sorted[end]===day)end++;points.push({day,probability:i/samples.length},{day,probability:end/samples.length});i=end;}
 return points;
}
export function summarizeFinish(samples:readonly number[],deadline:number){
 const sorted=samples.filter(Number.isFinite).sort((a,b)=>a-b),n=samples.length;
 const quantile=(q:number)=>n?(sorted[Math.max(0,Math.ceil(q*n)-1)]??Infinity):NaN;
 return {n,completed:sorted.length,probability:n?sorted.filter(v=>v<=deadline).length/n:NaN,mean:sorted.length?sorted.reduce((a,b)=>a+b,0)/sorted.length:NaN,lo:quantile(.1),hi:quantile(.9),median:quantile(.5)};
}
