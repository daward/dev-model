import {check} from './common.js';
import type {ExpenditureSummary, InvestmentExecutionEvent, InvestmentListener, SimulationOptions} from './types.js';

/** Tracks paid effort and elapsed time, including unpaid waiting. */
export class Expenditure implements InvestmentListener {
  readonly limit: number;
  private readonly capacity: number;
  private readonly initialEffort: number;
  private readonly initialDay: number;
  private spent: number;
  private day: number;
  private firstBuild?: number;
  private resolutionSpent = 0;

  constructor(
    configuration: {
      readonly project: {
        readonly capacity: number;
        readonly actualScope: number;
      };
      readonly implementation: {
        readonly buildingRate: number;
      };
    },
    options: Pick<SimulationOptions, 'snapshot' | 'budget'>,
  ) {
    this.capacity = configuration.project.capacity;
    this.limit = options.budget ?? 10 * configuration.project.actualScope / configuration.implementation.buildingRate;
    this.spent = options.snapshot?.expenditure ?? 0;
    this.day = options.snapshot?.elapsedDays ?? this.spent / this.capacity;
    this.initialEffort = this.spent;
    this.initialDay = this.day;
  }

  onExecuted(event: InvestmentExecutionEvent): void {
    if (event.kind === 'question') {
      this.resolutionSpent += event.effort;
    }
  }

  get resolutionEffort(): number {
    return this.resolutionSpent;
  }

  get effort(): number {
    return this.spent;
  }

  get elapsedDays(): number {
    return this.day;
  }

  get effortSinceStart(): number {
    return this.spent - this.initialEffort;
  }

  get elapsedSinceStart(): number {
    return this.day - this.initialDay;
  }

  get workingDays(): number {
    return this.spent / this.capacity;
  }

  get workingDaysSinceStart(): number {
    return this.effortSinceStart / this.capacity;
  }

  recordFirstBuild(): void {
    this.firstBuild ??= this.spent;
  }

  summarize(
    breakdown: Omit<ExpenditureSummary,
      'total' | 'limit' | 'beforeFirstBuild' | 'includingRemainingBuild'>,
    remainingBuildEffort?: number,
  ): ExpenditureSummary {
    return {
      total: this.spent,
      limit: this.limit,
      ...breakdown,
      beforeFirstBuild: this.firstBuild ?? 0,
      ...(remainingBuildEffort !== undefined ? {
        includingRemainingBuild: this.spent + remainingBuildEffort,
      } : {}),
    };
  }

  spend<T>(effort: number, work: (days: number) => T): T {
    if (this.spent + effort > this.limit + 1e-8) {
      throw Error('resource limit');
    }
    const days = effort / this.capacity;
    const result = work(days);
    this.spent += effort;
    this.day += days;
    return result;
  }

  idleUntil(day: number, observe: (days: number) => void): number {
    const duration = Math.max(0, day - this.day);
    check(duration > 0, 'nonpositive idle');
    observe(duration);
    this.day += duration;
    return duration;
  }
}
