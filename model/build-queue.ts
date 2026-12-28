import type {Config} from './config.js';
import {check, sum} from './common.js';
import {
  ImplementationNeed,
  implementationComplexity,
  IMPLEMENTATION_NEED_MEAN,
} from './alignment-need.js';
import type {StoryResolution} from './alignment-need.js';
import {reviewCost} from './economics.js';
/** Remaining estimated scope is not a list of alignment needs. Items are opened only by detection or the resolution of detected consequences. */
export class BuildQueue {
  items: ImplementationNeed[] = [];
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
  add(need: ImplementationNeed): boolean {
    const amount = Math.min(need.remaining, this.unidentified);
    if (amount <= 1e-9) {
      return false;
    }
    need.cancel(need.remaining - amount);
    this.items.push(need);
    this.added++;
    return true;
  }
  resize(target: number) {
    const delta = target - this.remaining;
    this.remaining = target;
    while (this.identified > target + 1e-9) {
      const item = this.items[this.items.length - 1];
      item.cancel(Math.min(item.remaining, this.identified - target));
      if (item.remaining <= 1e-9) {
        this.items.pop();
        this.cancelled++;
      }
    }
    return Math.max(0, delta);
  }
  consume(amount: number, effort: number) {
    const item = this.items[0];
    check(
      !!item && amount <= item.remaining + 1e-8,
      'implementation need balance'
    );
    item.consume(amount, effort);
    this.remaining -= amount;
    if (item.remaining <= 1e-9) {
      this.items.shift();
      this.completed++;
      this.resolved.push(item.storyResolution());
      return true;
    }
    return false;
  }
  copy() {
    const queue = new BuildQueue(this.remaining);
    queue.items = this.items.map(item => item.copy());
    queue.completed = this.completed;
    queue.cancelled = this.cancelled;
    queue.added = this.added;
    queue.resolved = this.resolved.map(x => ({ ...x }));
    return queue;
  }
}
/** Approximate review expenditure in economic projections, using actionable extent rather than ticket size. */
export function projectedReviewCost(
  configuration: Config,
  remaining: number,
  amount: number,
  scope: number
): number {
  const extent = Math.min(IMPLEMENTATION_NEED_MEAN, remaining);
  return extent > 1e-9
    ? reviewCost(
      configuration,
      extent,
      implementationComplexity(configuration, extent, scope)
    )
    * amount
    / extent
    : 0;
}
