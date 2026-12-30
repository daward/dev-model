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
  private waiting = 0;
  private readonly history: Participation[] = [];

  readonly id: number;
  private readonly trace: boolean;

  constructor({id, trace, snapshot}: {id: number; trace: boolean; snapshot?: PersonSnapshot}) {
    this.id = id;
    this.trace = trace;
    if (snapshot) {
      const {effort, assignments, active, history, waiting = 0} = snapshot;
      Object.assign(this.effort, effort);
      this.assignments = assignments;
      this.waiting = waiting;
      this.active = active && {...active};
      this.history.push(...(trace ? history ?? [] : []).map(item => ({...item})));
    }
  }

  get investment(): Investment | undefined {
    return this.current;
  }

  assign({investment, day}: {investment: Investment; day: number}): void {
    check(!this.current && investment.canAssign(this.id), 'person is not available');
    const activity = investment.assign({person: this.id});
    this.current = investment;
    this.waiting = 0;
    this.assignments++;
    this.active = {...activity, start: day, effort: 0};
  }

  restore({investment, day}: {investment: Investment; day: number}): void {
    check(!this.current && investment.assignedPeople.includes(this.id), 'invalid restored assignment');
    this.current = investment;
    this.active ??= {...investment.assign({person: this.id, restored: true}), start: day, effort: 0};
  }

  record(effort: number): void {
    const active = this.active;
    if (!active) throw Error('effort without assignment');
    active.effort += effort;
    this.effort[active.kind] += effort;
  }

  recordIdle(effort: number): void {
    this.effort.idle += effort;
    if (!this.current) this.waiting += effort;
  }

  /** Expended waiting time lowers the preference for remaining unassigned.
   * This is a behavioral preference, not additional paid expenditure. */
  prefersInvestment({value, effort}: {value: number; effort: number}): boolean {
    return effort > 0 && value > -(effort + this.waiting);
  }

  update(day: number): void {
    if ((!this.current && this.active) || (this.current && !this.current.assignedPeople.includes(this.id))) {
      this.finish(day);
    }
  }

  /** The project ending also ends any remaining participation. */
  finish(day: number): void {
    if (this.active && this.trace) {
      this.history.push({...this.active, end: day});
    }
    this.active = undefined;
    this.current = undefined;
  }

  get totalEffort(): number {
    return Object.values(this.effort).reduce((sum, effort) => sum + effort, 0);
  }

  snapshot(): PersonSnapshot {
    return {id: this.id, effort: {...this.effort}, assignments: this.assignments, waiting: this.waiting,
      ...(this.active ? {active: {...this.active}} : {}),
      ...(this.trace ? {history: this.history.map(item => ({...item}))} : {})};
  }
}
