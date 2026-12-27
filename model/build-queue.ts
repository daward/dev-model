import type {Config} from './config.js';
import {check,sum} from './common.js';
import {implementationComplexity,reviewCost} from './economics.js';
import type {NeedComplexity} from './economics.js';
import {Random,seedOf} from './random.js';

export interface BuildingUncertainty extends NeedComplexity {
    remaining: number;
    initial: number;
    built: number;
    spent: number;
}
export interface StoryResolution extends NeedComplexity {
    initial: number;
    built: number;
    effort: number;
}
/** Fixed modeling convention, not a tunable process or capability parameter. */
export const IMPLEMENTATION_NEED_MEAN=3;
/** Uniform +/-50%; independent of examination and building random streams. */
export function implementationExtent(seed:number,index:number,remaining:number):number {
    const fraction=new Random(seedOf(seed,1000033,index+311)).random();
    return Math.min(Math.max(0,remaining),IMPLEMENTATION_NEED_MEAN*(.5+fraction));
}
/** Remaining estimated scope is not a list of alignment needs. Items are opened only by detection or the resolution of detected consequences. */
export class BuildQueue {
    items: BuildingUncertainty[] = [];
    completed = 0;
    cancelled = 0;
    added = 0;
    resolved: StoryResolution[] = [];
    constructor(public remaining: number) {}
    get identified() { return sum(this.items.map(x=>x.remaining)); }
    get unidentified() { return Math.max(0,this.remaining-this.identified); }
    identifyFromDetection(amount:number,p:Config,scope:number) {
        const x=Math.min(amount,this.unidentified);
        if(x<=1e-9)return false;
        this.items.push({remaining:x,initial:x,built:0,spent:0,...implementationComplexity(p,x,scope)});
        this.added++;
        return true;
    }
    resize(target: number) {
        const delta=target-this.remaining;
        this.remaining=target;
        while(this.identified>target+1e-9){
            const x=this.items[this.items.length-1];
            x.remaining-=Math.min(x.remaining,this.identified-target);
            if(x.remaining<=1e-9){this.items.pop();this.cancelled++;}
        }
        return Math.max(0,delta);
    }
    consume(amount: number, effort: number) {
        const x=this.items[0];
        check(!!x&&amount<=x.remaining+1e-8,'implementation need balance');
        x.remaining-=amount;this.remaining-=amount;x.built+=amount;x.spent+=effort;
        if(x.remaining<=1e-9){
            this.items.shift();this.completed++;
            this.resolved.push({initial:x.initial,built:x.built,effort:x.spent,requirements_complexity:x.requirements_complexity,code_complexity:x.code_complexity});
            return true;
        }
        return false;
    }
    copy() { const q = new BuildQueue(this.remaining); q.items = this.items.map(x => ({ ...x })); q.completed = this.completed; q.cancelled = this.cancelled; q.added = this.added; q.resolved = this.resolved.map(x => ({ ...x })); return q; }
}
/** Approximate review expenditure in economic projections, using actionable extent rather than ticket size. */
export function projectedReviewCost(p:Config,remaining:number,amount:number,scope:number):number {
    const extent=Math.min(IMPLEMENTATION_NEED_MEAN,remaining);
    return extent>1e-9?reviewCost(p,extent,implementationComplexity(p,extent,scope))*amount/extent:0;
}
