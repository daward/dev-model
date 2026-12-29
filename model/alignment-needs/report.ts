import type {
  ActualImplementation,
  AlignmentNeedsSummary,
  DeliveryAudit,
  ImplementationSummary,
  Project,
} from '../types.js';
import type {ImplementationWork} from './implementation-work.js';
import type {DetectionReport} from '../detection/index.js';

/** Read-only accounting of alignment needs relative to the starting state. */
export class AlignmentReport {
  private readonly initialIdentified: number;
  private readonly initialActualRemaining?: number;

  constructor(
    private readonly project: Project,
    private readonly implementation: ImplementationWork,
    private readonly detection: DetectionReport,
    initial: {fixedScope: boolean; restoredImplementation: boolean},
  ) {
    this.initialIdentified = project.openQuestionCount +
        (initial.restoredImplementation ? 0 : implementation.pendingCount);
    if (initial.fixedScope) {
      this.initialActualRemaining = project.actualRemaining;
    }
  }

  summarizeNeeds(): AlignmentNeedsSummary {
    const {discovered, ...discoverySummary} = this.detection.discoverySummary;
    const openQuestions = this.project.openQuestionCount;
    const implementationOpen = this.implementation.openCount;
    return {
      identified: this.initialIdentified + this.implementation.storiesAdded + discovered,
      open: implementationOpen + openQuestions,
      implementationIdentified: this.implementation.storiesAdded,
      implementationOpen,
      openQuestions,
      ...discoverySummary,
    };
  }

  summarizeImplementation(
    audit: DeliveryAudit | undefined,
    trace: boolean,
  ): ImplementationSummary {
    const acceptedWork = this.implementation.acceptedWork;
    const actual = this.summarizeActualImplementation(acceptedWork, audit);
    return {
      acceptedWork,
      understoodScope: this.project.understoodScope,
      builtUnits: this.project.builtUnits,
      invalidatedWork: this.project.invalidatedWork,
      scopeCorrection: this.project.correctedScope,
      ...this.implementation.storySummary,
      ...(actual ? {initialUnderstoodScope: this.project.initialUnderstoodScope, actual} : {}),
      ...(trace ? {resolvedStories: this.implementation.resolvedStories} : {}),
    };
  }

  private summarizeActualImplementation(
    acceptedWork: number,
    audit: DeliveryAudit | undefined,
  ): ActualImplementation | undefined {
    if (this.initialActualRemaining === undefined) {
      return undefined;
    }
    const {actualScope, actualRemainingWork, actual_useful_work,
      actual_unnecessary_work} = this.project.actualState;
    const initial = {
      scope: actualScope,
      remainingWork: audit ? audit.combined.repair : actualRemainingWork,
      initialScope: actualScope,
      initialRemainingWork: this.initialActualRemaining,
    };
    if (!audit) {
      return {
        ...initial,
        usefulWork: actual_useful_work,
        unnecessaryWork: actual_unnecessary_work,
      };
    }
    // The audit estimates incorrect work, not additional scope.
    const usefulWork = actualScope - audit.combined.repair;
    const unnecessaryWork = Math.max(0, acceptedWork - usefulWork);
    return {
      ...initial,
      usefulWork,
      unnecessaryWork,
      wasteUnits: this.project.invalidatedWork + unnecessaryWork,
      completionFraction: actualScope > 0 ? usefulWork / actualScope : 1,
    };
  }
}
