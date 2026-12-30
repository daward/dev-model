import {check} from './common/utils.js';
import {Channel, WORK_INTERVAL} from './common/types.js';
import {channelRecord, isExisting} from './common/channels.js';
import type {ExpenditureSummary, InvestmentSpendEvent, InvestmentStartedEvent, InvestmentListener, SimulationOptions, Snapshot, ResearchCheckpoint, SpendRequest} from './common/types.js';

/** Tracks paid team capacity, productive effort and elapsed time. */
export class Expenditure implements InvestmentListener {
  readonly limit: number;
  private readonly capacity: number;
  private readonly initialEffort: number;
  private readonly initialDay: number;
  private spent: number;
  private day: number;
  private firstBuild?: number;
  private resolutionSpent = 0;
  private buildingSpent = 0;
  private reviewSpent = 0;
  private idleSpent = 0;
  private readonly detectionByChannel = channelRecord(() => 0);
  private existingDetectionSpent = 0;
  private today = {building: 0, resolution: 0, review: 0, idle: 0,
    existingWhat: 0, futureWhat: 0, existingHow: 0, futureHow: 0};
  private futureDetectionSpent = 0;

  constructor(
    {
      configuration: {project: {capacity, actualScope}, implementation: {buildingRate}},
      options: {budget, snapshot},
    }: {
      configuration: {
        readonly project: {
          readonly capacity: number;
          readonly actualScope: number;
        };
        readonly implementation: {
          readonly buildingRate: number;
        };
      };
      options: Pick<SimulationOptions, 'snapshot' | 'budget'>;
    },
  ) {
    this.capacity = capacity;
    this.limit = budget ?? 10 * actualScope / buildingRate;
    this.spent = snapshot?.expenditure ?? 0;
    this.day = snapshot?.elapsedDays ?? this.spent / this.capacity;
    this.initialEffort = this.spent;
    this.initialDay = this.day;
  }

  onSpent({kind, effort, channel}: InvestmentSpendEvent): void {
    switch (kind) {
      case 'question':
        this.resolutionSpent += effort;
        this.today.resolution += effort;
        break;
      case 'implementation':
        this.buildingSpent += effort;
        this.today.building += effort;
        break;
      case 'codeReview':
        this.reviewSpent += effort;
        this.today.review += effort;
        break;
      case 'detection': {
        if (channel === undefined) {
          throw new Error('missing detection channel');
        }
        this.detectionByChannel[channel] += effort;
        const name = {
          [Channel.ExistingWhat]: 'existingWhat',
          [Channel.FutureWhat]: 'futureWhat',
          [Channel.ExistingHow]: 'existingHow',
          [Channel.FutureHow]: 'futureHow',
        } as const;
        this.today[name[channel]] += effort;
        if (isExisting(channel)) {
          this.existingDetectionSpent += effort;
        } else {
          this.futureDetectionSpent += effort;
        }
        break;
      }
    }
  }

  get buildingEffort(): number {
    return this.buildingSpent;
  }

  get reviewEffort(): number {
    return this.reviewSpent;
  }

  get detectionEffort() {
    return {
      existingDetection: this.existingDetectionSpent,
      futureDetection: this.futureDetectionSpent,
      existingWhatDetection: this.detectionByChannel[Channel.ExistingWhat],
      futureWhatDetection: this.detectionByChannel[Channel.FutureWhat],
      existingHowDetection: this.detectionByChannel[Channel.ExistingHow],
      futureHowDetection: this.detectionByChannel[Channel.FutureHow],
    };
  }

  checkAccounting(): void {
    check(Math.abs(this.effortSinceStart - this.buildingSpent -
        this.existingDetectionSpent - this.futureDetectionSpent -
        this.resolutionSpent - this.reviewSpent - this.idleSpent) < 1e-6, 'accounting');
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

  onExecutionStarted({kind}: InvestmentStartedEvent): void {
    if (kind === 'implementation') this.firstBuild ??= this.spent;
  }

  snapshot(): Pick<Snapshot, 'expenditure' | 'elapsedDays'> {
    return {expenditure: this.spent, elapsedDays: this.day};
  }

  checkpointState(): Pick<ResearchCheckpoint, 'expenditure' | 'buildingEffort' |
      'existingDetectionEffort' | 'futureDetectionEffort' | 'resolutionEffort' | 'reviewEffort'> {
    return {
      expenditure: this.spent,
      buildingEffort: this.buildingSpent,
      existingDetectionEffort: this.existingDetectionSpent,
      futureDetectionEffort: this.futureDetectionSpent,
      resolutionEffort: this.resolutionSpent,
      reviewEffort: this.reviewSpent,
    };
  }

  summarize(remainingBuildEffort?: number): ExpenditureSummary {
    return {
      total: this.spent,
      limit: this.limit,
      building: this.buildingSpent,
      resolution: this.resolutionSpent,
      idle: this.idleSpent,
      ...this.detectionEffort,
      beforeFirstBuild: this.firstBuild ?? 0,
      ...(remainingBuildEffort !== undefined ? {
        includingRemainingBuild: this.spent + remainingBuildEffort,
      } : {}),
    };
  }

  spend<T>({effort, work}: SpendRequest<T>): T {
    if (this.spent + effort > this.limit + 1e-8) {
      throw Error('resource limit');
    }
    const result = work();
    this.spent += effort;
    return result;
  }

  recordIdle(effort: number): void {
    this.spend({effort, work: () => {}});
    this.idleSpent += effort;
    this.today.idle += effort;
  }

  advanceInterval(): void {
    this.day += WORK_INTERVAL;
  }

  finishDay() {
    const effort = this.today;
    this.today = {building: 0, resolution: 0, review: 0, idle: 0,
      existingWhat: 0, futureWhat: 0, existingHow: 0, futureHow: 0};
    return effort;
  }

}
