import type {ReleaseSummary} from '../common/types.js';

type ImplementationCompletion = Pick<ReleaseSummary,
  'implementationEffort' | 'implementationDay' |
  'existingConfidenceAtImplementation' | 'futureConfidenceAtImplementation'>;

interface Progress {
  readonly effort: number;
  readonly elapsedDays: number;
}

interface Confidence {
  readonly existingConfidence: number;
  readonly futureConfidence: number;
}

/** Observes the first implementation completion and subsequent release effort. */
export class ReleaseReport {
  private completion?: ImplementationCompletion;
  private readonly plannedBuildEffort: number;

  constructor(actualScope: number, buildingRate: number) {
    this.plannedBuildEffort = actualScope / buildingRate;
  }

  observe(remainingWork: number, progress: Progress, confidence: Confidence): void {
    if (remainingWork <= 1e-9 && !this.completion) {
      this.completion = {
        implementationEffort: progress.effort,
        implementationDay: progress.elapsedDays,
        existingConfidenceAtImplementation: confidence.existingConfidence,
        futureConfidenceAtImplementation: confidence.futureConfidence,
      };
    }
  }

  summarize(progress: Progress): ReleaseSummary | undefined {
    if (!this.completion) {
      return undefined;
    }
    const panicEffort = progress.effort - this.completion.implementationEffort;
    return {
      ...this.completion,
      panicEffort,
      panicPercentage: 100 * panicEffort / this.plannedBuildEffort,
      panicDays: progress.elapsedDays - this.completion.implementationDay,
    };
  }
}
