import type {Random} from '../random.js';
import type {AlignmentNeed} from './alignment-need.js';

export interface Resolution {
  readonly implementationAdded: number;
  readonly implementationInvalidated: number;
  readonly scopeCorrection: number;
  readonly newNeeds: AlignmentNeed[];
}

/** Facts required to determine the new work identified by a resolution. */
export interface ResolutionContext {
  exposedWork: number;
  understoodScope: number;
  remainingImplementation?: number;
}

/** Current facts at the moment a question is discovered. */
export interface DiscoveryContext {
  exposedWork: number;
  understoodScope: number;
  actual?: {scope: number; validWork: number};
  scopeGap?: number;
}

export interface NeedFactory {
  discoverQuestion(
    channel: number, rng: Random, context: DiscoveryContext,
  ): AlignmentNeed;
  estimateQuestion(channel: number, size: number): AlignmentNeed;
  restoreQuestions(snapshots: readonly QuestionSnapshot[], scopeGap?: number): AlignmentNeed[];
  discoverImplementation(
    availableWork: number, probability: number, rng: Random,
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

