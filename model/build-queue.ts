import type { Config } from './config.js';
import { check, sum } from './common.js';
import { implementationComplexity, reviewCost } from './economics.js';
import type { NeedComplexity } from './economics.js';
import { Random, seedOf } from './random.js';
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
export const IMPLEMENTATION_NEED_MEAN = 3;
/** Uniform +/-50%; independent of examination and building random streams. */
export function implementationExtent(seed: number, index: number, remaining: number): number {
    const fraction = new Random(seedOf(seed, 1000033, index + 311)).random();
    return Math.min(Math.max(0, remaining), IMPLEMENTATION_NEED_MEAN * (.5 + fraction));
}
/** Remaining estimated scope is not a list of alignment needs. Items are opened only by detection or the resolution of detected consequences. */
export class BuildQueue {
    items: BuildingUncertainty[] = [];
    completed = 0;
    cancelled = 0;
    added = 0;
    resolved: StoryResolution[] = [];
    constructor(public remaining: number) { }
    get identified() {
        return sum(this.items.map(x => x.remaining));
    }
    get unidentified() {
        return Math.max(0, this.remaining - this.identified);
    }
    identifyFromDetection(amount: number, configuration: Config, scope: number) {
        const identifiedAmount = Math.min(amount, this.unidentified);
        if (identifiedAmount <= 1e-9) {
            return false;
        }
        this.items.push({
            remaining: identifiedAmount,
            initial: identifiedAmount,
            built: 0,
            spent: 0,
            ...implementationComplexity(configuration, identifiedAmount, scope)
        });
        this.added++;
        return true;
    }
    resize(target: number) {
        const delta = target - this.remaining;
        this.remaining = target;
        while (this.identified > target + 1e-9) {
            const item = this.items[this.items.length - 1];
            item.remaining -= Math.min(item.remaining, this.identified - target);
            if (item.remaining <= 1e-9) {
                this.items.pop();
                this.cancelled++;
            }
        }
        return Math.max(0, delta);
    }
    consume(amount: number, effort: number) {
        const item = this.items[0];
        check(!!item && amount <= item.remaining + 1e-8, 'implementation need balance');
        item.remaining -= amount;
        this.remaining -= amount;
        item.built += amount;
        item.spent += effort;
        if (item.remaining <= 1e-9) {
            this.items.shift();
            this.completed++;
            this.resolved.push({
                initial: item.initial,
                built: item.built,
                effort: item.spent,
                requirements_complexity: item.requirements_complexity,
                code_complexity: item.code_complexity
            });
            return true;
        }
        return false;
    }
    copy() {
        const queue = new BuildQueue(this.remaining);
        queue.items = this.items.map(x => ({ ...x }));
        queue.completed = this.completed;
        queue.cancelled = this.cancelled;
        queue.added = this.added;
        queue.resolved = this.resolved.map(x => ({ ...x }));
        return queue;
    }
}
/** Approximate review expenditure in economic projections, using actionable extent rather than ticket size. */
export function projectedReviewCost(configuration: Config, remaining: number, amount: number, scope: number): number {
    const extent = Math.min(IMPLEMENTATION_NEED_MEAN, remaining);
    return extent > 1e-9 ? reviewCost(configuration, extent, implementationComplexity(configuration, extent, scope)) * amount / extent : 0;
}
