import type {ModelConfiguration} from './config.js';
import type {
  SimulationOptions,
  SimulationResult,
  Event,
  Snapshot,
  Project,
  Investment,
  LogEntry,
} from './common/types.js';
import {check, sum} from './common/utils.js';
import {Channel, detectionChannels, WORK_INTERVAL} from './common/types.js';
import {
  ProjectConfidence,
  DetectionReport,
  CodeReview,
  ReviewReport,
  validateReviewConfiguration,
} from './detection/index.js';
import type {DetectionExecution, ReviewExecution} from './detection/index.js';
import {ReleasePolicy, ReleaseReport, auditDelivery} from './release/index.js';
import {Person} from './person.js';
import {InvestmentQueue} from './investment-queue.js';
import {Expenditure} from './expenditure.js';
import {CheckpointRecorder} from './checkpoint-recorder.js';
import {
  AlignmentReport,
  buildMultiplier,
  createImplementationFactory,
  createQuestionFactory,
} from './alignment-needs/index.js';
import type {InvestmentContext} from './common/types.js';
import {createProject} from './project.js';

/** Run one simulation from its starting configuration or an observed snapshot. */
export function simulateProject(
  {
    configuration,
    seed,
    options = {},
  }: {
    configuration: ModelConfiguration;
    seed: number;
    options?: SimulationOptions;
  }
): SimulationResult {
  return new Simulation({configuration, seed, options}).run();
}

/** All mutable state belongs to this one simulation. The actions below use
 * the same state and economic equations; there is no second decision engine.
 */
class Simulation {
  private readonly releasePolicy: ReleasePolicy;
  private readonly releaseReport: ReleaseReport;
  private readonly fixedScope: boolean;
  private readonly project: Project;
  private readonly confidence: ProjectConfidence;
  private readonly reviewReport: ReviewReport;
  private readonly detectionReport: DetectionReport;
  private readonly expenditure: Expenditure;
  private readonly queue = new InvestmentQueue();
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
  private readonly configuration: ModelConfiguration;
  private readonly seed: number;
  private readonly options: SimulationOptions;

  constructor(
    {configuration, seed, options}: {configuration: ModelConfiguration; seed: number; options: SimulationOptions}
  ) {
    this.configuration = configuration;
    this.seed = seed;
    this.options = options;
    const snapshot = options.snapshot;
    check(Number.isSafeInteger(configuration.project.capacity) && configuration.project.capacity > 0, 'team size must be a positive integer');
    this.people = Array.from({length: configuration.project.capacity}, (_, id) =>
      new Person({id, trace: !!options.trace, snapshot: snapshot?.people?.find(({id: personId}) => personId === id)}));
    this.initialParticipantEffort = sum(this.people.map(({totalEffort}) => totalEffort));
    this.fixedScope = configuration.project.fixedScope;
    this.releasePolicy = new ReleasePolicy(configuration.release);
    this.releaseReport = new ReleaseReport({
      actualScope: configuration.project.actualScope,
      buildingRate: configuration.implementation.buildingRate,
    });
    // Hidden needs are a Poisson mean. Confidence is the probability of zero
    // hidden needs: exp(-hiddenNeeds). Consequence severity is independent.
    const initialAccepted = snapshot?.acceptedWork ?? configuration.project.initialAcceptedWork;
    const initialScope = snapshot?.understoodScope ?? configuration.project.actualScope;
    const initialPending = (snapshot?.unsubmittedWork ?? 0) +
        sum((snapshot?.pendingReviews ?? []).map(({workUnits}) => workUnits));
    this.project = createProject({
      actualScope: configuration.project.actualScope,
      understoodScope: initialScope,
      completedWork: initialAccepted + initialPending,
      fixedScope: this.fixedScope,
      implementationIdentified: snapshot?.implementation?.added ?? 0,
      reviewsRequired: configuration.codeReview.required,
      unsubmittedWork: snapshot?.unsubmittedWork ?? 0,
      totalBuiltUnits: snapshot?.totalBuiltUnits,
      nextBuildUnit: snapshot?.nextBuildUnit,
      carriedBuildRate: snapshot?.carriedBuildRate,
      buildingMultiplier: index => buildMultiplier({seed, index, variability: configuration.implementation.buildVariability}),
    });
    this.confidence = new ProjectConfidence({
      configuration: {
        project: configuration.project,
        confidence: configuration.confidence,
        detection: configuration.detection,
      },
      project: {
        initialScope,
        initialAccepted,
        snapshot,
        context: () => this.project.resolutionContext(),
        actualRemaining: () => this.project.actualRemaining,
      },
      seed,
    });
    this.expenditure = new Expenditure({
      configuration: {
        project: configuration.project,
        implementation: configuration.implementation,
      },
      options,
    });
    this.detectionReport = new DetectionReport({confidence: this.confidence, project: this.project});
    this.reviewReport = new ReviewReport({project: this.project, initialPending});
    this.alignmentReport = new AlignmentReport({project: this.project, snapshot: snapshot?.implementation});
    const implementationFactory: ReturnType<typeof createImplementationFactory> =
        createImplementationFactory({
          configuration: configuration.implementation,
          seed,
          context: {
            nextImplementationIndex: () => this.project.implementationIdentified,
            readContext: () => this.project.resolutionContext(),
            execution: {
              state: this.project,
              review: {
                required: configuration.codeReview.required,
                feedbackProbability: configuration.codeReview.feedbackProbability,
                create: batch => new CodeReview({configuration: configuration.codeReview, batch, execution: reviewExecution}),
                incidentalFeedback: ({context, opportunities}) =>
                    this.confidence.channel(Channel.ExistingHow).incidentalFeedback({context, opportunities}),
              },
              listeners: [this.expenditure, this.detectionReport, this.confidence,
              this.project, this.alignmentReport],
            },
          },
        });
    this.questionFactory = createQuestionFactory({
      configuration: configuration.resolution,
      planImplementation: implementationFactory.planImplementation,
      context: {
        fixedScope: this.fixedScope,
        releasePolicy: this.releasePolicy,
        channels: this.confidence.questionChannels,
        readContext: () => this.project.resolutionContext(),
        execution: {
          tracksActualScope: this.fixedScope,
          state: this.project,
          listeners: [this.expenditure, this.confidence, this.project],
        },
      },
    });
    const reviewExecution: ReviewExecution = {
      confidence: this.confidence,
      state: this.project,
      restoreComplexity: amount => implementationFactory.restoreImplementation(amount).complexity,
      elapsed: () => this.expenditure.elapsedDays,
      questionFactory: this.questionFactory,
      listeners: [this.expenditure, this.project, this.reviewReport],
    };
    const detectionExecution: DetectionExecution = {
      confidence: this.confidence,
      questionFactory: this.questionFactory,
      state: this.project,
      implementationFactory,
      listeners: [this.expenditure],
      codeReview: configuration.codeReview,
      confidenceTarget: configuration.release.confidenceTarget,
      readyForRelease: () => this.releasePolicy.readyForRelease(
          {remainingWork: this.project.remainingWork, pendingWork: this.project.pendingWork}),
    };
    for (const id of detectionChannels) {
      const channel = this.confidence.channel(id);
      channel.attachExecution(detectionExecution);
      this.queue.add(channel);
    }
    if (snapshot) {
      for (const batch of snapshot.pendingReviews ?? []) {
        const review = new CodeReview({configuration: configuration.codeReview, batch, execution: reviewExecution});
        this.queue.add(review);
        review.identified();
      }
      const scopeGap = this.fixedScope
          ? this.project.actualScope - snapshot.understoodScope : undefined;
      for (const question of this.questionFactory.restoreQuestions({snapshots: snapshot.knownNeeds ?? [], scopeGap})) {
        this.addInvestment(question);
      }
      for (const need of implementationFactory.restoreNeeds(snapshot)) {
        this.queue.add(need);
        need.identified?.(true);
      }
    }
    if (this.fixedScope && !snapshot) {
      this.project.initializeUnderstoodScope({
        explicitScope: configuration.project.initialUnderstoodScope,
        estimate: this.confidence.initialScopeEstimate(this.questionFactory),
      });
    }
    this.queue.restoreAssignments({people: this.people, day: this.expenditure.elapsedDays});
    for (const person of this.people) person.update(this.expenditure.elapsedDays);
    validateReviewConfiguration(configuration.codeReview);
    if (snapshot && !snapshot.implementation && this.project.unsubmittedWork > 1e-9) {
      throw Error('Snapshot must include active implementation need');
    }
    this.investmentContext = this.createInvestmentContext();
    this.alignmentReport.initialize({fixedScope: this.fixedScope, restoredImplementation: !!snapshot?.implementation});
    this.checkpoints = new CheckpointRecorder(
        {options, capture: () => this.checkpointState(), snapshot: () => this.snapshot()});
  }

  private log({action, details = {}}: LogEntry) {
    if (this.options.trace || this.options.onEvent) {
      const {pendingWork, ...progress} = this.project.progress();
      const event = {
        action,
        expenditure: this.expenditure.effort,
        ...progress,
        day: this.expenditure.elapsedDays,
        ...(this.configuration.codeReview.required ? {pendingWork} : {}),
        ...this.confidence.confidenceState,
        ...this.alignmentReport.eventState(this.detectionReport.discoverySummary.discovered),
        ...details
      };
      if (this.options.trace) {
        this.events.push(event);
      }
      this.options.onEvent?.(event);
    }
  }

  private addInvestment(investment: Investment): void {
    this.queue.add(investment);
    investment.identified?.();
  }

  private createInvestmentContext(): InvestmentContext {
    return {
      spend: request => this.expenditure.spend(request),
      complete: action => this.completedThisInterval.push(action),
      add: investment => this.addInvestment(investment),
      remove: investment => this.queue.remove(investment),
      log: entry => this.log(entry),
    };
  }

  private snapshot(): Snapshot {
    const {implementations, ...project} = this.project.snapshot();
    return {
      ...project,
      ...this.confidence.snapshot(),
      ...this.expenditure.snapshot(),
      implementation: {implementations, ...this.alignmentReport.snapshot()},
      people: this.people.map(person => person.snapshot()),
    };
  }

  private result(complete: boolean): SimulationResult {
    const audit = complete
        ? auditDelivery({
          configuration: {
            actualScope: this.configuration.project.actualScope,
            fixedScope: this.configuration.project.fixedScope,
            buildingRate: this.configuration.resolution.buildingRate,
          },
          state: {
            acceptedWork: this.project.acceptedWork,
            understoodScope: this.project.understoodScope,
            knownNeeds: this.questionFactory.restoreQuestions({snapshots: this.project.questionSnapshots()}),
            hiddenNeeds: this.confidence.hiddenNeeds,
          },
          factory: this.questionFactory,
          seed: this.seed,
        })
        : undefined;
    const release = this.releaseReport.summarize(this.expenditure);
    const timing = this.detectionReport.summarizeTiming();
    const elapsed = this.expenditure.elapsedSinceStart;
    const reviews = this.configuration.codeReview.required
        ? this.reviewReport.summarize({elapsedDays: elapsed, effort: this.expenditure.reviewEffort}) : undefined;
    const checkpoints = this.checkpoints.results;
    const confidenceDays = elapsed;
    const {discovered, ...discoverySummary} = this.detectionReport.discoverySummary;
    return {
      days: this.expenditure.elapsedDays,
      people: this.people.map(person => person.snapshot()),
      expenditure: this.expenditure.summarize(this.fixedScope ? audit?.repairEffort : undefined),
      implementation: this.alignmentReport.summarizeImplementation(
          {audit, trace: this.options.trace ?? false}),
      confidence: this.detectionReport.summarizeConfidence({elapsedDays: confidenceDays, hasElapsed: elapsed > 0}),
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
    this.log({action: 'initial', details: {daily: 1}});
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
    const atRelease = this.releasePolicy.readyForRelease({remainingWork: this.project.remainingWork, pendingWork: this.project.pendingWork});
    const needsDetection = !this.confidence.meetsConfidence(this.configuration.release.confidenceTarget);
    const day = this.expenditure.elapsedDays;
    if (this.people.some(({investment}) => !investment)) {
      this.queue.assignAvailable({people: this.people, day, release: atRelease, allowOrdinary: needsDetection});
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
      check(Math.abs(sum(this.people.map(({totalEffort}) => totalEffort)) -
        this.initialParticipantEffort - this.expenditure.effortSinceStart) < 1e-6, 'participant effort accounting');
      this.finishReport();
      return this.result(true);
    }
    const intervalCost = this.people.length * WORK_INTERVAL;
    if (this.expenditure.effort + intervalCost > this.expenditure.limit + 1e-8) {
      throw Error('resource limit');
    }
    if (!groups.size && !this.queue.nextAvailability()) {
      throw Error(atRelease ? 'resource limit' : 'building requires detected implementation work');
    }
    const allocations = Array.from(groups, ([investment, people]) => {
      const effort = Math.min(people.length * WORK_INTERVAL, investment.intervalCapacity());
      return {investment, people, effort};
    });
    this.detectionReport.observe({
      days: WORK_INTERVAL,
      action: () => {
        this.expenditure.advanceInterval();
        this.reviewReport.observeInterval({days: WORK_INTERVAL, idle: !allocations.length, action: () => {
          const beforeInterval = this.expenditure.effort;
          for (const {investment, effort, people} of allocations) {
            const before = this.expenditure.effort;
            investment.execute({project: this.investmentContext, effort});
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
        }});
      },
    });
    this.reportDuration += WORK_INTERVAL;
    this.reportAllocated += sum(allocations.map(({effort}) => effort));
    if (this.reportDuration >= 1 - 1e-9) this.finishReport();
    return undefined;
  }

  private finishReport(): void {
    if (this.reportDuration <= 0) return;
    this.log({action: 'day_end', details: {allocated: this.reportAllocated, duration: this.reportDuration,
      ...this.expenditure.finishDay()}});
    this.reportDuration = 0;
    this.reportAllocated = 0;
  }

  private recordProgress(remainingWork: number): void {
    this.releaseReport.observe({remainingWork, progress: this.expenditure, confidence: this.confidence});
    this.project.checkImplementationBalance();

  }
  private checkpointState() {
    return {...this.expenditure.checkpointState(), ...this.project.progress()};
  }

  private checkAccounting(): void {
    this.expenditure.checkAccounting();
    this.project.checkAccounting();

  }
}
