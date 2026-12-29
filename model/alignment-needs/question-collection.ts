import {sum} from '../common.js';
import type {ModelConfiguration} from '../config.js';
import type {DiscoveryStreams, Random} from '../random.js';
import type {InvestmentQueue} from '../investment-queue.js';
import {Channel, channelRecord} from '../types.js';
import type {
  AlignmentNeed,
  ChannelValues,
  DetectionChannel,
  DiscoveryContext,
  DeliveryAudit,
  Project,
  ReleaseRule,
  Snapshot,
  WorkAcceptance,
} from '../types.js';
import {auditDelivery} from './audit.js';
import {createQuestionFactory, snapshotQuestion} from './question.js';
import type {ImplementationWork} from './implementation-work.js';

interface QuestionContext {
  readonly queue: InvestmentQueue;
  readonly streams: DiscoveryStreams;
  readonly state: Project;
  readonly releasePolicy: ReleaseRule;
  readonly channels: Readonly<ChannelValues<DetectionChannel>>;
  readonly acceptance: WorkAcceptance;
  duringResolution(effort: number): void;
  addScope(amount: number): void;
}

/** Discovered questions and the consequences they reveal about the project. */
export class QuestionCollection {
  private readonly factory;
  private invalidated = 0;
  private scopeCorrection = 0;
  private resolutionSpent = 0;
  private readonly discoveries = channelRecord(() => 0);

  constructor(
    private readonly configuration: Pick<ModelConfiguration, 'project' | 'resolution'>,
    private readonly seed: number,
    private readonly project: QuestionContext,
    private readonly implementation: ImplementationWork,
  ) {
    this.factory = createQuestionFactory(
        configuration.resolution, work => implementation.planImplementation(work), {
          fixedScope: configuration.project.fixedScope,
          releasePolicy: project.releasePolicy,
          channels: project.channels,
          readContext: () => implementation.context(),
          execution: {
            tracksActualScope: configuration.project.fixedScope,
            state: project.state,
            acceptance: project.acceptance,
            duringResolution: effort => project.duringResolution(effort),
            recordEffort: effort => { this.resolutionSpent += effort; },
            recordResolution: (loss, correction) => {
              this.invalidated += loss;
              this.scopeCorrection += correction;
            },
            resizeImplementation: (previous, needs) => implementation.resize(previous, needs),
            addScope: amount => project.addScope(amount),
          },
        });
  }

  restore(snapshot: Snapshot): void {
    const scopeGap = this.configuration.project.fixedScope
        ? this.configuration.project.actualScope - snapshot.understoodScope : undefined;
    for (const question of this.factory.restoreQuestions(snapshot.knownNeeds ?? [], scopeGap)) {
      this.project.queue.add(question);
    }
  }

  discoverQuestions(channel: Channel, expected: number): number {
    const count = this.project.streams.poisson(channel, Math.max(0, expected));
    // Each question may change the facts used to create the next one.
    for (let i = 0; i < count; i++) {
      this.discoverQuestion(channel, this.project.streams.mark(channel));
    }
    return count;
  }

  private discoverQuestion(channel: Channel, random: Random): void {
    const {actualScope, understoodScope, completedWork} = this.project.state;
    const fixedScope = this.configuration.project.fixedScope;
    const context: DiscoveryContext = {
      exposedWork: completedWork,
      understoodScope,
      actual: fixedScope
          ? {scope: actualScope, validWork: this.validImplementation()} : undefined,
      scopeGap: fixedScope
          ? actualScope - understoodScope - this.knownScopeCorrection() : undefined,
    };
    this.project.queue.add(this.factory.discoverQuestion(channel, random, context));
    this.discoveries[channel]++;
  }

  audit(hiddenNeeds: Readonly<ChannelValues<number>>): DeliveryAudit {
    return auditDelivery(this.configuration, {
      acceptedWork: this.implementation.acceptedWork,
      understoodScope: this.project.state.understoodScope,
      knownNeeds: this.questions,
      hiddenNeeds,
    }, this.factory, this.seed);
  }

  get invalidatedWork(): number {
    return this.invalidated;
  }

  get correctedScope(): number {
    return this.scopeCorrection;
  }

  reconcileScope(): void {
    const state = this.project.state;
    const correction = state.actualScope - state.understoodScope -
        this.knownScopeCorrection();
    if (Math.abs(correction) <= 1e-9) {
      return;
    }
    const previousRemaining = this.implementation.remainingWork;
    this.scopeCorrection += state.correctUnderstoodScope(correction);
    this.implementation.resize(previousRemaining);
  }

  estimateQuestion(channel: Channel, size: number) {
    return this.factory.estimateQuestion(channel, size);
  }

  get actualRemaining(): number {
    return Math.max(0, this.project.state.actualScope - this.validImplementation());
  }

  get actualState() {
    const {actualScope, completedWork} = this.project.state;
    const actualRemainingWork = this.actualRemaining;
    const usefulWork = actualScope - actualRemainingWork;
    return {
      actualScope,
      actualRemainingWork,
      actual_useful_work: Math.max(0, usefulWork),
      actual_unnecessary_work: Math.max(0, completedWork - usefulWork),
    };
  }

  get resolutionEffort(): number {
    return this.resolutionSpent;
  }

  get summary() {
    const discoveries = this.discoveries;
    return {
      discovered: sum(Object.values(discoveries)),
      openQuestions: this.questions.length,
      existingQuestions: discoveries[Channel.ExistingWhat] +
          discoveries[Channel.CodeReview] + discoveries[Channel.ExistingHow],
      futureQuestions: discoveries[Channel.FutureWhat] +
          discoveries[Channel.FutureHow],
      codeReviewQuestions: discoveries[Channel.CodeReview],
      existingWhat: discoveries[Channel.ExistingWhat],
      futureWhat: discoveries[Channel.FutureWhat],
      existingHow: discoveries[Channel.ExistingHow],
      futureHow: discoveries[Channel.FutureHow],
    };
  }

  snapshot() {
    return {knownNeeds: this.questions.map(snapshotQuestion)};
  }

  get questions(): AlignmentNeed[] {
    return this.project.queue.values().filter((investment): investment is AlignmentNeed =>
      'kind' in investment && investment.kind === 'question');
  }

  private knownScopeCorrection(): number {
    const context = this.implementation.context();
    return sum(this.questions.map(need => need.resolve(context).scopeCorrection));
  }

  private validImplementation(): number {
    const context = this.implementation.context();
    let validWork = context.exposedWork;
    for (const need of this.questions) {
      validWork -= need.resolve({...context, exposedWork: validWork}).implementationInvalidated;
    }
    return validWork;
  }
}
