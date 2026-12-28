import type {Random} from '../random.js';
import type {AlignmentNeed} from './alignment-need.js';

/** Work and scope changes produced by resolving a need. */
export interface Resolution {
  readonly implementationAdded: number;
  readonly implementationInvalidated: number;
  readonly scopeCorrection: number;
  /** Create implementation needs when applying this resolution. */
  createNeeds(): AlignmentNeed[];
}

/** Facts required to determine the new work identified by a resolution. */
export interface ResolutionContext {
  readonly exposedWork: number;
  readonly understoodScope: number;
  readonly remainingImplementation?: number;
}

/** Current facts at the moment a question is discovered. */
export interface DiscoveryContext {
  readonly exposedWork: number;
  readonly understoodScope: number;
  readonly actual?: {readonly scope: number; readonly validWork: number};
  readonly scopeGap?: number;
}

/**
 * Capture the implementation sizing index now; create the needs only when
 * the resolution is applied.
 */
export type ImplementationPlanner = (work: number) => () => AlignmentNeed[];

/** An estimated question used to compare the cost of discovering it at different times. */
export interface EstimatedQuestion extends AlignmentNeed {
  remainingExpenditure(context: ResolutionContext): {now: number; later: number};
}

/** Discover or reconstruct the alignment needs available to a project. */
export interface NeedFactory {
  discoverQuestion(
    channel: number,
    rng: Random,
    context: DiscoveryContext,
  ): AlignmentNeed;
  estimateQuestion(channel: number, size: number): EstimatedQuestion;
  restoreQuestions(
    snapshots: readonly QuestionSnapshot[],
    scopeGap?: number,
  ): AlignmentNeed[];
  discoverImplementation(
    availableWork: number,
    probability: number,
    rng: Random,
  ): AlignmentNeed[];
  implementationNeeds(work: number): AlignmentNeed[];
}

/** Serialized question data. Only the snapshot boundary needs these fields. */
export interface QuestionSnapshot {
  channel: number;
  resolutionWork: number;
  scopeCorrection: number;
  severity: number;
}
