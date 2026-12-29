import type {Project} from './types.js';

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
}): Project {
  const actualScope = initial.actualScope;
  let understoodScope = initial.understoodScope;
  let completedWork = initial.completedWork;
  let invalidatedWork = 0;
  let correctedScope = 0;

  function correctScope(amount: number): number {
    const correction = Math.max(-understoodScope, amount);
    understoodScope += correction;
    return correction;
  }

  return {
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
    initializeUnderstoodScope(scope: number): void {
      correctScope(scope - understoodScope);
    },
    correctUnderstoodScope(amount: number): number {
      const correction = correctScope(amount);
      correctedScope += correction;
      return correction;
    },
    completeWork(amount: number): void {
      completedWork += amount;
    },
    invalidateWork(amount: number): void {
      completedWork -= amount;
      invalidatedWork += amount;
    },
  };
}
