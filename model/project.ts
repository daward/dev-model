import type {DiscoveryContext, Project, QuestionIdentifiedEvent, QuestionResolvedEvent, QuestionSnapshot} from './types.js';
import {check, sum} from './common.js';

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
}): Project {
  const actualScope = initial.actualScope;
  let understoodScope = initial.understoodScope;
  let completedWork = initial.completedWork;
  let invalidatedWork = 0;
  let correctedScope = 0;
  let builtUnits = 0;
  let initialUnderstoodScope = understoodScope;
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
    onIdentified(event: QuestionIdentifiedEvent): void {
      unresolvedConsequences.set(event.question, event.invalidationAt);
    },
    onExecuted(event: QuestionResolvedEvent): void {
      check(unresolvedConsequences.delete(event.question), 'untracked question resolution');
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
    reconcileScope(): boolean {
      const correction = actualScope - understoodScope - knownScopeCorrection();
      if (Math.abs(correction) <= 1e-9) {
        return false;
      }
      correctedScope += correctScope(correction);
      return true;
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
    get initialUnderstoodScope() {
      return initialUnderstoodScope;
    },
    initializeUnderstoodScope(scope: number): void {
      correctScope(scope - understoodScope);
      initialUnderstoodScope = understoodScope;
    },
    correctUnderstoodScope(amount: number): number {
      const correction = correctScope(amount);
      correctedScope += correction;
      return correction;
    },
    completeWork(amount: number): void {
      completedWork += amount;
      builtUnits += amount;
    },
    invalidateWork(amount: number): void {
      completedWork -= amount;
      invalidatedWork += amount;
    },
    checkAccounting(): void {
      check(
          Math.abs(completedWork - initial.completedWork - builtUnits + invalidatedWork) < 1e-6 &&
          Math.abs(understoodScope - initialUnderstoodScope - correctedScope) < 1e-6,
          'accounting');
    },
  };
}
