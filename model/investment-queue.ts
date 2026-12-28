import {bestBy, check, sum} from './common.js';
import type {
  AlignmentNeed,
  ImplementationNeed,
  Investment,
  InvestmentQueueSnapshot,
  StoryResolution,
} from './types.js';

interface DetectionInvestments {
  readonly opportunities: readonly Investment[];
  readonly acquisition?: Investment;
}

/** All available investments, including persistent detection opportunities. */
export class InvestmentQueue {
  private readonly implementations: ImplementationNeed[];
  private readonly openQuestions: AlignmentNeed[];
  private completedCount: number;
  private cancelledCount: number;
  private addedCount: number;
  private readonly completedStories: StoryResolution[];

  constructor(
    questions: AlignmentNeed[],
    private readonly detections: DetectionInvestments,
    snapshot?: InvestmentQueueSnapshot,
  ) {
    this.openQuestions = questions.slice();
    this.implementations = snapshot?.implementations.map(need => need.copy()) ?? [];
    this.completedCount = snapshot?.completed ?? 0;
    this.cancelledCount = snapshot?.cancelled ?? 0;
    this.addedCount = snapshot?.added ?? 0;
    this.completedStories = snapshot?.resolved.map(story => ({...story})) ?? [];
  }

  get questions(): readonly AlignmentNeed[] {
    return this.openQuestions;
  }

  get implementationCount(): number {
    return this.implementations.length;
  }

  get identifiedWork(): number {
    return sum(this.implementations.map(need => need.remaining));
  }

  get implementationCompleted(): number {
    return this.completedCount;
  }

  get implementationCancelled(): number {
    return this.cancelledCount;
  }

  get implementationAdded(): number {
    return this.addedCount;
  }

  get implementationResolutions(): StoryResolution[] {
    return this.completedStories.map(story => ({...story}));
  }

  addQuestion(need: AlignmentNeed): void {
    this.openQuestions.push(need);
  }

  removeQuestion(need: AlignmentNeed): void {
    const index = this.openQuestions.indexOf(need);
    check(index >= 0, 'question is not queued');
    this.openQuestions.splice(index, 1);
  }

  addImplementation(need: ImplementationNeed, available: number) {
    const amount = Math.min(need.remaining, available);
    if (amount <= 1e-9) {
      return undefined;
    }
    const identified = need.limitTo(amount);
    this.implementations.push(identified);
    this.addedCount++;
    return {size: amount, ...identified.complexity};
  }

  /** Cancel or trim identified implementation when understood scope shrinks. */
  resizeImplementation(target: number) {
    const active = this.implementations[0];
    while (this.identifiedWork > target + 1e-9) {
      const need = this.implementations[this.implementations.length - 1];
      need.reduceRemaining(Math.min(need.remaining, this.identifiedWork - target));
      if (need.remaining <= 1e-9) {
        this.implementations.pop();
        this.cancelledCount++;
      }
    }
    return active && !this.implementations.includes(active) ? active.complexity : undefined;
  }

  private availableImplementation(): readonly ImplementationNeed[] {
    const active = this.implementations[0];
    // Keep partial implementation and its pending review together.
    return active?.started ? [active] : this.implementations;
  }

  prepareImplementation(need: ImplementationNeed, limit: number): number {
    const index = this.implementations.indexOf(need);
    check(index >= 0 && (index === 0 || !this.implementations[0].started),
      'implementation need is not available');
    if (index > 0) {
      this.implementations.splice(index, 1);
      this.implementations.unshift(need);
    }
    check(need.remaining > 1e-9, 'building requires detected implementation work');
    return Math.min(limit, need.remaining);
  }

  completeImplementation(need: ImplementationNeed, resolution: StoryResolution): void {
    check(this.implementations[0] === need && need.remaining <= 1e-9,
      'implementation need is not complete');
    this.implementations.shift();
    this.completedCount++;
    this.completedStories.push(resolution);
  }

  best(allowDetection: boolean, allowImplementation: boolean): Investment | undefined {
    const investments: Investment[] = [];
    if (allowImplementation) {
      investments.push(...this.availableImplementation());
    }
    if (allowDetection) {
      investments.push(...this.detections.opportunities);
    }
    investments.push(...this.openQuestions);
    const ranked = investments.map(investment => ({
      investment,
      value: investment.economicValue(),
    })).filter(option => option.value > 0)
      .sort((left, right) => right.value - left.value);
    return ranked[0]?.investment;
  }

  /** Acquiring work is required when no identified implementation remains. */
  acquisition(remaining: number): Investment | undefined {
    return remaining > 1e-9 && this.identifiedWork <= 1e-9
      ? this.detections.acquisition : undefined;
  }

  scheduled(): Investment | undefined {
    return bestBy(this.detections.opportunities, investment => investment.economicValue());
  }

  nextImplementation(): ImplementationNeed | undefined {
    return this.implementations[0];
  }

  snapshot(): InvestmentQueueSnapshot {
    return {
      implementations: this.implementations.map(need => need.copy()),
      completed: this.completedCount,
      cancelled: this.cancelledCount,
      added: this.addedCount,
      resolved: this.implementationResolutions,
    };
  }
}
