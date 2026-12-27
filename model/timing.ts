import type {Config,Mark} from './config.js';
import type {Options} from './types.js';
import {best} from './common.js';
import {decay,uncertaintyShare,isExisting,examinationSize,questionComplexity,resolutionWork,affectedWork,invalidatedWork,flow,detectionRate,detectionCost,detectionSensitivity,ids} from './economics.js';
import {prior} from './random.js';
import {projectedReviewCost} from './build-queue.js';
import {accept} from './acceptance.js';

export type Candidate = {
    kind: 'review' | 'resolve';
    j: number;
    x: number;
    item?: Mark;
    net: number;
    benefit: number;
    cost: number;
};
// Repeated-examination deterministic dynamic program. A numerical state grid
// approximates expected remaining expense for each what/how confidence pair.
// The live simulation never changes its discovery or cost mechanics.
type RepeatedTimingPlan={
    choice:(A:number,W:number,h0:number,h1:number,step:number,otherCost:(effort:number)=>number)=>Candidate|undefined;
    waitCost:(A:number,W:number,h0:number,h1:number,step:number)=>(effort:number)=>number;
};
const repeatedPlanCache=new Map<string,RepeatedTimingPlan>();
export function repeatedTimingPlan(p:Config,total:number,j0:number):RepeatedTimingPlan{
    const key=JSON.stringify([p,total,j0]);
    const cached=repeatedPlanCache.get(key);if(cached)return cached;
    const j1=j0+1, N=64, M=32, stride=M+1, cells=stride*stride;
    const a=decay(p)[j0]/p.R, goal=-Math.log(p.CG)*uncertaintyShare;
    const maxH=Math.max(4,p.density*total+4*a*total/p.kB);
    const floor=goal/4, logStep=Math.log1p(maxH/floor)/M;
    const H=Array.from({length:stride},(_,i)=>floor*Math.expm1(i*logStep));
    const V=new Float64Array((N+1)*cells);
    const m=Array.from({length:5},(_,j)=>prior(p,j));
    const factors=[.125,.25,.5,1,2,4];
    const sensitivity=(j:number)=>detectionSensitivity(p,j);
    const relevant=(j:number,A:number)=>isExisting(j)?A:Math.max(0,total-A);
    const qsize=(j:number,A:number)=>examinationSize(relevant(j,A),questionComplexity(p,j));
    const response=(j:number,A:number)=>{
        const resolve=p.fR+resolutionWork(p,j,relevant(j,A))/p.kR;
        const c=questionComplexity(p,j), severity=m[j][2];
        const need=(p.thetaR*resolve*p.kB-m[j][1])/Math.max(1e-12,severity);
        let at=A;
        if(need>affectedWork(relevant(j,A),c)){
            if(isExisting(j)){const crossing=need<=1?need:c>0?Math.pow(need,1/c):Infinity;at=Math.min(total,Math.max(A,crossing));}
            else at=total;
        }
        // In permissive delivery, a known question may remain unresolved
        // if the same resolution eligibility rule never makes it worthwhile.
        // Its estimated corrective building, not its unspent resolution
        // expense, then contributes to the adjusted delivery objective.
        if(p.release_rule==='permissive'&&at===total&&
            (invalidatedWork(p,j,isExisting(j)?total:0,severity)+m[j][1])/p.kB<=p.thetaR*resolve)
            return invalidatedWork(p,j,total,severity)/p.kB;
        return resolve+invalidatedWork(p,j,at,severity)/p.kB;
    };
    function interp(t:number,x:number,y:number):number{
        const u=Math.max(0,Math.log1p(Math.max(0,x)/floor)/logStep),v=Math.max(0,Math.log1p(Math.max(0,y)/floor)/logStep);
        const i=Math.min(M-1,Math.floor(u)),j=Math.min(M-1,Math.floor(v)),f=u-i,g=v-j,k=t*cells+i*stride+j;
        return (1-f)*((1-g)*V[k]+g*V[k+1])+f*((1-g)*V[k+stride]+g*V[k+stride+1]);
    }
    function atProgress(A:number,x:number,y:number):number{
        const z=Math.max(0,Math.min(N,A/total*N)),i=Math.min(N-1,Math.floor(z)),f=z-i;
        return (1-f)*interp(i,x,y)+f*interp(i+1,x,y);
    }
    // The terminal calculation uses mandatory, unweighted examination expense and
    // expected corrective building remaining below the confidence threshold.
    const terminal=(j:number,h:number)=>{
        const s=qsize(j,total),effort=accept(p,s,h,j,goal);
        if(!Number.isFinite(effort))return 50*total/p.kB;
        const f=detectionCost(p,j),b=detectionRate(p,j)/s;
        const [left,removed]=effort>0?flow(h+a*f,a,b,Math.max(0,effort-f)):[h,0];
        return effort+removed/m[j][0]*response(j,total)+left/m[j][0]*invalidatedWork(p,j,total,m[j][2])/p.kB;
    };
    for(let i=0;i<=M;i++)for(let k=0;k<=M;k++)V[N*cells+i*stride+k]=terminal(j0,H[i])+terminal(j1,H[k]);
    function transitions(A:number,b:number){
        const end=Math.min(total,A+b), spend=b/p.kB+(p.reviewRequired?projectedReviewCost(p,total-A,b,total):0);
        const drift=a*spend, transfer=p.risk_transfer_on_build?Math.min(1,b/Math.max(1e-9,total-A)):0;
        const codeRate=p.reviewRequired?(p.kDB??5):(p.kDB??detectionRate(p,3)*(p.incidentalScale??1));
        const incidental=j0===3?(-Math.expm1(b*Math.log1p(-p.betaB*(-Math.expm1(-codeRate/p.kB/qsize(3,end)))))):0;
        const incidentalCost=j0===3?response(2,end)/m[2][0]:0;
        const rr=[response(j0,A)/m[j0][0],response(j1,A)/m[j1][0]], beta=[detectionRate(p,j0)/qsize(j0,A),detectionRate(p,j1)/qsize(j1,A)];
        const choices=[{j:-1,x:0,expense:0,f:0,beta:0,drift:0,rr:0}];
        for(const [k,j] of [j0,j1].entries())for(const factor of factors){
            const x=factor/beta[k],f=detectionCost(p,j);
            choices.push({j,x,expense:sensitivity(j)*(f+x),f,beta:beta[k],drift:a*(f+x),rr:rr[k]});
        }
        return {choices,advance:(h0:number,h1:number,c:typeof choices[number]):[number,number,number]=>{
            let x=h0,y=h1,cost=c.expense;
            if(c.j>=0){
                const h=c.j===j0?x:y, [after,removed]=flow(h+a*c.f,a,c.beta,c.x);
                if(c.j===j0){x=after;y+=c.drift;}else{x+=A>0||p.CI0!==null?c.drift:0;y=after;}
                cost+=removed*c.rr;
            }
            x+=drift;
            if(j0===0&&p.action_dependent_decay)x+=Math.max(0,drift+Math.exp(-y)*Math.expm1(-drift));
            y+=drift;const moved=y*transfer;x+=moved;y-=moved;
            const removed=x*incidental;x-=removed;cost+=removed*incidentalCost;
            return [x,y,cost];
        }};
    }
    const step=total/N;
    for(let t=N-1;t>=0;t--){
        const tr=transitions(t*step,step);
        for(let i=0;i<=M;i++)for(let k=0;k<=M;k++){
            let best=Infinity;
            for(const c of tr.choices){const [x,y,cost]=tr.advance(H[i],H[k],c);const val=cost+interp(t+1,x,y);if(val<best)best=val;}
            V[t*cells+i*stride+k]=best;
        }
    }
    const result:RepeatedTimingPlan={
      waitCost:(A,W,h0,h1,b)=>{
        A=Math.max(0,Math.min(total-1e-9,A));b=Math.min(W,b,total-A);
        const tr=transitions(A,b);
        return effort=>{
            // Detection in the other pair consumes calendar time here too.
            // Both hazards drift before the projected next build step.
            const [x,y,cost]=tr.advance(h0+(A>0||p.CI0!==null?a*effort:0),h1+a*effort,tr.choices[0]);
            return cost+atProgress(A+b,x,y);
        };
      },
      choice:(A,W,h0,h1,b,otherCost)=>{
        // Re-evaluate the immediate decision at the live observed position,
        // rather than only allowing examination at grid boundaries.
        A=Math.max(0,Math.min(total-1e-9,A));b=Math.min(W,b,total-A);
        const tr=transitions(A,b),base=tr.advance(h0,h1,tr.choices[0]),wait=base[2]+atProgress(A+b,base[0],base[1]),otherWait=otherCost(0);
        let result:Candidate|undefined;
        for(const c of tr.choices.slice(1)){
            const [x,y,cost]=tr.advance(h0,h1,c),val=cost+atProgress(A+b,x,y),otherVal=otherCost(c.f+c.x),net=wait-val+(otherWait-otherVal);
            if(net>1e-9&&(!result||net>result.net))result={kind:'review',j:c.j,x:c.x,net,benefit:wait+otherWait,cost:val+otherVal};
        }
        return result;
    }};
    if(repeatedPlanCache.size>=32)repeatedPlanCache.delete(repeatedPlanCache.keys().next().value!);
    repeatedPlanCache.set(key,result);return result;
}
export function analyticReview(W:number, p:Config, T:number, A:number, H:number[], d:number[], m:number[][], q:number[], gated:boolean, reviewRate:number, timingAnalytic:Options["timingAnalytic"]):Candidate|undefined{
        if(W<=1e-9)return undefined;
        const rate=d.map(v=>v/p.R), target=-Math.log(p.CG)*uncertaintyShare;
        const theta=(j:number)=>detectionSensitivity(p,j);
        const relevant=(j:number,a:number)=>isExisting(j)?a:Math.max(0,T-a);
        const size=(j:number,a:number)=>examinationSize(relevant(j,a),questionComplexity(p,j));
        const questionCost=(j:number,a:number)=>{
            const resolve=p.fR+resolutionWork(p,j,relevant(j,a))/p.kR;
            let at=a;
            if(timingAnalytic==='resolution-aware'){
                // Preserve the real resolution rule. A discovery does not
                // necessarily mean immediate resolution; its resolution
                // effort is fixed at discovery while affected work can grow.
                const need=(p.thetaR*resolve*p.kB-m[j][1])/m[j][2];
                const complexity=questionComplexity(p,j);
                if(need>affectedWork(relevant(j,a),complexity)){
                    if(isExisting(j)){
                        // Invert affectedWork(s,c)=min(s,s^c).
                        const crossing=need<=1?need:complexity>0?Math.pow(need,1/complexity):Infinity;
                        at=Math.min(T,Math.max(a,crossing));
                    }else at=T; // future-work value only falls as it is built
                }
            }
            return resolve+invalidatedWork(p,j,at,m[j][2])/p.kB;
        };
        function projectedBuild(h:number[],a:number,b:number):{h:number[];cost:number}{
            if(b<=0)return {h:h.slice(),cost:0};
            const cost=b/p.kB+(gated?projectedReviewCost(p,T-a,b,T):0);
            const next=h.map((v,j)=>v+rate[j]*cost);
            if(p.action_dependent_decay){const dt=rate[1]*cost;next[0]+=Math.max(0,dt+Math.exp(-h[1])*Math.expm1(-dt));}
            if(p.risk_transfer_on_build){const f=Math.min(1,b/Math.max(1e-9,T-a));for(const j of [1,4]){const moved=next[j]*f;next[j]-=moved;next[j-1]+=moved;}}
            // Expected incidental acquisition, aggregated at the end of this
            // projected build segment; its actual execution is unchanged.
            const r=gated?reviewRate:(p.kDB??detectionRate(p,3)*(p.incidentalScale??1));
            const found=next[3]*(-Math.expm1(b*Math.log1p(-p.betaB*(-Math.expm1(-r/p.kB/size(3,a+b))))));
            next[3]-=found;
            return {h:next,cost:found/q[2]*questionCost(2,a+b)};
        }
        function projectedExam(h:number[],a:number,j:number,x:number):{h:number[];cost:number}{
            const f=detectionCost(p,j),b=detectionRate(p,j)/size(j,a);
            const next=h.map((v,k)=>v+rate[k]*(f+x));
            const [after,removed]=flow(h[j]+rate[j]*f,rate[j],b,x);
            next[j]=after;
            // Every discovered question has resolution effort and expected
            // invalidation in the engine, including future-channel questions.
            // Actual required scope is fixed, so newly understood scope is
            // not counted as either new expenditure or an avoidable loss.
            return {h:next,cost:theta(j)*(f+x)+removed/q[j]*questionCost(j,a)};
        }
        function releaseCost(h:number[],a:number):number{
            let result=0;
            // Independent-channel approximation to the release planner.
            // Match the half-target for each channel; include latent building
            // repair below the confidence threshold, as the release audit does.
            for(const j of ids){
                const effort=accept(p,size(j,a),h[j],j,target);
                if(!Number.isFinite(effort))return Infinity;
                const f=detectionCost(p,j),b=detectionRate(p,j)/size(j,a);
                const [remaining,removed]=effort>0?flow(h[j]+rate[j]*f,rate[j],b,Math.max(0,effort-f)):[h[j],0];
                // Mandatory release is not a discretionary examination decision.
                // Its expenditure is real and does not change with sensitivity.
                result+=effort+removed/q[j]*questionCost(j,a)+remaining/q[j]*invalidatedWork(p,j,a,m[j][2])/p.kB;
            }
            return result;
        }
        const done=projectedBuild(H,A,W);
        const omit=done.cost+releaseCost(done.h,T);
        // Candidate timing grid is a numerical search, not a schedule.
        // A near-term step and progressively larger delays up to completion.
        const delays=[0,Math.min(W,1),...Array.from({length:7},(_,i)=>W*(i+1)/8)].filter(b=>b<W-1e-9);
        const states=delays.map(delay=>({delay,...projectedBuild(H,A,delay)}));
        let chosen:Candidate|undefined;
        for(const j of ids){
            let now=Infinity,bestLater=omit,nowX=0;
            for(const st of states){
                const a=A+st.delay, b=detectionRate(p,j)/size(j,a);
                if(st.h[j]<=1e-12)continue;
                for(const factor of [.125,.25,.5,1,2,4]){
                    const x=factor/b,exam=projectedExam(st.h,a,j,x),finish=projectedBuild(exam.h,a,W-st.delay);
                    const cost=st.cost+exam.cost+finish.cost+releaseCost(finish.h,T);
                    if(st.delay===0){if(cost<now){now=cost;nowX=x;}}
                    else bestLater=Math.min(bestLater,cost);
                }
            }
            const net=bestLater-now;
            if(net>1e-9&&nowX>0&&(!chosen||net>chosen.net))chosen={kind:'review',j,x:nowX,net,benefit:bestLater,cost:now};
        }
        return chosen;
    }
export function repeatedReview(W:number,p:Config,T:number,startT:number,A:number,H:number[],step:number):Candidate|undefined{
        if(W<=1e-9)return undefined;
        // Quantize the observed estimate to 64 numerical intervals for reusable tables.
        // This is independent of work-item boundaries and review policy.
        const grid=Math.max(1,startT/64),total=Math.max(grid,Math.ceil(T/grid)*grid);
        const plans=[0,3].map(j=>repeatedTimingPlan(p,total,j));
        const choices=[0,3].map((j,i)=>{
            const k=j===0?3:0, other=plans[1-i];
            // Independent timing tables are an approximation; score live
            // decisions across both pairs, including the other pair's decay.
            const otherCost=other.waitCost(A,W,H[k],H[k+1],step);
            return plans[i].choice(A,W,H[j],H[j+1],step,otherCost);
        }).filter((x):x is Candidate=>!!x);
        return best(choices,c=>[c.net]);
    }
