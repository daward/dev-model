import {check, sum} from './common.js';
import type {ImplementationNeed, ResolutionContext, StoryResolution} from './types.js';

/** Execution progress is separate from the immutable alignment need. */
interface ImplementationProgress {
  need: ImplementationNeed;
  remaining: number;
  initial: number;
  built: number;
  effort: number;
}

/** Remaining estimated scope is not a list of alignment needs. */
export class BuildQueue {
  #items: ImplementationProgress[] = [];
  completed = 0;
  cancelled = 0;
  added = 0;
  resolved: StoryResolution[] = [];

  constructor(public remaining: number) {}

  get count(): number {
    return this.#items.length;
  }

  get identified(): number {
    return sum(this.#items.map(item => item.remaining));
  }

  get unidentified(): number {
    return Math.max(0, this.remaining - this.identified);
  }

  add(need: ImplementationNeed, context: ResolutionContext) {
    check(need.kind === 'implementation', 'implementation need required');
    const amount = Math.min(
      need.resolve(context).implementationAdded, this.unidentified);
    if (amount <= 1e-9) {
      return undefined;
    }

    const identified = need.limitTo(amount);
    this.#items.push({
      need: identified, remaining: amount, initial: amount, built: 0, effort: 0,
    });
    this.added++;
    return {size: amount, ...identified.complexity};
  }

  resize(target: number) {
    const active = this.#items[0];
    const increase = Math.max(0, target - this.remaining);
    this.remaining = target;
    while (this.identified > target + 1e-9) {
      const item = this.#items[this.#items.length - 1];
      item.remaining -= Math.min(item.remaining, this.identified - target);
      if (item.remaining <= 1e-9) {
        this.#items.pop();
        this.cancelled++;
      }
    }
    const cancelledActive = active && !this.#items.includes(active)
      ? active.need.complexity : undefined;
    return {increase, cancelledActive};
  }

  nextInvestment(): ImplementationNeed | undefined {
    return this.#items[0]?.need;
  }

  availableInvestments(): ImplementationNeed[] {
    const active = this.#items[0];
    if (active && active.built > 0) {
      // Finish a partially implemented need before starting another, so its
      // accumulated review effort and progress stay together.
      return [active.need];
    }
    return this.#items.map(item => item.need);
  }

  select(need: ImplementationNeed): void {
    const index = this.#items.findIndex(item => item.need === need);
    check(index >= 0 && (index === 0 || this.#items[0].built === 0),
      'implementation need is not available');
    if (index > 0) {
      const item = this.#items[index];
      this.#items.splice(index, 1);
      this.#items.unshift(item);
    }
  }

  nextAmount(limit: number): number {
    const item = this.#items[0];
    check(!!item && item.remaining > 1e-9,
      'building requires detected implementation work');
    return Math.min(limit, item.remaining);
  }

  nextBuild(limit: number, context: ResolutionContext) {
    const item = this.#items[0];
    check(!!item && item.remaining > 1e-9,
      'building requires detected implementation work');
    const amount = Math.min(limit, item.remaining);
    const total = item.need.resolve(context).implementationAdded;
    return {amount, cost: item.need.cost() * (amount / total)};
  }

  consume(amount: number, effort: number): StoryResolution | undefined {
    const item = this.#items[0];
    check(!!item && amount <= item.remaining + 1e-8,
      'implementation need balance');
    item.remaining -= amount;
    item.built += amount;
    item.effort += effort;
    this.remaining -= amount;
    if (item.remaining > 1e-9) {
      return undefined;
    }

    this.#items.shift();
    this.completed++;
    const resolution = {
      initial: item.initial,
      built: item.built,
      effort: item.effort,
      ...item.need.complexity,
    };
    this.resolved.push(resolution);
    return resolution;
  }

  copy(): BuildQueue {
    const queue = new BuildQueue(this.remaining);
    // Needs are immutable; only execution progress is copied.
    queue.#items = this.#items.map(item => ({...item}));
    queue.completed = this.completed;
    queue.cancelled = this.cancelled;
    queue.added = this.added;
    queue.resolved = this.resolved.map(item => ({...item}));
    return queue;
  }
}
