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
  createDetectionChannels,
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
  private readonly project: Project;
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
  private readonly deferredThisInterval: (() => void)[] = [];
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
    const {fixedScope} = configuration.project;
    this.releaseReport = new ReleaseReport({
      actualScope: configuration.project.actualScope,
      buildingRate: configuration.implementation.buildingRate,
    });
    // The confidence deficit (-log(confidence)) also serves as the Poisson
    // expectation for discoveries. It is not a count of actual needs.
    const initialAccepted = snapshot?.acceptedWork ?? configuration.project.initialAcceptedWork;
    const initialScope = snapshot?.understoodScope ?? configuration.project.actualScope;
    const initialPending = (snapshot?.unsubmittedWork ?? 0) +
        sum((snapshot?.pendingReviews ?? []).map(({workUnits}) => workUnits));
    const channels = createDetectionChannels({
      configuration: configuration.detection,
      initial: {
        scope: initialScope,
        acceptedWork: initialAccepted,
        actualScope: configuration.project.actualScope,
        fixedScope,
        snapshot,
      },
      seed,
    });
    // Existing channels observe pre-transfer confidence deficit before their future counterparts.
    const channelInvestments = detectionChannels.map(id => channels[id]);
    this.project = createProject({
      channels,
      actualScope: configuration.project.actualScope,
      understoodScope: initialScope,
      completedWork: initialAccepted + initialPending,
      // Older snapshots recorded expenditure but not elapsed time.
      elapsedDays: snapshot?.elapsedDays ?? (snapshot?.expenditure ?? 0) / configuration.project.capacity,
      fixedScope,
      implementationIdentified: snapshot?.implementation?.added ?? 0,
      reviewsRequired: configuration.codeReview.required,
      unsubmittedWork: snapshot?.unsubmittedWork ?? 0,
      totalBuiltUnits: snapshot?.totalBuiltUnits,
      nextBuildUnit: snapshot?.nextBuildUnit,
      carriedBuildRate: snapshot?.carriedBuildRate,
      buildingMultiplier: index => buildMultiplier({seed, index, variability: configuration.implementation.buildVariability}),
    });
    this.releasePolicy = new ReleasePolicy({
      configuration: configuration.release,
      detection: {project: this.project, channels},
    });
    this.expenditure = new Expenditure({
      configuration: {
        project: configuration.project,
        implementation: configuration.implementation,
      },
      options,
    });
    this.detectionReport = new DetectionReport({channels, project: this.project});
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
                    channels[Channel.ExistingHow].incidentalFeedback({context, opportunities}),
              },
              listeners: [this.expenditure, this.detectionReport, ...channelInvestments,
              this.project, this.alignmentReport],
            },
          },
        });
    this.questionFactory = createQuestionFactory({
      configuration: configuration.resolution,
      planImplementation: implementationFactory.planImplementation,
      context: {
        fixedScope,
        releasePolicy: this.releasePolicy,
        channels,
        readContext: () => this.project.resolutionContext(),
        execution: {
          tracksActualScope: fixedScope,
          state: this.project,
          listeners: [this.expenditure, ...channelInvestments, this.project],
        },
      },
    });
    const reviewExecution: ReviewExecution = {
      channel: channels[Channel.ExistingHow],
      state: this.project,
      restoreComplexity: amount => implementationFactory.restoreImplementation(amount).complexity,
      listeners: [this.expenditure, this.project, this.reviewReport],
    };
    const detectionExecution: DetectionExecution = {
      releasePolicy: this.releasePolicy,
      questionFactory: this.questionFactory,
      state: this.project,
      implementationFactory,
      listeners: [this.expenditure],
      codeReview: configuration.codeReview,
      readyForRelease: () => this.releasePolicy.readyForRelease(
          {remainingWork: this.project.remainingWork, pendingWork: this.project.pendingWork}),
    };
    for (const channel of channelInvestments) {
      channel.attachExecution(detectionExecution);
      this.queue.add(channel);
    }
    if (snapshot) {
      for (const batch of snapshot.pendingReviews ?? []) {
        const review = new CodeReview({configuration: configuration.codeReview, batch, execution: reviewExecution});
        this.queue.add(review);
        review.identified();
      }
      const scopeGap = fixedScope
          ? this.project.actualScope - snapshot.understoodScope : undefined;
      for (const question of this.questionFactory.restoreQuestions({snapshots: snapshot.knownNeeds ?? [], scopeGap})) {
        this.addInvestment(question);
      }
      for (const need of implementationFactory.restoreNeeds(snapshot)) {
        this.queue.add(need);
        need.identified?.(true);
      }
    }
    if (fixedScope && !snapshot) {
      this.project.initializeUnderstoodScope({
        explicitScope: configuration.project.initialUnderstoodScope,
        questions: this.questionFactory,
      });
    }
    this.queue.restoreAssignments({people: this.people, day: this.project.elapsedDays});
    for (const person of this.people) person.update(this.project.elapsedDays);
    validateReviewConfiguration(configuration.codeReview);
    if (snapshot && !snapshot.implementation && this.project.unsubmittedWork > 1e-9) {
      throw Error('Snapshot must include active implementation need');
    }
    this.investmentContext = this.createInvestmentContext();
    this.alignmentReport.initialize({fixedScope, restoredImplementation: !!snapshot?.implementation});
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
        day: this.project.elapsedDays,
        ...(this.configuration.codeReview.required ? {pendingWork} : {}),
        ...this.project.confidenceState,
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
      spend: effort => this.expenditure.spend(effort),
      defer: action => this.deferredThisInterval.push(action),
      add: investment => this.addInvestment(investment),
      remove: investment => this.queue.remove(investment),
      log: entry => this.log(entry),
    };
  }

  private snapshot(): Snapshot {
    const {implementations, ...project} = this.project.snapshot();
    return {
      ...project,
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
            confidenceDeficits: this.project.confidenceDeficits,
          },
          factory: this.questionFactory,
          seed: this.seed,
        })
        : undefined;
    const release = this.releaseReport.summarize({effort: this.expenditure.effort, elapsedDays: this.project.elapsedDays});
    const timing = this.detectionReport.summarizeTiming();
    const elapsed = this.project.elapsedSinceStart;
    const reviews = this.configuration.codeReview.required
        ? this.reviewReport.summarize({elapsedDays: elapsed, effort: this.expenditure.reviewEffort}) : undefined;
    const checkpoints = this.checkpoints.results;
    const confidenceDays = elapsed;
    const {discovered, ...discoverySummary} = this.detectionReport.discoverySummary;
    return {
      days: this.project.elapsedDays,
      people: this.people.map(person => person.snapshot()),
      expenditure: this.expenditure.summarize(this.configuration.project.fixedScope ? audit?.repairEffort : undefined),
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
    this.queue.updateEconomicValue(this.project.elapsedDays);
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
    const needsDetection = !this.releasePolicy.meetsConfidence();
    const day = this.project.elapsedDays;
    if (atRelease && !needsDetection && !this.releasePolicy.hasOutstandingWork()) {
      this.checkAccounting();
      check(Math.abs(sum(this.people.map(({totalEffort}) => totalEffort)) -
        this.initialParticipantEffort - this.expenditure.effortSinceStart) < 1e-6, 'participant effort accounting');
      for (const person of this.people) person.finish(day);
      this.finishReport();
      return this.result(true);
    }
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
        this.project.advanceInterval();
        this.reviewReport.observeInterval({days: WORK_INTERVAL, idle: !allocations.length, action: () => {
          const beforeInterval = this.expenditure.effort;
          for (const {investment, effort, people} of allocations) {
            const before = this.expenditure.effort;
            investment.execute({context: this.investmentContext, effort});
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
          for (const action of this.deferredThisInterval) action();
          this.deferredThisInterval.length = 0;
          const end = this.project.elapsedDays;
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
    this.releaseReport.observe({
      remainingWork,
      progress: {effort: this.expenditure.effort, elapsedDays: this.project.elapsedDays},
      confidence: this.project,
    });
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
