import type {
  ActualImplementation,
  AlignmentNeedsSummary,
  DeliveryAudit,
  ImplementationSummary,
  Project,
} from '../types.js';
import type {ImplementationWork} from './implementation-work.js';
import type {QuestionCollection} from './question-collection.js';

/** Read-only accounting of alignment needs relative to the starting state. */
export class AlignmentReport {
  private readonly initialIdentified: number;
  readonly initialUnderstoodScope: number;
  private readonly initialActualRemaining?: number;

  constructor(
    private readonly project: Project,
    private readonly implementation: ImplementationWork,
    private readonly questions: QuestionCollection,
    initial: {fixedScope: boolean; restoredImplementation: boolean},
  ) {
    this.initialIdentified = questions.questions.length +
        (initial.restoredImplementation ? 0 : implementation.pendingCount);
    this.initialUnderstoodScope = project.understoodScope;
    if (initial.fixedScope) {
      this.initialActualRemaining = questions.actualRemaining;
    }
  }

  summarizeNeeds(): AlignmentNeedsSummary {
    const {discovered, openQuestions, ...discoverySummary} = this.questions.summary;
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
      builtUnits: this.implementation.builtUnits,
      invalidatedWork: this.questions.invalidatedWork,
      scopeCorrection: this.questions.correctedScope,
      ...this.implementation.storySummary,
      ...(actual ? {initialUnderstoodScope: this.initialUnderstoodScope, actual} : {}),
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
      actual_unnecessary_work} = this.questions.actualState;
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
      wasteUnits: this.questions.invalidatedWork + unnecessaryWork,
      completionFraction: actualScope > 0 ? usefulWork / actualScope : 1,
    };
  }
}
