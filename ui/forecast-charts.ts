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

export type ForecastObservation={day:number; samples:number[]};
/** At most 120 periodic forecasts; the explicit legacy checkpoint remains separate. */
export function forecastSchedule(people:number,interval:number,horizon:number,maxPoints=120){
 const step=Math.max(interval,Math.ceil(horizon/maxPoints));
 return Array.from({length:Math.min(maxPoints+1,Math.floor(horizon/step)+1)},(_,i)=>i*step*people);
}
export function forecastEvolution(observations:readonly ForecastObservation[],deadline:number,finish?:number){
 const byDay=new Map<number,number[]>();
 for(const o of observations)if(o.samples.length)byDay.set(o.day,o.samples);
 if(finish!==undefined&&Number.isFinite(finish))byDay.set(finish,[finish]);
 return [...byDay].sort((a,b)=>a[0]-b[0]).map(([day,samples])=>({day,...summarizeFinish(samples,deadline)}));
}
