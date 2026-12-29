import type {Event} from '../model.js';
export const activities=['Building','Resolution','Future what','Future how','Code review','Existing what','Existing how','Waiting','Other'] as const;
export const activityColors=['#647a96','#e1ac61','#9574b5','#c4b0d9','#ce8054','#287c67','#84bda7','#b8bec5','#7e8589'];
export type Interval={start:number;end:number;activity:number;share?:number};
export type ActivityRun={intervals:Interval[];end:number;complete:boolean};
export function appendActivity(out:Interval[],start:number,end:number,action:string,channel?:number){
 if(!(end>start))return;
 const activity=action==='build'?0:action==='resolve'?1:action==='code_review'?4:action==='wait_review'?7:action==='review'?({0:5,1:2,3:6,4:3}[channel as 0|1|3|4]??8):8;
 const last=out[out.length-1];if(last&&last.activity===activity&&Math.abs(last.end-start)<1e-9)last.end=end;else out.push({start,end,activity});
}
export function activityTrace(people:number){
 const intervals:Interval[]=[];let end=0,daily=false;
 return {observe(e:Event){
  if(e.action==='initial'&&e.daily===1){daily=true;end=Number(e.day);return;}
  if(daily){
   if(e.action!=='day_end')return;
   const next=Number(e.day),duration=next-end,efforts=['building','resolution','futureWhat','futureHow','review','existingWhat','existingHow'].map(k=>Number(e[k]??0));
   for(const [activity,effort] of efforts.entries())if(effort>0)intervals.push({start:end,end:next,activity,share:effort/(people*duration)});
   const unused=Math.max(0,1-efforts.reduce((a,b)=>a+b,0)/(people*duration));
   if(unused>0)intervals.push({start:end,end:next,activity:7,share:unused});
   end=next;return;
  }
  const next=Number(e.day??e.expenditure/people);appendActivity(intervals,end,next,e.action,Number(e.channel));end=next;
 },finish(complete:boolean):ActivityRun{return {intervals,end,complete};}};
}
/** Observed active run-time per bucket, excluding time after delivery or observation ends. */
export function activeActivityRuns(runs:ActivityRun[],maxDay:number,count:number){
 const width=maxDay/count;
 return Array.from({length:count},(_,i)=>runs.filter(r=>Math.min(r.end,(i+1)*width)>i*width).length);
}
/** Capacity allocation conditional on observed active run-time, including waiting.
 * Partial endpoint buckets contribute only their observed duration.
 */
export function bucketActivity(runs:ActivityRun[],maxDay:number,count:number,activeOnly=true){
 const width=maxDay/count,values=Array.from({length:count},()=>Array<number>(activities.length).fill(0));
 if(!runs.length||!(width>0))return values;
 const capacity=Array.from({length:count},(_,i)=>activeOnly?runs.reduce((sum,r)=>sum+Math.max(0,Math.min(r.end,(i+1)*width)-i*width),0):width*runs.length);
 for(const r of runs)for(const a of r.intervals){
  const first=Math.max(0,Math.floor(a.start/width)),last=Math.min(count-1,Math.floor(a.end/width));
  for(let i=first;i<=last;i++){const overlap=Math.max(0,Math.min(a.end,r.end,(i+1)*width)-Math.max(a.start,i*width));if(capacity[i]>0)values[i][a.activity]+=100*overlap*(a.share??1)/capacity[i];}
 }
 return values;
}
