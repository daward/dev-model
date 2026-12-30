import {check} from './common/utils.js';
import type {Investment, Participation, PersonSnapshot} from './common/types.js';

/** One participant, committed to an investment until it finishes or is cancelled. */
export class Person {
  private current?: Investment;
  private active?: Participation;
  private readonly effort: PersonSnapshot['effort'] = {
    implementation: 0, question: 0, detection: 0, codeReview: 0, idle: 0,
  };
  private assignments = 0;
  private readonly history: Participation[] = [];

  constructor(readonly id: number, private readonly trace: boolean, snapshot?: PersonSnapshot) {
    if (snapshot) {
      Object.assign(this.effort, snapshot.effort);
      this.assignments = snapshot.assignments;
      this.active = snapshot.active && {...snapshot.active};
      this.history.push(...(trace ? snapshot.history ?? [] : []).map(item => ({...item})));
    }
  }

  get investment(): Investment | undefined {
    return this.current;
  }

  assign(investment: Investment, day: number): void {
    check(!this.current && investment.canAssign(this.id), 'person is not available');
    investment.assign(this.id);
    this.current = investment;
    this.assignments++;
    this.active = {kind: investment.kind, start: day, effort: 0};
    if ('channel' in investment) {
      this.active.channel = investment.channel as Participation['channel'];
    }
  }

  restore(investment: Investment, day: number): void {
    check(!this.current && investment.assignedPeople.includes(this.id), 'invalid restored assignment');
    this.current = investment;
    this.active ??= {kind: investment.kind, start: day, effort: 0};
  }

  record(effort: number): void {
    const active = this.active;
    if (!active) throw Error('effort without assignment');
    active.effort += effort;
    this.effort[active.kind] += effort;
  }

  recordIdle(effort: number): void {
    this.effort.idle += effort;
  }

  update(day: number): void {
    if ((!this.current && this.active) || (this.current && !this.current.assignedPeople.includes(this.id))) {
      if (this.active && this.trace) {
        this.history.push({...this.active, end: day});
      }
      this.active = undefined;
      this.current = undefined;
    }
  }

  get totalEffort(): number {
    return Object.values(this.effort).reduce((sum, effort) => sum + effort, 0);
  }

  snapshot(): PersonSnapshot {
    return {id: this.id, effort: {...this.effort}, assignments: this.assignments,
      ...(this.active ? {active: {...this.active}} : {}),
      ...(this.trace ? {history: this.history.map(item => ({...item}))} : {})};
  }
}
