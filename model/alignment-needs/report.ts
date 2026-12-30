import type {
  ActualImplementation,
  DeliveryAudit,
  ImplementationSummary,
  ImplementationSnapshot,
  ImplementationExecutedEvent,
  ImplementationIdentifiedEvent,
  ImplementationResizedEvent,
  InvestmentListener,
  StoryResolution,
  Project,
} from '../common/types.js';

/** Reports alignment needs and observes completed or cancelled implementation. */
export class AlignmentReport implements InvestmentListener<ImplementationExecutedEvent, ImplementationIdentifiedEvent> {
  private initialIdentified = 0;
  private initialActualRemaining?: number;
  private completed = 0;
  private cancelled = 0;
  private resolved: StoryResolution[] = [];

  private readonly project: Project;

  constructor(
    {project, snapshot}: {project: Project; snapshot?: ImplementationSnapshot},
  ) {
    this.project = project;
    this.completed = snapshot?.completed ?? 0;
    this.cancelled = snapshot?.cancelled ?? 0;
    this.resolved = snapshot?.resolved.map(story => ({...story})) ?? [];
  }

  initialize({fixedScope, restoredImplementation}: {fixedScope: boolean; restoredImplementation: boolean}): void {
    this.initialIdentified = this.project.openQuestionCount +
        (restoredImplementation ? 0 : this.project.pendingReviewCount);
    if (fixedScope) {
      this.initialActualRemaining = this.project.actualRemaining;
    }
  }

  onExecuted({event: {resolution}}: {event: ImplementationExecutedEvent}): void {
    if (resolution) {
      this.completed++;
      this.resolved.push(resolution);
    }
  }

  onResized({cancelled}: ImplementationResizedEvent): void {
    if (cancelled) {
      this.cancelled++;
    }
  }

  snapshot() {
    return {
      added: this.project.implementationIdentified,
      completed: this.completed,
      cancelled: this.cancelled,
      resolved: this.resolved.map(story => ({...story})),
    };
  }

  summarizeNeeds(discovered: number) {
    const openQuestions = this.project.openQuestionCount;
    const implementationOpen = this.project.openImplementationCount + this.project.pendingReviewCount;
    return {
      identified: this.initialIdentified + this.project.implementationIdentified + discovered,
      open: implementationOpen + openQuestions,
      implementationIdentified: this.project.implementationIdentified,
      implementationOpen,
      openQuestions,
    };
  }

  eventState(discovered: number) {
    const needs = this.summarizeNeeds(discovered);
    return {
      open_alignment_needs: needs.open,
      open_implementation_needs: needs.implementationOpen,
      open_question_needs: needs.openQuestions,
      identified_alignment_needs: needs.identified,
    };
  }

  summarizeImplementation(
    {audit, trace}: {audit: DeliveryAudit | undefined; trace: boolean},
  ): ImplementationSummary {
    const acceptedWork = this.project.acceptedWork;
    const actual = this.summarizeActualImplementation({acceptedWork, audit});
    return {
      acceptedWork,
      understoodScope: this.project.understoodScope,
      builtUnits: this.project.builtUnits,
      invalidatedWork: this.project.invalidatedWork,
      scopeCorrection: this.project.correctedScope,
      storiesCompleted: this.completed,
      storiesCancelled: this.cancelled,
      storiesAdded: this.project.implementationIdentified,
      ...(actual ? {initialUnderstoodScope: this.project.initialUnderstoodScope, actual} : {}),
      ...(trace ? {resolvedStories: this.resolved.map(story => ({...story}))} : {}),
    };
  }

  private summarizeActualImplementation(
    {acceptedWork, audit}: {acceptedWork: number; audit: DeliveryAudit | undefined},
  ): ActualImplementation | undefined {
    if (this.initialActualRemaining === undefined) {
      return undefined;
    }
    const {actualScope, actualRemainingWork, actual_useful_work,
      actual_unnecessary_work} = this.project.actualState;
    // At release, legacy "actual" result fields report the sampled quality estimate.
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
