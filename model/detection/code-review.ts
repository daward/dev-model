import {check, complexityAdjustedSize} from '../common/utils.js';
import {Channel, DiscoverySource, WORK_INTERVAL} from '../common/types.js';
import type {AssignmentActivity, ReviewInvestment, InvestmentAvailability, InvestmentContext, InvestmentListener, CodeReviewExecutedEvent, CodeReviewIdentifiedEvent, NeedFactory, NeedComplexity, PendingReview, Project} from '../common/types.js';
import type {CodeReviewConfig} from './types.js';
import type {ProjectConfidence} from './confidence.js';

export interface ReviewExecution {
  readonly confidence: ProjectConfidence;
  readonly state: Project;
  readonly questionFactory: Pick<NeedFactory, 'discoverQuestion'>;
  restoreComplexity(amount: number): NeedComplexity;
  elapsed(): number;
  readonly listeners: readonly InvestmentListener<CodeReviewExecutedEvent, CodeReviewIdentifiedEvent>[];
}

/** Review probability for both actual review and anticipation of review. */
export function reviewDiscoveryProbability(
  {
    configuration: {codeComplexity, discoveryRate, buildingRate},
    exposedWork,
    opportunities,
  }: {
    configuration: CodeReviewConfig;
    exposedWork: number;
    opportunities: number;
  },
): number {
  const size = complexityAdjustedSize(exposedWork, codeComplexity);
  return -Math.expm1(-discoveryRate
      * (opportunities / buildingRate) / size);
}

export function validateReviewConfiguration({required, minimumCost, discoveryRate, capacity, latency}: CodeReviewConfig): void {
  if (required) {
    check(Number.isFinite(minimumCost) && minimumCost > 0 &&
        Number.isFinite(discoveryRate) && discoveryRate >= 0 &&
        capacity >= 2 && Number.isFinite(latency) &&
        latency >= 0, 'invalid review configuration');
  }
}

/** One review of submitted implementation. It completes and leaves the queue. */
export class CodeReview implements ReviewInvestment {
  private readonly identity = Symbol();
  private readonly batch?: PendingReview;
  private unsubscribe?: () => void;
  private completed = false;

  private readonly configuration: CodeReviewConfig;
  private readonly execution?: ReviewExecution;

  constructor(
    {
      configuration,
      batch,
      execution,
    }: {
      configuration: CodeReviewConfig;
      batch?: Omit<PendingReview, 'readyDay'> & {readyDay?: number};
      execution?: ReviewExecution;
    },
  ) {
    this.configuration = configuration;
    this.execution = execution;
    if (batch) {
      this.batch = {...batch, readyDay: batch.readyDay ?? this.dependencies.elapsed() + configuration.latency};
    }
  }

  private get dependencies(): ReviewExecution {
    if (!this.execution) {
      throw Error('code review has no execution dependencies');
    }
    return this.execution;
  }

  identified(): void {
    if (!this.batch) {
      throw Error('code review has no submitted work');
    }
    const execution = this.dependencies;
    this.unsubscribe = execution.state.onInvalidation(fraction => {
      this.batch!.workUnits *= 1 - fraction;
      this.changed();
    });
    const event: CodeReviewIdentifiedEvent = {
      investment: this, kind: 'codeReview', identity: this.identity, review: {...this.batch},
    };
    for (const listener of execution.listeners) {
      listener.onIdentified?.(event);
    }
  }

  addFeedback(opportunities: number): void {
    if (!this.batch || this.completed) {
      throw Error('code review is not pending');
    }
    this.batch.feedbackOpportunities += opportunities;
    this.changed();
  }

  private changed(): void {
    this.dependencies.state.reviewChanged({identity: this.identity, review: this.batch!});
  }

  nextAvailability(): {day: number; waitEvent: string} | undefined {
    return this.configuration.required && this.batch && !this.completed
        ? {day: this.batch.readyDay, waitEvent: 'wait_review'} : undefined;
  }

  availability(): InvestmentAvailability {
    const next = this.nextAvailability();
    return next && this.execution && next.day <= this.execution.elapsed() + 1e-9
        ? 'immediate' : 'unavailable';
  }

  economicValue(): number {
    // Preserve the immediate-review mandate; economic review timing is separate.
    return 0;
  }

  /** Review cost depends on the completed need's own complexity. */
  cost({amount, complexity: {requirements_complexity, code_complexity}}: {amount: number; complexity: NeedComplexity}): number {
    const multiplier = 1 + Math.max(0, amount) / this.configuration.buildingRate
        * (1 + requirements_complexity + code_complexity);
    // Observed team-61 gross review-session P90/P10 = 147.2/6, rounded.
    return this.configuration.minimumCost * Math.min(24.5, multiplier);
  }

  get assignedPeople(): readonly number[] {
    return this.batch?.assignee === undefined ? [] : [this.batch.assignee];
  }
  canAssign(person: number): boolean {
    return !!this.batch && this.batch.assignee === undefined && this.batch.author !== person;
  }
  assign({person, restored = false}: {person: number; restored?: boolean}): AssignmentActivity {
    if (restored) {
      check(this.assignedPeople.includes(person), 'invalid restored review assignment');
    } else {
      check(this.canAssign(person), 'ineligible reviewer');
      this.batch!.assignee = person;
      this.changed();
    }
    return {kind: 'codeReview'};
  }

  updateEconomicValue(_day: number): void {}

  assignmentEffort(): number {
    return this.remainingCost();
  }

  intervalCapacity(): number {
    return Math.min(WORK_INTERVAL, this.remainingCost());
  }

  private remainingCost(): number {
    return this.batch ? Math.max(0, this.cost({amount: this.batch.workUnits, complexity: this.complexity(this.batch)}) - (this.batch.spent ?? 0)) : 0;
  }

  execute({project, effort = this.intervalCapacity()}: {project: InvestmentContext; effort?: number}): void {
    const batch = this.batch;
    if (!batch || this.availability() !== 'immediate') {
      throw Error('code review is unavailable');
    }
    const execution = this.dependencies;
    const complexity = this.complexity(batch);
    const cost = Math.min(effort, this.remainingCost());
    const {confidence} = execution;
    project.spend({effort: cost, work: () => {}});
    batch.spent = (batch.spent ?? 0) + cost;
    this.changed();
    for (const listener of execution.listeners) {
      listener.onSpent?.({investment: this, kind: 'codeReview', effort: cost});
    }
    if (this.remainingCost() > 1e-9) {
      return;
    }
    const reviewer = batch.assignee;
    project.complete(() => {
      const channel = confidence.channel(Channel.ExistingHow);
      const expected = channel.applyDetection(reviewDiscoveryProbability({
        configuration: this.configuration,
        exposedWork: confidence.scope(Channel.ExistingHow),
        opportunities: batch.feedbackOpportunities,
      }));
      const found = channel.discoverFeedbackQuestions({
        expected,
        addQuestion: random => {
          project.add(execution.questionFactory.discoverQuestion(
              {source: DiscoverySource.Feedback, rng: random, context: execution.state.discoveryContext()}));
        },
      });
      this.completed = true;
      delete batch.assignee;
      this.unsubscribe?.();
      project.remove(this);
      const event: CodeReviewExecutedEvent = {
        investment: this, kind: 'codeReview', completed: true, identity: this.identity,
        effort: cost, accepted: batch.workUnits, found,
      };
      for (const listener of execution.listeners) {
        listener.onExecuted?.({event, context: project});
      }
      project.log({action: 'code_review', details: {author: batch.author ?? -1, reviewer: reviewer ?? -1, accepted: batch.workUnits, found, cost: batch.spent ?? cost, ...complexity}});
    });
  }

  private complexity(batch: PendingReview): NeedComplexity {
    const {requirementsComplexity, codeComplexity} = batch;
    if (requirementsComplexity !== undefined && codeComplexity !== undefined) {
      return {requirements_complexity: requirementsComplexity, code_complexity: codeComplexity};
    }
    const restored = this.dependencies.restoreComplexity(batch.workUnits);
    return {
      requirements_complexity: requirementsComplexity ?? restored.requirements_complexity,
      code_complexity: codeComplexity ?? restored.code_complexity,
    };
  }
}
