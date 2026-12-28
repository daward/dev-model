import {hasFixedScope} from './config.js';
import type { Config } from './config.js';
import type {
  SimulationOptions,
  SimulationResult,
  Event,
  ResearchCheckpoint,
  Snapshot,
  Project,
  DeliveryAudit,
  ExpenditureSummary,
  ReleaseSummary,
  TimingSummary,
} from './types.js';
import {check, complexityAdjustedSize} from './common.js';
import {Channel} from './types.js';
import {
  ProjectConfidence,
  DetectionFactory,
  DetectionReport,
  createWorkAcceptance,
  DetectionPolicy,
} from './detection/index.js';
import {ReleasePolicy} from './release/index.js';
import {
  DiscoveryStreams,
} from './random.js';
import {InvestmentQueue} from './investment-queue.js';
import {
  AlignmentReport,
  ImplementationWork,
  QuestionCollection,
  questionStatistics,
} from './alignment-needs/index.js';
import type {Investment, InvestmentContext} from './types.js';
import {createProject} from './project.js';

/** Run one simulation from its starting configuration or an observed snapshot. */
export function simulateProject(
  configuration: Config,
  seed: number,
  options: SimulationOptions = {}
): SimulationResult {
  return new Simulation(configuration, seed, options).run();
}

/** All mutable state belongs to this one simulation. The actions below use
 * the same state and economic equations; there is no second decision engine.
 */
class Simulation {
  private readonly detectionPolicy: DetectionPolicy;
  private readonly releasePolicy: ReleasePolicy;
  private readonly fixedScope: boolean;
  private readonly project: Project;
  private readonly confidence: ProjectConfidence;
  private readonly acceptance: ReturnType<typeof createWorkAcceptance>;
  private readonly detectionFactory: DetectionFactory;
  private readonly detectionReport: DetectionReport;
  private expenditure: number;
  private elapsed: number;
  private readonly queue = new InvestmentQueue();
  private readonly implementation: ImplementationWork;
  private readonly questions: QuestionCollection;
  private readonly alignmentReport: AlignmentReport;
  private readonly investmentContext: InvestmentContext;
  private readonly startingExpenditure: number;
  private readonly startingExposedWork: number;
  private readonly budget: number;
  private readonly startElapsed: number;
  private firstBuild: number | undefined = undefined;
  private timingDecisions: number = 0;
  private timingDeferrals: number = 0;
  private readonly deferUntilBuiltUnits: number;
  private readonly forcedActions: (() => Investment)[] = [];
  private implementationCompletion?: Pick<
    ReleaseSummary, 'implementationEffort' | 'implementationDay' |
    'existingConfidenceAtImplementation' | 'futureConfidenceAtImplementation'
  >;
  private readonly events: Event[] = [];
  private readonly checkpointTargets: number[];
  private readonly checkpoints: ResearchCheckpoint[] = [];
  private nextCheckpointIndex: number = 0;
  constructor(
    private readonly configuration: Config,
    private readonly seed: number,
    private readonly options: SimulationOptions
  ) {
    const snapshot = options.snapshot;
    this.fixedScope = hasFixedScope(configuration);
    check(
      configuration.world_model === undefined
      || configuration.world_model === 'legacy'
      || this.fixedScope,
      'invalid world model'
    );
    this.detectionPolicy = new DetectionPolicy(
      configuration, !!snapshot, snapshot?.examinationPolicyState);
    check(
      configuration.decision_policy === 'legacy' ||
      configuration.decision_policy === 'net_value',
      'unsupported decision policy'
    );
    this.releasePolicy = new ReleasePolicy(configuration);
    const discoveryStreams = new DiscoveryStreams(seed);
    // Hidden needs are a Poisson mean. Confidence is the probability of zero
    // hidden needs: exp(-hiddenNeeds). Consequence severity is independent.
    const initialAccepted = snapshot?.acceptedWork ?? configuration.I0;
    const initialScope = snapshot?.understoodScope ?? configuration.T0;
    this.confidence = new ProjectConfidence(configuration, {
      initialScope,
      initialAccepted,
      snapshot,
      context: () => this.implementation.context(),
      actualRemaining: () => this.questions.actualRemaining,
    });
    this.acceptance = createWorkAcceptance(configuration, snapshot, {
      confidence: this.confidence,
      restoreComplexity: amount => this.implementation.restoreComplexity(amount),
      elapsed: () => this.elapsed,
      remainingWork: () => this.implementation.remainingWork,
      discoverQuestions: (channel, expected) =>
        this.questions.discoverQuestions(channel, expected),
      random: discoveryStreams.b,
    });
    this.detectionReport = new DetectionReport(
        this.confidence, () => this.project.understoodScope);
    this.project = createProject({
      actualScope: configuration.T0,
      understoodScope: initialScope,
      completedWork: initialAccepted + this.acceptance.pendingWork,
    });
    this.validateEconomicConfiguration();
    this.expenditure = snapshot?.expenditure ?? 0;
    this.implementation = new ImplementationWork(configuration, seed, {
      queue: this.queue,
      state: this.project,
      canBuild: () => !this.detectionPolicy.inPeriod,
      acceptance: this.acceptance,
      start: () => this.recordFirstBuild(),
      duringImplementation: (effort, amount) =>
        this.confidence.duringImplementation(effort, amount),
      log: (action, details) => this.log(action, details),
    });
    this.questions = new QuestionCollection(configuration, seed, {
      queue: this.queue,
      streams: discoveryStreams,
      state: this.project,
      releasePolicy: this.releasePolicy,
      channels: this.confidence.questionChannels,
      acceptance: this.acceptance,
      addScope: amount => this.confidence.addScope(amount),
      duringResolution: effort => this.confidence.duringResolution(effort),
    }, this.implementation);
    this.detectionFactory = new DetectionFactory({
      confidence: this.confidence,
      recordEffort: (channel, effort) => this.detectionReport.recordEffort(channel, effort),
      discoverQuestions: (channel, expected) => this.questions.discoverQuestions(channel, expected),
      reconcileScope: () => this.questions.reconcileScope(),
      discoverImplementation: probability => this.implementation.discoverImplementation(probability),
    }, {
      context: () => this.implementation.context(),
      needs: this.questions,
      acceptance: this.acceptance,
      requiresImplementationDiscovery: () => this.implementation.requiresImplementationDiscovery,
    }, this.detectionPolicy);
    this.queue.add(this.acceptance);
    for (const investment of this.detectionFactory.investments()) {
      this.queue.add(investment);
    }
    if (snapshot) {
      this.questions.restore(snapshot);
      this.implementation.restore(snapshot);
    }
    this.reconcileInitialScope();
    this.acceptance.validateSnapshot(snapshot);
    this.elapsed = snapshot?.elapsedDays
      ?? this.expenditure / configuration.R;
    complexityAdjustedSize(1, configuration.requirements_complexity);
    complexityAdjustedSize(1, configuration.code_complexity);
    this.investmentContext = this.createInvestmentContext();
    this.startingExpenditure = this.expenditure;
    this.startingExposedWork = this.project.completedWork;
    this.budget = options.budget
      ?? 10 * configuration.T0 / configuration.kB;
    this.startElapsed = this.elapsed;
    this.alignmentReport = new AlignmentReport(
        this.project, this.implementation, this.questions, {
          fixedScope: this.fixedScope,
          restoredImplementation: !!snapshot?.implementation,
        });
    this.deferUntilBuiltUnits = options.timingFirstAction?.deferBuild ?? 0;
    const forcedResolution = options.timingFirstAction?.resolve;
    if (forcedResolution !== undefined) {
      this.forcedActions.push(() => {
        const need = this.questions.questions[forcedResolution];
        check(!!need, 'resolution requires a known need');
        return need;
      });
    }
    const forcedDetection = options.timingFirstAction?.review;
    if (forcedDetection) {
      this.forcedActions.push(() => this.detectionFactory.forcedInvestment(
          forcedDetection.channel, forcedDetection.activeEffort));
    }
    this.checkpointTargets = options.checkpoints ?? [];
  }

  private validateEconomicConfiguration(): void {
    check(
      Number.isFinite(this.configuration.scope_change_magnitude) &&
      this.configuration.scope_change_magnitude >= 0 &&
      Number.isFinite(this.configuration.confidence_decay) &&
      this.configuration.confidence_decay >= 0 &&
      this.configuration.R > 0 &&
      this.configuration.kB > 0 &&
      this.confidence.valid &&
      this.configuration.kR > 0 &&
      this.configuration.thetaI > 0 &&
      this.configuration.thetaF > 0 &&
      this.configuration.CG > 0 &&
      this.configuration.CG < 1 &&
      this.configuration.build_variability >= 0 &&
      this.configuration.build_variability < 1,
      'invalid configuration'
    );
  }

  private reconcileInitialScope(): void {
    if (this.fixedScope && !this.options.snapshot) {
      // The initial understood estimate uses the existing scope-change prior,
      // not a second random world or pre-generated list of uncertainties.
      const expectedCorrection = questionStatistics(this.configuration, Channel.FutureWhat)
        .expectedScopeCorrection;
      const initialScope = this.configuration.initial_understood_scope ?? Math.max(
        this.implementation.acceptedWork,
        this.project.actualScope
        - this.confidence.futureWhatHiddenNeeds * expectedCorrection
      );
      check(
        Number.isFinite(initialScope)
        && initialScope >= this.implementation.acceptedWork,
        'invalid initial understood scope'
      );
      this.project.correctUnderstoodScope(initialScope - this.project.understoodScope);
      if (this.confidence.scopeKnown(1e-12)) {
        check(
          Math.abs(this.project.understoodScope - this.project.actualScope) < 1e-8,
          'perfect understanding requires the true scope estimate'
        );
      }
    }

  }

  private log(action: string, details: Record<string, number> = {}) {
    if (this.options.trace || this.options.onEvent) {
      const needs = this.alignmentReport.summarizeNeeds();
      const event = {
        action,
        expenditure: this.expenditure,
        acceptedWork: this.implementation.acceptedWork,
        understoodScope: this.project.understoodScope,
        ...this.acceptance.acceptanceState(this.elapsed),
        ...this.confidence.confidenceState,
        ...(this.fixedScope ? this.questions.actualState : {}),
        open_alignment_needs: needs.open,
        open_implementation_needs: needs.implementationOpen,
        open_question_needs: needs.openQuestions,
        identified_alignment_needs: needs.identified,
        ...details
      };
      if (this.options.trace) {
        this.events.push(event);
      }
      this.options.onEvent?.(event);
    }
  }

  private schedulePosition(): number {
    return this.detectionPolicy.position(
      this.elapsed, this.project.completedWork, this.project.understoodScope);
  }

  private closeDetectionPeriod(): void {
    const event = this.detectionPolicy.close(this.schedulePosition());
    if (event) {
      this.log(event.action, event.details);
    }
  }

  private spend<T>(effort: number, work: () => T): T {
    if (this.expenditure + effort > this.budget + 1e-8) {
      throw Error('resource limit');
    }
    const days = effort / this.configuration.R;
    const result = this.acceptance.observeEffort(
        effort, () => this.detectionReport.observe(days, work));
    this.expenditure += effort;
    this.elapsed += days;
    return result;
  }

  private idleUntil(day: number, waitEvent: string): void {
    const idleDuration = Math.max(0, day - this.elapsed);
    check(idleDuration > 0, 'nonpositive idle');
    this.acceptance.recordIdle(idleDuration);
    this.detectionReport.observe(idleDuration, () => this.confidence.idle(idleDuration));
    this.elapsed += idleDuration;
    this.log(waitEvent, {duration: idleDuration});
  }

  private recordFirstBuild(): void {
    if (this.firstBuild === undefined) {
      this.firstBuild = this.expenditure;
      this.detectionReport.recordFirstBuild();
    }
  }

  private createInvestmentContext(): InvestmentContext {
    return {
      spend: (effort, work) => this.spend(effort, work),
      add: investment => this.queue.add(investment),
      remove: investment => this.queue.remove(investment),
      log: (action, details) => this.log(action, details),
    };
  }

  private snapshot(): Snapshot {
    return ({
      acceptedWork: this.implementation.acceptedWork,
      understoodScope: this.project.understoodScope,
      hiddenNeeds: this.confidence.hiddenNeeds,
      expenditure: this.expenditure,
      ...this.questions.snapshot(),
      ...this.implementation.snapshot(),
      remainingImplementation: this.implementation.remainingWork,
      ...this.acceptance.snapshot(),
      elapsedDays: this.elapsed,
      ...(this.detectionPolicy.scheduled ? {
        examinationPolicyState: this.detectionPolicy.snapshot()
      } : {})
    });
  }

  private summarizeExpenditure(audit?: DeliveryAudit): ExpenditureSummary {
    return {
      total: this.expenditure,
      limit: this.budget,
      building: this.implementation.buildingEffort,
      resolution: this.questions.resolutionEffort,
      ...this.detectionReport.expenditureSummary,
      beforeFirstBuild: this.firstBuild ?? 0,
      ...(this.fixedScope && audit ? {
        includingRemainingBuild: this.expenditure + audit.repairEffort,
      } : {}),
    };
  }

  private summarizeRelease(): ReleaseSummary | undefined {
    const completion = this.implementationCompletion;
    if (!completion) {
      return undefined;
    }
    const panicEffort = this.expenditure - completion.implementationEffort;
    return {
      ...completion,
      panicEffort,
      panicPercentage: 100 * panicEffort / (this.configuration.T0 / this.configuration.kB),
      panicDays: this.elapsed - completion.implementationDay,
    };
  }

  private summarizeTiming(): TimingSummary | undefined {
    if (!this.detectionPolicy.scheduled && !this.options.timingLookahead) {
      return undefined;
    }
    return {
      ...(this.detectionPolicy.scheduled ? {
        examinationPeriods: this.detectionPolicy.periods,
      } : {}),
      ...(this.options.timingLookahead ? {
        decisions: this.timingDecisions,
        deferrals: this.timingDeferrals,
      } : {}),
    };
  }

  private result(complete: boolean): SimulationResult {
    const audit = complete
        ? this.questions.audit(this.confidence.hiddenNeeds)
        : undefined;
    const release = this.summarizeRelease();
    const timing = this.summarizeTiming();
    const elapsed = this.elapsed - this.startElapsed;
    const reviews = this.acceptance.summarizeReviews(elapsed);
    const confidenceDays = reviews
        ? elapsed : (this.expenditure - this.startingExpenditure) / this.configuration.R;
    return {
      days: reviews ? this.elapsed : this.expenditure / this.configuration.R,
      expenditure: this.summarizeExpenditure(audit),
      implementation: this.alignmentReport.summarizeImplementation(
          audit, this.options.trace ?? false),
      confidence: this.detectionReport.summarizeConfidence(confidenceDays, elapsed > 0),
      alignmentNeeds: this.alignmentReport.summarizeNeeds(),
      ...(audit ? {audit} : {}),
      ...(release ? {release} : {}),
      ...(reviews ? {reviews} : {}),
      ...(timing ? {timing} : {}),
      ...(this.checkpointTargets.length ? {checkpoints: this.checkpoints.slice()} : {}),
      ...(this.options.trace ? {events: this.events} : {}),
    };
  }

  run(): SimulationResult {
    this.log('initial');
    try {
      for (let step = 0; step < 100000; step++) {
        const completed = this.step();
        if (completed) {
          return completed;
        }
      }
      throw Error('step limit');
    } catch (error) {
      if (this.options.onPartial && error instanceof Error &&
        ['resource limit', 'step limit'].includes(error.message)) {
        this.options.onPartial(this.result(false), error.message);
      }
      throw error;
    }
  }

  private step(): SimulationResult | undefined {
    const remainingWork = this.implementation.remainingWork;
    this.recordProgress(remainingWork);
    this.recordCheckpoints();
    this.queue.prepare();
    const immediate = this.queue.immediate();
    if (immediate) {
      immediate.execute(this.investmentContext);
      return undefined;
    }

    const atRelease = this.implementation.readyForRelease;
    this.updateSchedule(atRelease);
    if (atRelease) {
      if (this.releasePolicy.prepareRelease(
          {
            questions: () => this.questions.questions,
            context: this.implementation.context(),
            confidence: this.confidence,
            detection: this.detectionFactory,
          }, this.investmentContext)) {
        this.checkAccounting();
        return this.result(true);
      }
      return undefined;
    }

    const allowOptional = this.implementation.builtUnits + 1e-9 >= this.deferUntilBuiltUnits;
    const action = this.queue.best(allowOptional);
    const forced = this.forcedActions.shift();
    if (forced) {
      forced().execute(this.investmentContext);
      return undefined;
    }
    this.recordTimingDecision(
        action?.availability() === 'optional' ? action : undefined, remainingWork);
    if (action) {
      action.execute(this.investmentContext);
      return undefined;
    }
    this.closeDetectionPeriod();
    const next = this.queue.best(false);
    if (next) {
      next.execute(this.investmentContext);
      return undefined;
    }
    const available = this.queue.nextAvailability();
    if (available && remainingWork <= 1e-9) {
      this.idleUntil(Math.min(available.day, this.detectionPolicy.nextTime), available.waitEvent);
      return undefined;
    }
    throw new Error('building requires detected implementation work');
  }

  private recordTimingDecision(action: Investment | undefined, remainingWork: number): void {
    if (!this.options.timingLookahead || remainingWork <= 1e-9 ||
        this.questions.questions.some(need => need === action)) {
      return;
    }
    this.timingDecisions++;
    if ((!action || action === this.implementation.nextImplementation()) && this.implementation.identifiedWork > 1e-9) {
      this.timingDeferrals++;
    }
  }

  private recordProgress(remainingWork: number): void {
    if (remainingWork <= 1e-9 && !this.implementationCompletion) {
      this.implementationCompletion = {
        implementationEffort: this.expenditure,
        implementationDay: this.elapsed,
        existingConfidenceAtImplementation: this.confidence.existingConfidence,
        futureConfidenceAtImplementation: this.confidence.futureConfidence,
      };
    }
    check(
      this.implementation.identifiedWork <= remainingWork + 1e-6,
      'queue balance'
    );

  }
  private recordCheckpoints(): void {
    const detection = this.detectionReport.expenditureSummary;
    while (this.nextCheckpointIndex < this.checkpointTargets.length
      && this.expenditure >= this.checkpointTargets[this.nextCheckpointIndex] - 1e-9) {
      const checkpoint: ResearchCheckpoint = {
        checkpoint: this.checkpointTargets[this.nextCheckpointIndex],
        expenditure: this.expenditure,
        buildingEffort: this.implementation.buildingEffort,
        existingDetectionEffort: detection.existingDetection,
        futureDetectionEffort: detection.futureDetection,
        resolutionEffort: this.questions.resolutionEffort,
        reviewEffort: this.acceptance.effort,
        acceptedWork: this.implementation.acceptedWork,
        understoodScope: this.project.understoodScope,
        pendingWork: this.implementation.pendingWork,
        ...(this.fixedScope ? this.questions.actualState : {})
      };
      this.checkpoints.push(checkpoint);
      this.options.onCheckpoint?.({...checkpoint}, this.snapshot());
      this.nextCheckpointIndex++;
    }

  }
  private updateSchedule(atRelease: boolean): void {
    const event = this.detectionPolicy.update(this.schedulePosition(), atRelease);
    if (event) {
      this.log(event.action, event.details);
    }
  }

  private checkAccounting(): void {
    const detection = this.detectionReport.expenditureSummary;
    check(
      Math.abs(
        this.expenditure - this.startingExpenditure - this.implementation.buildingEffort -
        detection.existingDetection - detection.futureDetection - this.questions.resolutionEffort - this.acceptance.effort
      ) < 1e-6 &&
      Math.abs(this.project.completedWork - this.startingExposedWork - this.implementation.builtUnits
        + this.questions.invalidatedWork) < 1e-6 &&
      Math.abs(this.project.understoodScope - this.alignmentReport.initialUnderstoodScope
        - this.questions.correctedScope) < 1e-6,
      'accounting'
    );

  }
}
