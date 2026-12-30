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

  constructor({actualScope, buildingRate}: {actualScope: number; buildingRate: number}) {
    this.plannedBuildEffort = actualScope / buildingRate;
  }

  observe({remainingWork, progress, confidence}: {remainingWork: number; progress: Progress; confidence: Confidence}): void {
    if (remainingWork <= 1e-9 && !this.completion) {
      const {effort, elapsedDays} = progress;
      const {existingConfidence, futureConfidence} = confidence;
      this.completion = {
        implementationEffort: effort,
        implementationDay: elapsedDays,
        existingConfidenceAtImplementation: existingConfidence,
        futureConfidenceAtImplementation: futureConfidence,
      };
    }
  }

  summarize({effort, elapsedDays}: Progress): ReleaseSummary | undefined {
    if (!this.completion) {
      return undefined;
    }
    const panicEffort = effort - this.completion.implementationEffort;
    return {
      ...this.completion,
      panicEffort,
      panicPercentage: 100 * panicEffort / this.plannedBuildEffort,
      panicDays: elapsedDays - this.completion.implementationDay,
    };
  }
}
