import type {ModelConfiguration} from './config.js';
import type {
  SimulationOptions,
  SimulationResult,
  Event,
  Snapshot,
  Project,
  Investment,
} from './common/types.js';
import {check, sum} from './common/utils.js';
import {Channel, detectionChannels, WORK_INTERVAL} from './common/types.js';
import {
  ProjectConfidence,
  DetectionReport,
  CodeReview,
  ReviewReport,
  validateReviewConfiguration,
  DetectionPolicy,
} from './detection/index.js';
import type {DetectionExecution, ReviewExecution} from './detection/index.js';
import {ReleasePolicy, ReleaseReport} from './release/index.js';
import {Person} from './person.js';
import {InvestmentQueue} from './investment-queue.js';
import {Expenditure} from './expenditure.js';
import {CheckpointRecorder} from './checkpoint-recorder.js';
import {
  AlignmentReport,
  ImplementationWork,
  createQuestionFactory,
  auditDelivery,
  questionStatistics,
} from './alignment-needs/index.js';
import type {InvestmentContext} from './common/types.js';
import {createProject} from './project.js';

/** Run one simulation from its starting configuration or an observed snapshot. */
export function simulateProject(
  configuration: ModelConfiguration,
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
  private readonly releaseReport: ReleaseReport;
  private readonly fixedScope: boolean;
  private readonly project: Project;
  private readonly confidence: ProjectConfidence;
  private readonly reviewReport: ReviewReport;
  private readonly detectionReport: DetectionReport;
  private readonly expenditure: Expenditure;
  private readonly queue = new InvestmentQueue();
  private readonly implementation: ImplementationWork;
  private readonly questionFactory: ReturnType<typeof createQuestionFactory>;
  private readonly alignmentReport: AlignmentReport;
  private readonly investmentContext: InvestmentContext;
  private readonly events: Event[] = [];
  private readonly checkpoints: CheckpointRecorder;
  private readonly people: Person[];
  private readonly initialParticipantEffort: number;
  private reportDuration = 0;
  private reportAllocated = 0;
  private readonly completedThisInterval: (() => void)[] = [];
  constructor(
    private readonly configuration: ModelConfiguration,
    private readonly seed: number,
    private readonly options: SimulationOptions
  ) {
    const snapshot = options.snapshot;
    check(Number.isSafeInteger(configuration.project.capacity) && configuration.project.capacity > 0, 'team size must be a positive integer');
    this.people = Array.from({length: configuration.project.capacity}, (_, id) =>
      new Person(id, !!options.trace, snapshot?.people?.find(person => person.id === id)));
    this.initialParticipantEffort = sum(this.people.map(person => person.totalEffort));
    const simulation = this;
    this.fixedScope = configuration.project.fixedScope;
    this.detectionPolicy = new DetectionPolicy(
      configuration.detectionPolicy, !!snapshot, snapshot?.examinationPolicyState);
    this.releasePolicy = new ReleasePolicy(configuration.release);
    this.releaseReport = new ReleaseReport(
        configuration.project.actualScope, configuration.implementation.buildingRate);
    // Hidden needs are a Poisson mean. Confidence is the probability of zero
    // hidden needs: exp(-hiddenNeeds). Consequence severity is independent.
    const initialAccepted = snapshot?.acceptedWork ?? configuration.project.initialAcceptedWork;
    const initialScope = snapshot?.understoodScope ?? configuration.project.actualScope;
    this.confidence = new ProjectConfidence({
      project: configuration.project,
      confidence: configuration.confidence,
      detection: configuration.detection,
    }, {
      initialScope,
      initialAccepted,
      snapshot,
      context: () => this.project.resolutionContext(),
      actualRemaining: () => this.project.actualRemaining,
    }, seed);
    this.expenditure = new Expenditure({
      project: configuration.project, implementation: configuration.implementation,
    }, options);
    const initialPending = (snapshot?.unsubmittedWork ?? 0) +
        sum((snapshot?.pendingReviews ?? []).map(review => review.workUnits));
    this.detectionReport = new DetectionReport(
        this.confidence, () => this.project.understoodScope);
    this.project = createProject({
      actualScope: configuration.project.actualScope,
      understoodScope: initialScope,
      completedWork: initialAccepted + initialPending,
      fixedScope: this.fixedScope,
      implementationIdentified: snapshot?.implementation?.added ?? 0,
      reviewsRequired: configuration.codeReview.required,
      unsubmittedWork: snapshot?.unsubmittedWork ?? 0,
    });
    this.reviewReport = new ReviewReport(this.project, initialPending);
    const reviewExecution: ReviewExecution = {
      confidence: this.confidence,
      state: this.project,
      restoreComplexity: amount => this.implementation.factory.restoreImplementation(amount).complexity,
      elapsed: () => this.expenditure.elapsedDays,
      get questionFactory() { return simulation.questionFactory; },
      listeners: [this.expenditure, this.project, this.reviewReport],
    };
    this.alignmentReport = new AlignmentReport(this.project, snapshot?.implementation);
    this.implementation = new ImplementationWork(configuration.implementation, seed, {
      queue: this.queue,
      state: this.project,
      canBuild: () => !this.detectionPolicy.inPeriod,
      review: {
        required: configuration.codeReview.required,
        feedbackProbability: configuration.codeReview.feedbackProbability,
        create: batch => new CodeReview(configuration.codeReview, batch, reviewExecution),
        incidentalFeedback: (context, opportunities) =>
          this.confidence.channel(Channel.ExistingHow).incidentalFeedback(context, opportunities),
      },
      listeners: [this.expenditure, this.project, this.alignmentReport],
      start: () => {
        this.expenditure.recordFirstBuild();
        this.detectionReport.recordFirstBuild();
      },
      duringImplementation: (effort, amount) =>
        this.confidence.duringImplementation(effort, amount),
      log: (action, details) => this.log(action, details),
    });
    this.questionFactory = createQuestionFactory(
        configuration.resolution, work => this.implementation.factory.planImplementation(work), {
          fixedScope: this.fixedScope,
          releasePolicy: this.releasePolicy,
          channels: this.confidence.questionChannels,
          readContext: () => this.project.resolutionContext(),
          execution: {
            tracksActualScope: this.fixedScope,
            state: this.project,
            duringResolution: effort => this.confidence.duringResolution(effort),
            listeners: [this.expenditure, this.project],
            resizeImplementation: (previous, needs) => this.implementation.resize(previous, needs),
            addScope: amount => this.confidence.addScope(amount),
          },
        });
    const detectionExecution: DetectionExecution = {
      confidence: this.confidence,
      questionFactory: this.questionFactory,
      state: this.project,
      implementationFactory: this.implementation.factory,
      listeners: [this.expenditure],
      reconcileScope: () => {
        const previous = this.project.remainingWork;
        if (this.project.reconcileScope()) {
          this.implementation.resize(previous);
        }
      },
      codeReview: configuration.codeReview,
      policy: this.detectionPolicy,
      confidenceTarget: configuration.release.confidenceTarget,
      readyForRelease: () => this.releasePolicy.readyForRelease(
          this.project.remainingWork, this.project.pendingWork),
    };
    for (const id of detectionChannels) {
      const channel = this.confidence.channel(id);
      channel.attachExecution(detectionExecution);
      channel.restoreProgress(snapshot?.detectionProgress?.[id]);
      this.queue.add(channel);
    }
    if (snapshot) {
      for (const batch of snapshot.pendingReviews ?? []) {
        const review = new CodeReview(configuration.codeReview, batch, reviewExecution);
        this.queue.add(review);
        review.identified();
      }
      const scopeGap = this.fixedScope
          ? this.project.actualScope - snapshot.understoodScope : undefined;
      for (const question of this.questionFactory.restoreQuestions(snapshot.knownNeeds ?? [], scopeGap)) {
        this.addInvestment(question);
      }
      this.implementation.restore(snapshot);
    }
    this.reconcileInitialScope();
    this.queue.restoreAssignments(this.people, this.expenditure.elapsedDays);
    for (const person of this.people) person.update(this.expenditure.elapsedDays);
    validateReviewConfiguration(configuration.codeReview);
    if (snapshot && !snapshot.implementation && this.project.unsubmittedWork > 1e-9) {
      throw Error('Snapshot must include active implementation need');
    }
    this.investmentContext = this.createInvestmentContext();
    this.alignmentReport.initialize(this.fixedScope, !!snapshot?.implementation);
    this.checkpoints = new CheckpointRecorder(
        options, () => this.checkpointState(), () => this.snapshot());
  }

  private reconcileInitialScope(): void {
    if (this.fixedScope && !this.options.snapshot) {
      // The initial understood estimate uses the existing scope-change prior,
      // not a second random world or pre-generated list of uncertainties.
      const expectedCorrection = questionStatistics(this.configuration.resolution, Channel.FutureWhat)
        .expectedScopeCorrection;
      const initialScope = this.configuration.project.initialUnderstoodScope ?? Math.max(
        this.project.acceptedWork,
        this.project.actualScope
        - this.confidence.futureWhatHiddenNeeds * expectedCorrection
      );
      check(
        Number.isFinite(initialScope)
        && initialScope >= this.project.acceptedWork,
        'invalid initial understood scope'
      );
      this.project.initializeUnderstoodScope(initialScope);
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
      const needs = this.alignmentReport.summarizeNeeds(this.detectionReport.discoverySummary.discovered);
      const event = {
        action,
        expenditure: this.expenditure.effort,
        acceptedWork: this.project.acceptedWork,
        understoodScope: this.project.understoodScope,
        day: this.expenditure.elapsedDays,
        ...(this.configuration.codeReview.required ? {pendingWork: this.project.pendingWork} : {}),
        ...this.confidence.confidenceState,
        ...(this.fixedScope ? this.project.actualState : {}),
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
      this.expenditure.elapsedDays, this.project.completedWork, this.project.understoodScope);
  }

  private closeDetectionPeriod(): void {
    const event = this.detectionPolicy.close(this.schedulePosition());
    if (event) {
      this.log(event.action, event.details);
    }
  }

  private spend<T>(effort: number, work: () => T): T {
    return this.expenditure.spend(effort, work);
  }

  private addInvestment(investment: Investment): void {
    this.queue.add(investment);
    investment.identified?.();
  }

  private createInvestmentContext(): InvestmentContext {
    return {
      spend: (effort, work) => this.spend(effort, work),
      complete: action => this.completedThisInterval.push(action),
      add: investment => this.addInvestment(investment),
      remove: investment => this.queue.remove(investment),
      log: (action, details) => this.log(action, details),
    };
  }

  private snapshot(): Snapshot {
    const {implementations, ...building} = this.implementation.snapshot();
    return ({
      acceptedWork: this.project.acceptedWork,
      understoodScope: this.project.understoodScope,
      hiddenNeeds: this.confidence.snapshotHiddenNeeds(),
      expenditure: this.expenditure.effort,
      knownNeeds: this.project.questionSnapshots(),
      ...building,
      implementation: {implementations, ...this.alignmentReport.snapshot()},
      remainingImplementation: this.project.remainingWork,
      ...this.project.reviewSnapshot(),
      elapsedDays: this.expenditure.elapsedDays,
      people: this.people.map(person => person.snapshot()),
      detectionProgress: Object.fromEntries(detectionChannels.map(id =>
        [id, this.confidence.channel(id).snapshotProgress()])),
      ...(this.detectionPolicy.scheduled ? {
        examinationPolicyState: this.detectionPolicy.snapshot()
      } : {})
    });
  }

  private result(complete: boolean): SimulationResult {
    const audit = complete
        ? auditDelivery({
          project: this.configuration.project, resolution: this.configuration.resolution,
        }, {
          acceptedWork: this.project.acceptedWork,
          understoodScope: this.project.understoodScope,
          knownNeeds: this.questionFactory.restoreQuestions(this.project.questionSnapshots()),
          hiddenNeeds: this.confidence.hiddenNeeds,
        }, this.questionFactory, this.seed)
        : undefined;
    const release = this.releaseReport.summarize(this.expenditure);
    const timing = this.detectionPolicy.summarizeTiming();
    const elapsed = this.expenditure.elapsedSinceStart;
    const reviews = this.configuration.codeReview.required
        ? this.reviewReport.summarize(elapsed, this.expenditure.reviewEffort) : undefined;
    const checkpoints = this.checkpoints.results;
    const confidenceDays = elapsed;
    const {discovered, ...discoverySummary} = this.detectionReport.discoverySummary;
    return {
      days: this.expenditure.elapsedDays,
      people: this.people.map(person => person.snapshot()),
      expenditure: this.expenditure.summarize(this.fixedScope ? audit?.repairEffort : undefined),
      implementation: this.alignmentReport.summarizeImplementation(
          audit, this.options.trace ?? false),
      confidence: this.detectionReport.summarizeConfidence(confidenceDays, elapsed > 0),
      alignmentNeeds: {
        ...this.alignmentReport.summarizeNeeds(discovered),
        ...discoverySummary,
      },
      ...(audit ? {audit} : {}),
      ...(release ? {release} : {}),
      ...(reviews ? {reviews} : {}),
      ...(timing ? {timing} : {}),
      ...(checkpoints ? {checkpoints} : {}),
      ...(this.options.trace ? {events: this.events} : {}),
    };
  }

  run(): SimulationResult {
    this.queue.updateEconomicValue(this.expenditure.elapsedDays);
    this.log('initial', {daily: 1});
    try {
      for (let step = 0; step < 100000 / WORK_INTERVAL; step++) {
        const completed = this.step();
        if (completed) {
          return completed;
        }
      }
      throw Error('step limit');
    } catch (error) {
      if (this.options.onPartial && error instanceof Error &&
        ['resource limit', 'step limit'].includes(error.message)) {
        this.finishReport();
        this.options.onPartial(this.result(false), error.message);
      }
      throw error;
    }
  }

  private step(): SimulationResult | undefined {
    this.recordProgress(this.project.remainingWork);
    this.checkpoints.observe(this.expenditure.effort);
    const atRelease = this.releasePolicy.readyForRelease(this.project.remainingWork, this.project.pendingWork);
    this.updateSchedule(atRelease);
    const needsDetection = !this.confidence.meetsConfidence(this.configuration.release.confidenceTarget);
    const day = this.expenditure.elapsedDays;
    if (this.people.some(person => !person.investment)) {
      const assigned = this.queue.assignAvailable(this.people, day, atRelease, needsDetection);
      if (!assigned && !atRelease && this.detectionPolicy.inPeriod && (this.people.every(person => !person.investment) ||
          !this.detectionPolicy.allowsDetection())) {
        this.closeDetectionPeriod();
        this.queue.assignAvailable(this.people, day, false, needsDetection);
      }
    }

    // The people themselves own commitments; group them only for executing
    // an interval's simultaneous effort on the same investment.
    const groups = new Map<Investment, Person[]>();
    for (const person of this.people) {
      const investment = person.investment;
      if (investment) {
        const participants = groups.get(investment) ?? [];
        participants.push(person);
        groups.set(investment, participants);
      }
    }
    if (!groups.size && atRelease && !needsDetection) {
      this.checkAccounting();
      check(Math.abs(sum(this.people.map(person => person.totalEffort)) -
        this.initialParticipantEffort - this.expenditure.effortSinceStart) < 1e-6, 'participant effort accounting');
      this.finishReport();
      return this.result(true);
    }
    const intervalCost = this.people.length * WORK_INTERVAL;
    if (this.expenditure.effort + intervalCost > this.expenditure.limit + 1e-8) {
      throw Error('resource limit');
    }
    if (!groups.size && !this.queue.nextAvailability() &&
        !Number.isFinite(this.detectionPolicy.nextTime)) {
      throw Error(atRelease ? 'resource limit' : 'building requires detected implementation work');
    }
    const allocations = Array.from(groups, ([investment, people]) => {
      const effort = Math.min(people.length * WORK_INTERVAL, investment.intervalCapacity());
      return {investment, people, effort};
    });
    this.detectionReport.observe(WORK_INTERVAL, () => {
      this.expenditure.advanceInterval();
      this.reviewReport.observeInterval(WORK_INTERVAL, !allocations.length, () => {
        const beforeInterval = this.expenditure.effort;
        for (const {investment, effort, people} of allocations) {
          const before = this.expenditure.effort;
          investment.execute(this.investmentContext, effort);
          const spent = this.expenditure.effort - before;
          for (const person of people) {
            person.record(spent / people.length);
            person.recordIdle(Math.max(0, WORK_INTERVAL - spent / people.length));
          }
        }
        for (const person of this.people) {
          if (!person.investment) person.recordIdle(WORK_INTERVAL);
        }
        this.expenditure.recordIdle(Math.max(0, intervalCost - (this.expenditure.effort - beforeInterval)));
        for (const complete of this.completedThisInterval) complete();
        this.completedThisInterval.length = 0;
        const end = this.expenditure.elapsedDays;
        for (const person of this.people) person.update(end);
        this.queue.updateEconomicValue(end);
      });
    });
    this.reportDuration += WORK_INTERVAL;
    this.reportAllocated += sum(allocations.map(allocation => allocation.effort));
    if (this.reportDuration >= 1 - 1e-9) this.finishReport();
    return undefined;
  }

  private finishReport(): void {
    if (this.reportDuration <= 0) return;
    this.log('day_end', {allocated: this.reportAllocated, duration: this.reportDuration,
      ...this.expenditure.finishDay()});
    this.reportDuration = 0;
    this.reportAllocated = 0;
  }

  private recordProgress(remainingWork: number): void {
    this.releaseReport.observe(remainingWork, this.expenditure, this.confidence);
    this.project.checkImplementationBalance();

  }
  private checkpointState() {
    const detection = this.expenditure.detectionEffort;
    return {
      expenditure: this.expenditure.effort,
      buildingEffort: this.expenditure.buildingEffort,
      existingDetectionEffort: detection.existingDetection,
      futureDetectionEffort: detection.futureDetection,
      resolutionEffort: this.expenditure.resolutionEffort,
      reviewEffort: this.expenditure.reviewEffort,
      acceptedWork: this.project.acceptedWork,
      understoodScope: this.project.understoodScope,
      pendingWork: this.project.pendingWork,
      ...(this.fixedScope ? this.project.actualState : {}),
    };
  }

  private updateSchedule(atRelease: boolean): void {
    const event = this.detectionPolicy.update(this.schedulePosition(), atRelease);
    if (event) {
      this.log(event.action, event.details);
    }
  }

  private checkAccounting(): void {
    this.expenditure.checkAccounting();
    this.project.checkAccounting();

  }
}
