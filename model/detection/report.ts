import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord} from '../common/channels.js';
import {sum} from '../common/utils.js';
import type {ConfidenceSummary, ReviewSummary, TimingSummary, InvestmentListener, InvestmentStartedEvent, CodeReviewExecutedEvent, Project} from '../common/types.js';
import type {DetectionChannel} from './channel.js';
import type {ChannelValues} from '../common/types.js';

/** Observations of confidence and discoveries, not detection decisions. */
export class DetectionReport implements InvestmentListener {
  private existingConfidenceIntegral = 0;
  private futureConfidenceIntegral = 0;
  private existingGapIntegral = 0;
  private futureGapIntegral = 0;
  private firstBuildConfidence?: number;

  private readonly channels: Readonly<ChannelValues<DetectionChannel>>;
  private readonly project: Pick<Project, 'understoodScope' | 'existingConfidence' | 'futureConfidence'>;

  constructor(
    {channels, project}: {
      channels: Readonly<ChannelValues<DetectionChannel>>;
      project: Pick<Project, 'understoodScope' | 'existingConfidence' | 'futureConfidence'>;
    },
  ) {
    this.channels = channels;
    this.project = project;
  }

  onExecutionStarted({kind}: InvestmentStartedEvent): void {
    if (kind === 'implementation') {
      this.firstBuildConfidence ??= this.project.futureConfidence;
    }
  }

  summarizeConfidence({elapsedDays, hasElapsed}: {elapsedDays: number; hasElapsed: boolean}): ConfidenceSummary {
    return {
      existing: this.project.existingConfidence,
      future: this.project.futureConfidence,
      existingWhat: this.channels[Channel.ExistingWhat].confidence,
      existingHow: this.channels[Channel.ExistingHow].confidence,
      futureWhat: this.channels[Channel.FutureWhat].confidence,
      futureHow: this.channels[Channel.FutureHow].confidence,
      meanExisting: hasElapsed ? this.existingConfidenceIntegral / elapsedDays : 1,
      meanFuture: hasElapsed ? this.futureConfidenceIntegral / elapsedDays : 1,
      existingGap: this.existingGapIntegral,
      futureGap: this.futureGapIntegral,
      futureBeforeFirstBuild: this.firstBuildConfidence ?? this.project.futureConfidence,
    };
  }

  summarizeTiming(): TimingSummary | undefined {
    const channels = detectionChannels.map(id => this.channels[id]);
    if (!channels.some(channel => channel.snapshotSchedule() !== undefined)) {
      return undefined;
    }
    return {scheduledDetections: sum(channels.map(({scheduledDetections}) => scheduledDetections))};
  }

  get discoverySummary() {
    const discoveries = channelRecord(channel => this.channels[channel].discoveredQuestions);
    const feedback = this.channels[Channel.ExistingHow].discoveredFeedbackQuestions;
    return {
      discovered: sum(Object.values(discoveries)) + feedback,
      existingQuestions: discoveries[Channel.ExistingWhat] + feedback +
          discoveries[Channel.ExistingHow],
      futureQuestions: discoveries[Channel.FutureWhat] + discoveries[Channel.FutureHow],
      codeReviewQuestions: feedback,
      existingWhat: discoveries[Channel.ExistingWhat],
      futureWhat: discoveries[Channel.FutureWhat],
      existingHow: discoveries[Channel.ExistingHow],
      futureHow: discoveries[Channel.FutureHow],
    };
  }

  observe<T>({days, action}: {days: number; action: () => T}): T {
    const existing = this.project.existingConfidence;
    const future = this.project.futureConfidence;
    const result = action();
    const scope = this.project.understoodScope;
    const averageExisting = (existing + this.project.existingConfidence) / 2;
    const averageFuture = (future + this.project.futureConfidence) / 2;
    this.existingConfidenceIntegral += days * averageExisting;
    this.futureConfidenceIntegral += days * averageFuture;
    this.existingGapIntegral += days * scope * (1 - averageExisting);
    this.futureGapIntegral += days * scope * (1 - averageFuture);
    return result;
  }

}

/** Observes review completion and unaccepted work over time. */
export class ReviewReport implements InvestmentListener<CodeReviewExecutedEvent> {
  private batches = 0;
  private idleDays = 0;
  private peakPending: number;
  private pendingArea = 0;

  private readonly project: Project;

  constructor({project, initialPending}: {project: Project; initialPending: number}) {
    this.project = project;
    this.peakPending = initialPending;
  }

  onExecuted(): void {
    this.batches++;
  }

  observeInterval<T>({days, idle, action}: {days: number; idle: boolean; action: () => T}): T {
    this.pendingArea += this.project.pendingWork * days;
    if (idle) {
      this.idleDays += days;
    }
    const result = action();
    this.peakPending = Math.max(this.peakPending, this.project.pendingWork);
    return result;
  }

  summarize({elapsedDays, effort}: {elapsedDays: number; effort: number}): ReviewSummary {
    return {
      effort,
      idleDays: this.idleDays,
      batches: this.batches,
      peakPending: this.peakPending,
      meanPending: this.pendingArea / Math.max(1e-12, elapsedDays),
      pendingWork: this.project.pendingWork,
    };
  }
}
