import {check} from './common/utils.js';
import type {Investment} from './common/types.js';
import type {Person} from './person.js';

/** Rank investments without knowing what they do. */
export class InvestmentQueue {
  private readonly investments: Investment[] = [];

  add(investment: Investment): void {
    this.investments.push(investment);
  }

  remove(investment: Investment): void {
    const index = this.investments.indexOf(investment);
    check(index >= 0, 'investment is not queued');
    this.investments.splice(index, 1);
  }

  updateEconomicValue(day: number): void {
    for (const investment of this.investments) {
      investment.updateEconomicValue(day);
    }
  }

  restoreAssignments({people, day}: {people: readonly Person[]; day: number}): void {
    for (const investment of this.investments) {
      for (const id of investment.assignedPeople) {
        check(!!people[id], 'unknown assigned person');
        people[id].restore({investment, day});
      }
    }
  }

  /** Assign only free people. Revalue just the investment whose staffing changed. */
  assignAvailable({people, day, release, allowOrdinary}: {
    people: readonly Person[];
    day: number;
    release: boolean;
    allowOrdinary: boolean;
  }): number {
    const free = people.filter(({investment}) => !investment);
    if (!free.length) return 0;
    const candidates = this.investments.flatMap(investment => {
      if (!free.some(({id}) => investment.canAssign(id))) return [];
      const candidate = this.candidate({investment, release, allowOrdinary});
      return candidate ? [candidate] : [];
    });
    const personFor = ({investment, rank, value}: {investment: Investment; rank: number; value: number}) =>
      free.findIndex(person => investment.canAssign(person.id) &&
        (rank !== 6 || person.prefersInvestment({value, effort: investment.assignmentEffort()})));
    let assigned = 0;
    while (free.length) {
      candidates.sort((a, b) =>
        a.rank - b.rank || this.returnPerEffort(b) - this.returnPerEffort(a));
      const index = candidates.findIndex(candidate => personFor(candidate) >= 0);
      if (index < 0) break;
      const [candidate] = candidates.splice(index, 1);
      const {investment} = candidate;
      const personIndex = personFor(candidate);
      const [person] = free.splice(personIndex, 1);
      person.assign({investment, day});
      assigned++;
      if (free.some(({id}) => investment.canAssign(id))) {
        const updated = this.candidate({investment, release, allowOrdinary});
        if (updated) candidates.push(updated);
      }
    }
    return assigned;
  }

  private candidate({investment, release, allowOrdinary}: {
    investment: Investment; release: boolean; allowOrdinary: boolean;
  }):
      {investment: Investment; rank: number; value: number} | undefined {
    const availability = investment.availability();
    if (availability === 'unavailable') return undefined;
    // A mandate starts a session, not an obligation to add every free person.
    // Additional staffing competes by marginal net return.
    if (investment.assignedPeople.length) {
      if (release && !allowOrdinary) return undefined;
      const value = investment.marginalEconomicValue?.() ?? -Infinity;
      if (release) return value > 0 ? {investment, rank: 2, value} : undefined;
      return this.optionalCandidate({investment, value});
    }
    const releaseValue = release ? investment.releaseValue?.() : undefined;
    if (availability === 'immediate') return {investment, rank: 0, value: investment.economicValue()};
    // Finite release obligations must not be postponed by repeated detection.
    if (releaseValue !== undefined) return {investment, rank: 1, value: releaseValue};
    if (release && !allowOrdinary) return undefined;
    const value = investment.economicValue();
    if (!Number.isFinite(value)) return undefined;
    if (availability === 'required') return {investment, rank: 2, value};
    if (availability === 'scheduled') return {investment, rank: 3, value};
    if (availability === 'optional') return this.optionalCandidate({investment, value});
    return {investment, rank: 5, value};
  }

  private returnPerEffort({investment, value}: {investment: Investment; value: number}): number {
    const effort = investment.assignmentEffort();
    return effort > 0 ? value / effort : value;
  }

  private optionalCandidate({investment, value}: {investment: Investment; value: number}):
      {investment: Investment; rank: number; value: number} | undefined {
    if (!Number.isFinite(value)) return undefined;
    if (value > 0) return {investment, rank: 4, value};
    // Free people compare net person-days with their individual waiting preference.
    return {investment, rank: 6, value};
  }

  nextAvailability(): {day: number; waitEvent: string} | undefined {
    let next: {day: number; waitEvent: string} | undefined;
    for (const investment of this.investments) {
      const available = investment.nextAvailability?.();
      if (available && (!next || available.day < next.day)) {
        next = available;
      }
    }
    return next;
  }

}
