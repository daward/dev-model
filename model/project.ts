import {Channel, detectionChannels, WORK_INTERVAL} from './common/types.js';
import {channelRecord} from './common/channels.js';
import type {DetectionChannel} from './detection/index.js';
import type {ChannelValues, NeedFactory} from './common/types.js';
import type {DiscoveryContext, ImplementationExecutedEvent, ImplementationIdentifiedEvent, ImplementationNeed, ImplementationResizedEvent, Project, QuestionIdentifiedEvent, QuestionResolvedEvent, QuestionSnapshot, ResolutionContext, PendingReview, CodeReviewIdentifiedEvent, CodeReviewExecutedEvent} from './common/types.js';
import {check, sum} from './common/utils.js';

export interface ProjectConfig {
  readonly actualScope: number;
  readonly initialAcceptedWork: number;
  readonly initialUnderstoodScope?: number;
  readonly fixedScope: boolean;
  readonly capacity: number;
}

/** A project owns its time, fixed target, current understanding and completed work. */
export function createProject({
  actualScope, understoodScope: initialScope, completedWork: initialCompletedWork,
  elapsedDays: initialDay = 0,
  fixedScope, implementationIdentified: initialIdentified, reviewsRequired,
  unsubmittedWork: initialUnsubmittedWork, totalBuiltUnits: initialBuiltUnits,
  nextBuildUnit: initialNextBuildUnit, carriedBuildRate: initialBuildRate,
  buildingMultiplier: calculateBuildingMultiplier, channels,
}: {
  actualScope: number;
  elapsedDays?: number;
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
  channels: Readonly<ChannelValues<DetectionChannel>>;
}): Project {
  let day = initialDay;
  let understoodScope = initialScope;
  let completedWork = initialCompletedWork;
  let unsubmittedWork = initialUnsubmittedWork;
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
  let totalBuiltUnits = initialBuiltUnits ?? 0;
  let nextBuildUnit = initialNextBuildUnit ?? 1;
  let carriedBuildRate = initialBuildRate ?? null;
  function buildingMultiplier(): number {
    return carriedBuildRate ?? calculateBuildingMultiplier(nextBuildUnit);
  }
  let initialUnderstoodScope = understoodScope;
  let implementationIdentified = initialIdentified;
  const identifiedImplementation = new Map<symbol, ImplementationNeed>();

  function implementationNeeds(): ImplementationNeed[] {
    // Keep started work ahead of unstarted work, preserving identification order.
    return Array.from(identifiedImplementation.values()).sort(
        ({started: a}, {started: b}) => Number(b) - Number(a));
  }

  function remainingWork(): number {
    return Math.max(0, understoodScope - completedWork);
  }

  function identifiedWork(): number {
    // Preserve the existing sum order for a restored, partially built need.
    const amounts = Array.from(identifiedImplementation.values());
    const active = amounts.findIndex(({started}) => started);
    if (active > 0) {
      amounts.unshift(amounts.splice(active, 1)[0]);
    }
    return sum(amounts.map(({remaining}) => remaining));
  }

  function unidentifiedWork(): number {
    return Math.max(0, remainingWork() - identifiedWork());
  }
  // These are unresolved project consequences, not queued investments. Preserve
  // discovery order because each invalidation acts on the remaining valid work.
  const unresolvedConsequences = new Map<Readonly<QuestionSnapshot>, {
    invalidationAt(work: number): number;
    requiredForRelease(): boolean;
  }>();

  function knownScopeCorrection(): number {
    return sum(Array.from(unresolvedConsequences.keys(), ({scopeCorrection}) => scopeCorrection));
  }

  function validImplementation(): number {
    let validWork = completedWork;
    for (const {invalidationAt} of unresolvedConsequences.values()) {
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
    get elapsedDays() {
      return day;
    },
    get elapsedSinceStart() {
      return day - initialDay;
    },
    advanceInterval(): void {
      day += WORK_INTERVAL;
    },
    onIdentified(event: QuestionIdentifiedEvent | ImplementationIdentifiedEvent | CodeReviewIdentifiedEvent): void {
      if (event.kind === 'question') {
        const {question, invalidationAt, requiredForRelease} = event;
        unresolvedConsequences.set(question, {invalidationAt, requiredForRelease});
      } else if (event.kind === 'codeReview') {
        const {identity, review} = event;
        pendingReviews.set(identity, {...review});
        submittedWork = undefined;
      } else {
        const {identity, investment, restored} = event;
        identifiedImplementation.set(identity, investment);
        if (!restored) {
          implementationIdentified++;
        }
      }
    },
    onExecuted({event}: {event: QuestionResolvedEvent | ImplementationExecutedEvent | CodeReviewExecutedEvent}): void {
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
    onResized({identity, cancelled}: ImplementationResizedEvent): void {
      check(identifiedImplementation.has(identity), 'untracked implementation resize');
      if (cancelled) {
        identifiedImplementation.delete(identity);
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
    reviewChanged({identity, review}: {identity: symbol; review: Readonly<PendingReview>}): void {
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
      const excess = sum(needs.map(({remaining}) => remaining)) - remainingWork();
      if (excess <= 1e-9) return undefined;
      const need = needs[needs.length - 1];
      return {need, amount: Math.min(excess, need.remaining)};
    },
    progress() {
      return {
        acceptedWork: this.acceptedWork,
        understoodScope,
        pendingWork: pendingWork(),
        ...(fixedScope ? this.actualState : {}),
      };
    },
    snapshot() {
      const needs = implementationNeeds();
      const deficits = this.confidenceDeficits;
      const detectionSchedule: Partial<ChannelValues<number>> = {};
      for (const id of detectionChannels) {
        const next = channels[id].snapshotSchedule();
        if (next !== undefined) detectionSchedule[id] = next;
      }
      return {
        elapsedDays: day,
        // Retain the retired feedback slot in serialized snapshots.
        hiddenNeeds: [deficits[Channel.ExistingWhat], deficits[Channel.FutureWhat], 0,
          deficits[Channel.ExistingHow], deficits[Channel.FutureHow]],
        detectionProgress: Object.fromEntries(detectionChannels.map(id =>
          [id, channels[id].snapshotProgress()])),
        detectionSchedule: Object.keys(detectionSchedule).length ? detectionSchedule : undefined,
        acceptedWork: this.acceptedWork,
        understoodScope,
        knownNeeds: this.questionSnapshots(),
        remainingImplementation: remainingWork(),
        pendingReviews: Array.from(pendingReviews.values(), review => ({...review})),
        unsubmittedWork,
        totalBuiltUnits, nextBuildUnit,
        unsubmittedReviewOpportunities: sum(needs.map(({unsubmittedReview}) => unsubmittedReview.feedbackOpportunities)),
        implementations: needs.map(need => need.snapshot()),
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
    get hasOutstandingResolution() {
      for (const [question, {requiredForRelease}] of unresolvedConsequences) {
        // Preserve existing resolution commitments, including permissive ones.
        if (question.assignee !== undefined || requiredForRelease()) return true;
      }
      return false;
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
        actual: fixedScope ? {scope: actualScope, validWork: validImplementation()} : undefined,
        scopeGap: fixedScope ? actualScope - understoodScope - knownScopeCorrection() : undefined,
      };
    },
    get fixedScope() {
      return fixedScope;
    },
    get existingConfidence() {
      return channels[Channel.ExistingWhat].confidenceWith(channels[Channel.ExistingHow]);
    },
    get futureConfidence() {
      return channels[Channel.FutureWhat].confidenceWith(channels[Channel.FutureHow]);
    },
    get confidenceState() {
      return {
        existingConfidence: this.existingConfidence,
        futureConfidence: this.futureConfidence,
        existingWhatConfidence: channels[Channel.ExistingWhat].confidence,
        existingHowConfidence: channels[Channel.ExistingHow].confidence,
        futureWhatConfidence: channels[Channel.FutureWhat].confidence,
        futureHowConfidence: channels[Channel.FutureHow].confidence,
      };
    },
    get confidenceDeficits() {
      return channelRecord(channel => channels[channel].confidenceDeficit);
    },
    get expectedUndiscoveredQuestions() {
      return channelRecord(channel => channels[channel].expectedUndiscoveredQuestions);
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
    initializeUnderstoodScope({
        explicitScope,
        questions,
      }: {
        explicitScope: number | undefined;
        questions: Pick<NeedFactory, 'questionStatistics'>;
      }): void {
      // Preserve the historical prior: future-what contributes expected scope correction.
      const futureWhat = channels[Channel.FutureWhat].confidenceDeficit;
      const expectedCorrection = channels[Channel.FutureWhat].expectedUndiscoveredQuestions *
          questions.questionStatistics(Channel.FutureWhat).expectedScopeCorrection;
      const scopeKnown = channels[Channel.ExistingWhat].confidenceDeficit + futureWhat <= 1e-12;
      const scope = explicitScope ?? Math.max(
          this.acceptedWork, actualScope - expectedCorrection);
      check(Number.isFinite(scope) && scope >= this.acceptedWork, 'invalid initial understood scope');
      correctScope(scope - understoodScope);
      initialUnderstoodScope = understoodScope;
      if (scopeKnown) {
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
      if (reviewsRequired) {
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
      if (reviewsRequired) {
        unsubmittedWork *= 1 - fraction;
        for (const listener of invalidationListeners) {
          listener(fraction);
        }
      }
    },
    checkAccounting(): void {
      check(
          Math.abs(completedWork - initialCompletedWork - builtUnits + invalidatedWork) < 1e-6 &&
          Math.abs(understoodScope - initialUnderstoodScope - correctedScope) < 1e-6,
          'accounting');
    },
  };
}
