import {Channel, channelRecord, isExisting} from '../types.js';
import type {ConfidenceSummary} from '../types.js';
import type {ProjectConfidence} from './confidence.js';

/** Observations of confidence and detection expenditure, not detection decisions. */
export class DetectionReport {
  private existingConfidenceIntegral = 0;
  private futureConfidenceIntegral = 0;
  private existingGapIntegral = 0;
  private futureGapIntegral = 0;
  private firstBuildConfidence?: number;
  private readonly effortByChannel = channelRecord(() => 0);
  private existingEffort = 0;
  private futureEffort = 0;

  constructor(
    private readonly confidence: ProjectConfidence,
    private readonly understoodScope: () => number,
  ) {}

  recordFirstBuild(): void {
    this.firstBuildConfidence ??= this.confidence.futureConfidence;
  }

  summarizeConfidence(elapsedDays: number, hasElapsed: boolean): ConfidenceSummary {
    return {
      existing: this.confidence.existingConfidence,
      future: this.confidence.futureConfidence,
      existingWhat: this.confidence.channel(Channel.ExistingWhat).confidence,
      existingHow: this.confidence.channel(Channel.ExistingHow).confidence,
      futureWhat: this.confidence.channel(Channel.FutureWhat).confidence,
      futureHow: this.confidence.channel(Channel.FutureHow).confidence,
      meanExisting: hasElapsed ? this.existingConfidenceIntegral / elapsedDays : 1,
      meanFuture: hasElapsed ? this.futureConfidenceIntegral / elapsedDays : 1,
      existingGap: this.existingGapIntegral,
      futureGap: this.futureGapIntegral,
      futureBeforeFirstBuild: this.firstBuildConfidence ?? this.confidence.futureConfidence,
    };
  }

  get expenditureSummary() {
    return {
      existingDetection: this.existingEffort,
      futureDetection: this.futureEffort,
      existingWhatDetection: this.effortByChannel[Channel.ExistingWhat],
      futureWhatDetection: this.effortByChannel[Channel.FutureWhat],
      existingHowDetection: this.effortByChannel[Channel.ExistingHow],
      futureHowDetection: this.effortByChannel[Channel.FutureHow],
    };
  }

  observe<T>(days: number, action: () => T): T {
    const existing = this.confidence.existingConfidence;
    const future = this.confidence.futureConfidence;
    const result = action();
    const scope = this.understoodScope();
    const averageExisting = (existing + this.confidence.existingConfidence) / 2;
    const averageFuture = (future + this.confidence.futureConfidence) / 2;
    this.existingConfidenceIntegral += days * averageExisting;
    this.futureConfidenceIntegral += days * averageFuture;
    this.existingGapIntegral += days * scope * (1 - averageExisting);
    this.futureGapIntegral += days * scope * (1 - averageFuture);
    return result;
  }

  recordEffort(channel: Channel, effort: number): void {
    this.effortByChannel[channel] += effort;
    if (isExisting(channel)) {
      this.existingEffort += effort;
    } else {
      this.futureEffort += effort;
    }
  }
}
