import type {DiscoveryContext, ImplementationExecutedEvent, ImplementationIdentifiedEvent, ImplementationNeed, ImplementationResizedEvent, Project, QuestionIdentifiedEvent, QuestionResolvedEvent, QuestionSnapshot, ResolutionContext, PendingReview, CodeReviewIdentifiedEvent, CodeReviewExecutedEvent} from './common/types.js';
import {check, sum} from './common/utils.js';

export interface ProjectConfig {
  readonly actualScope: number;
  readonly initialAcceptedWork: number;
  readonly initialUnderstoodScope?: number;
  readonly fixedScope: boolean;
  readonly capacity: number;
}

/** A project owns its fixed target, current understanding and completed work. */
export function createProject(initial: {
  actualScope: number;
  understoodScope: number;
  completedWork: number;
  fixedScope: boolean;
  implementationIdentified: number;
  reviewsRequired: boolean;
  unsubmittedWork: number;
  totalBuiltUnits?: number;
  nextBuildUnit?: number;
  carriedBuildRate?: number | null;
  buildingMultiplier(index: number): number;
}): Project {
  const actualScope = initial.actualScope;
  let understoodScope = initial.understoodScope;
  let completedWork = initial.completedWork;
  let unsubmittedWork = initial.unsubmittedWork;
  // Observed acceptance facts, not a second collection of investments.
  const pendingReviews = new Map<symbol, PendingReview>();
  const invalidationListeners = new Set<(fraction: number) => void>();
  // Review effort and assignee changes do not alter how much work awaits
  // acceptance. Sum only when the submitted work itself changes.
  let submittedWork: number | undefined = 0;
  function pendingWork(): number {
    if (submittedWork === undefined) {
      submittedWork = 0;
      for (const review of pendingReviews.values()) {
        submittedWork += review.workUnits;
      }
    }
    return unsubmittedWork + submittedWork;
  }
  let invalidatedWork = 0;
  let correctedScope = 0;
  let builtUnits = 0;
  let totalBuiltUnits = initial.totalBuiltUnits ?? 0;
  let nextBuildUnit = initial.nextBuildUnit ?? 1;
  let carriedBuildRate = initial.carriedBuildRate ?? null;
  function buildingMultiplier(): number {
    return carriedBuildRate ?? initial.buildingMultiplier(nextBuildUnit);
  }
  let initialUnderstoodScope = understoodScope;
  let implementationIdentified = initial.implementationIdentified;
  const identifiedImplementation = new Map<symbol, ImplementationNeed>();

  function implementationNeeds(): ImplementationNeed[] {
    // Keep started work ahead of unstarted work, preserving identification order.
    return Array.from(identifiedImplementation.values()).sort(
        (a, b) => Number(b.started) - Number(a.started));
  }

  function remainingWork(): number {
    return Math.max(0, understoodScope - completedWork);
  }

  function identifiedWork(): number {
    // Preserve the existing sum order for a restored, partially built need.
    const amounts = Array.from(identifiedImplementation.values());
    const active = amounts.findIndex(need => need.started);
    if (active > 0) {
      amounts.unshift(amounts.splice(active, 1)[0]);
    }
    return sum(amounts.map(need => need.remaining));
  }

  function unidentifiedWork(): number {
    return Math.max(0, remainingWork() - identifiedWork());
  }
  // These are unresolved project consequences, not queued investments. Preserve
  // discovery order because each invalidation acts on the remaining valid work.
  const unresolvedConsequences = new Map<Readonly<QuestionSnapshot>, (work: number) => number>();

  function knownScopeCorrection(): number {
    return sum(Array.from(unresolvedConsequences.keys(), question => question.scopeCorrection));
  }

  function validImplementation(): number {
    let validWork = completedWork;
    for (const invalidationAt of unresolvedConsequences.values()) {
      validWork -= invalidationAt(validWork);
    }
    return validWork;
  }

  function actualRemaining(): number {
    return Math.max(0, actualScope - validImplementation());
  }

  function correctScope(amount: number): number {
    const correction = Math.max(-understoodScope, amount);
    understoodScope += correction;
    return correction;
  }

  return {
    onIdentified(event: QuestionIdentifiedEvent | ImplementationIdentifiedEvent | CodeReviewIdentifiedEvent): void {
      if (event.kind === 'question') {
        unresolvedConsequences.set(event.question, event.invalidationAt);
      } else if (event.kind === 'codeReview') {
        pendingReviews.set(event.identity, {...event.review});
        submittedWork = undefined;
      } else {
        identifiedImplementation.set(event.identity, event.investment);
        if (!event.restored) {
          implementationIdentified++;
        }
      }
    },
    onExecuted(event: QuestionResolvedEvent | ImplementationExecutedEvent | CodeReviewExecutedEvent): void {
      if (event.kind === 'question') {
        check(unresolvedConsequences.delete(event.question), 'untracked question resolution');
      } else if (event.kind === 'codeReview') {
        check(pendingReviews.delete(event.identity), 'untracked review completion');
        submittedWork = undefined;
      } else if (event.completed) {
        check(identifiedImplementation.delete(event.identity), 'untracked implementation completion');
      } else {
        check(identifiedImplementation.has(event.identity), 'untracked implementation progress');
      }
    },
    onResized(event: ImplementationResizedEvent): void {
      check(identifiedImplementation.has(event.identity), 'untracked implementation resize');
      if (event.cancelled) {
        identifiedImplementation.delete(event.identity);
      }
    },
    get acceptedWork() {
      return completedWork - pendingWork();
    },
    get pendingWork() {
      return pendingWork();
    },
    get pendingReviewCount() {
      return pendingReviews.size;
    },
    get unsubmittedWork() {
      return unsubmittedWork;
    },
    submitWork(work = unsubmittedWork): number {
      const amount = Math.min(work, unsubmittedWork);
      unsubmittedWork -= amount;
      return amount;
    },
    reviewChanged(identity: symbol, review: Readonly<PendingReview>): void {
      const previous = pendingReviews.get(identity);
      if (!previous) {
        throw Error('untracked review change');
      }
      if (previous.workUnits !== review.workUnits) {
        submittedWork = undefined;
      }
      pendingReviews.set(identity, {...review});
    },
    onInvalidation(listener: (fraction: number) => void): () => void {
      invalidationListeners.add(listener);
      return () => { invalidationListeners.delete(listener); };
    },
    get remainingWork() {
      return remainingWork();
    },
    get identifiedWork() {
      return identifiedWork();
    },
    get unidentifiedWork() {
      return unidentifiedWork();
    },
    get openImplementationCount() {
      return identifiedImplementation.size;
    },
    get implementationIdentified() {
      return implementationIdentified;
    },
    resolutionContext(): ResolutionContext {
      return {exposedWork: completedWork, understoodScope, remainingImplementation: remainingWork()};
    },
    limitImplementation(need: ImplementationNeed): ImplementationNeed | undefined {
      const amount = Math.min(need.remaining, unidentifiedWork());
      return amount <= 1e-9 ? undefined : need.limitTo(amount);
    },
    excessImplementation() {
      const needs = implementationNeeds();
      const excess = sum(needs.map(need => need.remaining)) - remainingWork();
      if (excess <= 1e-9) return undefined;
      const need = needs[needs.length - 1];
      return {need, amount: Math.min(excess, need.remaining)};
    },
    progress() {
      return {
        acceptedWork: this.acceptedWork,
        understoodScope,
        pendingWork: pendingWork(),
        ...(initial.fixedScope ? this.actualState : {}),
      };
    },
    snapshot() {
      const needs = implementationNeeds();
      return {
        acceptedWork: this.acceptedWork,
        understoodScope,
        knownNeeds: this.questionSnapshots(),
        remainingImplementation: remainingWork(),
        pendingReviews: Array.from(pendingReviews.values(), review => ({...review})),
        unsubmittedWork,
        totalBuiltUnits, nextBuildUnit,
        unsubmittedReviewOpportunities: sum(needs.map(need => need.unsubmittedReview.feedbackOpportunities)),
        implementations: needs.map(need => need.copy()),
        carriedBuildRate: totalBuiltUnits > nextBuildUnit - 1 + 1e-9
            ? buildingMultiplier() : null,
      };
    },
    checkImplementationBalance(): void {
      check(identifiedWork() <= remainingWork() + 1e-6, 'queue balance');
    },
    get openQuestionCount() {
      return unresolvedConsequences.size;
    },
    get actualRemaining() {
      return actualRemaining();
    },
    get actualState() {
      const actualRemainingWork = actualRemaining();
      const usefulWork = actualScope - actualRemainingWork;
      return {
        actualScope,
        actualRemainingWork,
        actual_useful_work: Math.max(0, usefulWork),
        actual_unnecessary_work: Math.max(0, completedWork - usefulWork),
      };
    },
    questionSnapshots(): QuestionSnapshot[] {
      return Array.from(unresolvedConsequences.keys(), question => ({...question}));
    },
    discoveryContext(): DiscoveryContext {
      return {
        exposedWork: completedWork,
        understoodScope,
        actual: initial.fixedScope ? {scope: actualScope, validWork: validImplementation()} : undefined,
        scopeGap: initial.fixedScope ? actualScope - understoodScope - knownScopeCorrection() : undefined,
      };
    },
    get actualScope() {
      return actualScope;
    },
    get understoodScope() {
      return understoodScope;
    },
    get completedWork() {
      return completedWork;
    },
    get invalidatedWork() {
      return invalidatedWork;
    },
    get correctedScope() {
      return correctedScope;
    },
    get builtUnits() {
      return builtUnits;
    },
    get totalBuiltUnits() {
      return totalBuiltUnits;
    },
    get nextBuildUnit() {
      return nextBuildUnit;
    },
    get buildingMultiplier() {
      return buildingMultiplier();
    },
    get initialUnderstoodScope() {
      return initialUnderstoodScope;
    },
    initializeUnderstoodScope(explicitScope, estimate): void {
      const scope = explicitScope ?? Math.max(
          this.acceptedWork, actualScope - estimate.expectedCorrection);
      check(Number.isFinite(scope) && scope >= this.acceptedWork, 'invalid initial understood scope');
      correctScope(scope - understoodScope);
      initialUnderstoodScope = understoodScope;
      if (estimate.scopeKnown) {
        check(Math.abs(understoodScope - actualScope) < 1e-8,
            'perfect understanding requires the true scope estimate');
      }
    },
    correctUnderstoodScope(amount: number): number {
      const correction = correctScope(amount);
      correctedScope += correction;
      return correction;
    },
    completeWork(amount: number): boolean {
      completedWork += amount;
      builtUnits += amount;
      totalBuiltUnits += amount;
      if (initial.reviewsRequired) {
        unsubmittedWork += amount;
      }
      if (totalBuiltUnits >= nextBuildUnit - 1e-9) {
        nextBuildUnit++;
        carriedBuildRate = null;
        return true;
      }
      return false;
    },
    invalidateWork(amount: number): void {
      const fraction = completedWork > 0 ? amount / completedWork : 0;
      completedWork -= amount;
      invalidatedWork += amount;
      if (initial.reviewsRequired) {
        unsubmittedWork *= 1 - fraction;
        for (const listener of invalidationListeners) {
          listener(fraction);
        }
      }
    },
    checkAccounting(): void {
      check(
          Math.abs(completedWork - initial.completedWork - builtUnits + invalidatedWork) < 1e-6 &&
          Math.abs(understoodScope - initialUnderstoodScope - correctedScope) < 1e-6,
          'accounting');
    },
  };
}
