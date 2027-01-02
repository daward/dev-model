import type {Random} from './random.js';

/** Stable channel indices used by saved configurations, snapshots and results. */
export const Channel = {
  ExistingWhat: 0,
  FutureWhat: 1,
  ExistingHow: 3,
  FutureHow: 4,
} as const;
export type Channel = typeof Channel[keyof typeof Channel];

/** Discovery provenance uses the historical serialized indices. Feedback
 * (review or incidental) discovers ExistingHow needs, not a fifth confidence channel.
 */
export const DiscoverySource = {...Channel, Feedback: 2} as const;
export type DiscoverySource = typeof DiscoverySource[keyof typeof DiscoverySource];

/** Channel-indexed state is a record, not a positional array. */
export type ChannelValues<T> = Record<Channel, T>;

/** Channels that can offer a detection investment; code review is triggered by building. */
export const detectionChannels = [
  Channel.ExistingWhat,
  Channel.FutureWhat,
  Channel.ExistingHow,
  Channel.FutureHow,
] as const;

/** The time, scope and completed implementation of a single project. */
export interface Project extends InvestmentListener<QuestionResolvedEvent | ImplementationExecutedEvent | CodeReviewExecutedEvent, QuestionIdentifiedEvent | ImplementationIdentifiedEvent | CodeReviewIdentifiedEvent> {
  readonly fixedScope: boolean;
  readonly elapsedDays: number;
  readonly elapsedSinceStart: number;
  advanceInterval(): void;
  readonly existingConfidence: number;
  readonly futureConfidence: number;
  readonly confidenceState: {
    existingConfidence: number;
    futureConfidence: number;
    existingWhatConfidence: number;
    existingHowConfidence: number;
    futureWhatConfidence: number;
    futureHowConfidence: number;
  };
  /** Negative log confidence by detection channel. */
  readonly confidenceDeficits: ChannelValues<number>;
  readonly expectedUndiscoveredQuestions: ChannelValues<number>;
  readonly actualScope: number;
  readonly understoodScope: number;
  readonly completedWork: number;
  readonly acceptedWork: number;
  readonly pendingWork: number;
  readonly pendingReviewCount: number;
  readonly unsubmittedWork: number;
  readonly remainingWork: number;
  readonly identifiedWork: number;
  readonly unidentifiedWork: number;
  readonly openImplementationCount: number;
  readonly implementationIdentified: number;
  readonly invalidatedWork: number;
  readonly correctedScope: number;
  readonly builtUnits: number;
  readonly totalBuiltUnits: number;
  readonly nextBuildUnit: number;
  readonly buildingMultiplier: number;
  readonly initialUnderstoodScope: number;
  readonly openQuestionCount: number;
  readonly hasOutstandingResolution: boolean;
  readonly actualRemaining: number;
  readonly actualState: {
    actualScope: number;
    actualRemainingWork: number;
    actual_useful_work: number;
    actual_unnecessary_work: number;
  };

  initializeUnderstoodScope(
    {
      explicitScope,
      questions,
    }: {
      explicitScope: number | undefined;
      questions: Pick<NeedFactory, 'questionStatistics'>;
    },
  ): void;
  correctUnderstoodScope(amount: number): number;
  /** Record gross implementation and return whether a whole work unit was completed. */
  completeWork(amount: number): boolean;
  invalidateWork(amount: number): void;
  submitWork(amount?: number): number;
  reviewChanged({identity, review}: {identity: symbol; review: Readonly<PendingReview>}): void;
  onInvalidation(listener: (fraction: number) => void): () => void;
  checkAccounting(): void;
  checkImplementationBalance(): void;
  resolutionContext(): ResolutionContext;
  limitImplementation(need: ImplementationNeed): ImplementationNeed | undefined;
  excessImplementation(): {need: ImplementationNeed; amount: number} | undefined;
  progress(): Pick<ResearchCheckpoint, 'acceptedWork' | 'understoodScope' | 'pendingWork'> &
    Partial<Project['actualState']>;
  snapshot(): Pick<Snapshot, 'acceptedWork' | 'understoodScope' | 'knownNeeds' |
    'totalBuiltUnits' | 'nextBuildUnit' | 'unsubmittedReviewOpportunities' |
    'carriedBuildRate' | 'remainingImplementation' | 'pendingReviews' | 'unsubmittedWork' |
    'hiddenNeeds' | 'detectionProgress' | 'detectionSchedule' | 'elapsedDays'> & {
      implementations: ImplementationNeedSnapshot[];
    };
  discoveryContext(): DiscoveryContext;
  questionSnapshots(): QuestionSnapshot[];
}

/** Whether an investment can compete in the current decision. */
/** Fifteen working minutes, in the model's existing person-day units. */
export const WORK_INTERVAL = 1 / 32;

export type InvestmentAvailability = 'immediate' | 'scheduled' | 'optional' | 'required' | 'fallback' | 'unavailable';

/** An available use of effort, valued in expected person-days saved. */
export interface Investment {
  /** Time-dependent investments may update their readiness before selection. */
  updateEconomicValue(day: number): void;
  readonly assignedPeople: readonly number[];
  canAssign(person: number): boolean;
  /** Assign a person and report the activity for their participation history. */
  assign({person, restored}: {person: number; restored?: boolean}): AssignmentActivity;
  /** Maximum person-days its assigned people can use in this interval. */
  intervalCapacity(): number;
  /** Estimated effort of the proposed assignment (person-days). */
  assignmentEffort(): number;
  /** Incremental value of admitting another person to an already staffed investment. */
  marginalEconomicValue?(): number;
  identified?(restored?: boolean): void;
  releaseValue?(): number | undefined;
  nextAvailability?(): {day: number; waitEvent: string} | undefined;
  availability(): InvestmentAvailability;
  economicValue(): number;
  execute({context, effort}: {context: InvestmentContext; effort?: number}): void;
}

/** Paid effort, emitted immediately after a successful spend. */
export interface InvestmentSpendEvent {
  readonly investment: Investment;
  readonly kind: 'question' | 'implementation' | 'detection' | 'codeReview';
  readonly channel?: Channel;
  readonly effort: number;
}

/** Facts emitted after an investment executes, including partial progress. */
export interface InvestmentExecutionEvent extends InvestmentSpendEvent {
  readonly completed: boolean;
}

/** Identification makes an investment a live part of the simulation. */
export type InvestmentIdentifiedEvent = Pick<InvestmentSpendEvent, 'investment' | 'kind'>;

export interface QuestionIdentifiedEvent extends InvestmentIdentifiedEvent {
  readonly kind: 'question';
  readonly question: Readonly<QuestionSnapshot>;
  invalidationAt(exposedWork: number): number;
  requiredForRelease(): boolean;
}

export interface QuestionResolvedEvent extends InvestmentExecutionEvent {
  readonly kind: 'question';
  readonly completed: true;
  readonly channel: Channel;
  readonly question: Readonly<QuestionSnapshot>;
  /** Affected work left without the full research associated with resolution. */
  readonly unresearchedWork: Partial<ChannelValues<number>>;
  readonly invalidatedWork: number;
  readonly scopeCorrection: number;
}

/** Beginning an execution, before any effort or consequences. */
export type InvestmentStartedEvent = Pick<InvestmentSpendEvent, 'investment' | 'kind'>;

/** Work about to be applied, while the project still has its previous state. */
export type InvestmentWorkEvent =
  (InvestmentSpendEvent & {kind: 'implementation'; amount: number}) |
  (InvestmentSpendEvent & {kind: 'question'});

/** Observers attach directly to an investment and are notified synchronously. */
export interface InvestmentListener<
  E extends InvestmentExecutionEvent = InvestmentExecutionEvent,
  I extends InvestmentIdentifiedEvent = InvestmentIdentifiedEvent,
> {
  onIdentified?(event: I): void;
  onExecutionStarted?(event: InvestmentStartedEvent): void;
  onWorking?(event: InvestmentWorkEvent): void;
  onSpent?(event: InvestmentSpendEvent): void;
  onResized?(event: ImplementationResizedEvent): void;
  onExecuted?({event, context}: {event: E; context: InvestmentContext}): void;
}

/** An action and its numeric reporting details. */
export interface LogEntry {
  readonly action: string;
  readonly details?: Record<string, number>;
}

/** Project state changes available to investments during execution. */
export interface InvestmentContext {
  spend(effort: number): void;
  /** Publish consequences after all of the interval's allocations have been worked. */
  defer(action: () => void): void;
  add(investment: Investment): void;
  remove(investment: Investment): void;
  log(entry: LogEntry): void;
}

/** Channel information required by discovered questions. */
export interface DetectionChannel {
  readonly id: Channel;
  readonly questionComplexity: number;
}

/** A discovered piece of work, whether implementation or a question. */
export interface AlignmentNeed extends Investment {
  readonly channel: Channel;
  readonly source?: DiscoverySource;
  cost(): number;
  resolve(context: ResolutionContext): Resolution;
  expectedConsequences?(context: ResolutionContext): {
    implementationInvalidated: number;
    scopeCorrection: number;
    absoluteScopeCorrection: number;
  };
}

/** Identified implementation owns its extent and its complexity. */
export interface ImplementationNeed extends AlignmentNeed {
  readonly complexity: NeedComplexity;
  readonly remaining: number;
  readonly started: boolean;
  readonly author?: number;
  readonly unsubmittedReview: {workUnits: number; feedbackOpportunities: number};
  limitTo(amount: number): ImplementationNeed;
  reduceRemaining({amount, project}: {amount: number; project: InvestmentContext}): void;
  snapshot(): ImplementationNeedSnapshot;
}

/** Dependencies of identified implementation work. */
export interface ImplementationExecution {
  readonly state: Project;
  readonly review: {
    readonly required: boolean;
    readonly feedbackProbability: number;
    create(batch: ReviewSubmission): ReviewInvestment;
    incidentalFeedback({context, opportunities}: {context: InvestmentContext; opportunities: number}): void;
  };
  readonly listeners: readonly InvestmentListener<ImplementationExecutedEvent, ImplementationIdentifiedEvent>[];
}

/** A submitted review is a finite investment awaiting its ready time. */
export interface ReviewInvestment extends Investment {
  addFeedback(opportunities: number): void;
}

export interface CodeReviewIdentifiedEvent extends InvestmentIdentifiedEvent {
  readonly kind: 'codeReview';
  readonly identity: symbol;
  readonly review: Readonly<PendingReview>;
}

export interface CodeReviewExecutedEvent extends InvestmentExecutionEvent {
  readonly kind: 'codeReview';
  readonly completed: true;
  readonly identity: symbol;
  readonly accepted: number;
  readonly found: number;
}

/** Facts about identified and resized implementation, independent of the queue. */
export interface ImplementationIdentifiedEvent extends InvestmentIdentifiedEvent {
  readonly kind: 'implementation';
  readonly investment: ImplementationNeed;
  readonly identity: symbol;
  readonly remaining: number;
  readonly started: boolean;
  readonly restored: boolean;
}

export interface ImplementationResizedEvent {
  readonly identity: symbol;
  readonly remaining: number;
  readonly cancelled: boolean;
}

/** Progress made by one execution of an implementation need. */
export interface ImplementationExecutedEvent extends InvestmentExecutionEvent {
  readonly kind: 'implementation';
  readonly investment: ImplementationNeed;
  readonly identity: symbol;
  readonly remaining: number;
  readonly started: boolean;
  readonly amount: number;
  readonly resolution?: StoryResolution;
}

/** Data needed to reconstruct an identified implementation need. */
export interface ImplementationNeedSnapshot {
  readonly amount: number;
  readonly remainingAmount: number;
  readonly built: number;
  readonly effort: number;
  readonly assignee?: number;
  readonly authorId?: number;
  readonly unsubmittedReview: Readonly<{workUnits: number; feedbackOpportunities: number}>;
  readonly project: Readonly<{
    scope: number;
    buildingRate: number;
    requirementsComplexity: number;
    codeComplexity: number;
  }>;
}

/** Identified implementation and its accumulated accounting. */
export interface ImplementationSnapshot {
  readonly implementations: readonly ImplementationNeedSnapshot[];
  readonly completed: number;
  readonly cancelled: number;
  readonly added: number;
  readonly resolved: readonly StoryResolution[];
}

/** Work and scope changes produced by resolving a need. */
export interface Resolution {
  readonly implementationAdded: number;
  readonly implementationInvalidated: number;
  readonly scopeCorrection: number;
  /** Create implementation needs when applying this resolution. */
  createNeeds(): ImplementationNeed[];
}

/** Facts required to determine the new work identified by a resolution. */
export interface ResolutionContext {
  readonly exposedWork: number;
  readonly understoodScope: number;
  readonly remainingImplementation?: number;
}

/** Current facts at the moment a question is discovered. */
export interface DiscoveryContext {
  readonly exposedWork: number;
  readonly understoodScope: number;
  readonly actual?: {readonly scope: number; readonly validWork: number};
  readonly scopeGap?: number;
}

/** An estimated question used to compare the cost of discovering it at different times. */
export interface EstimatedQuestion extends AlignmentNeed {
  remainingExpenditure(context: ResolutionContext): {now: number; later: number};
}

/** Discover or reconstruct the alignment needs available to a project. */
export interface NeedFactory {
  discoverQuestion(
    {source, rng, context}: {source: DiscoverySource; rng: Random; context: DiscoveryContext},
  ): AlignmentNeed;
  estimateQuestion({source, size}: {source: DiscoverySource; size: number}): EstimatedQuestion;
  questionStatistics(source: DiscoverySource): QuestionStatistics;
  restoreQuestions(
    {snapshots, scopeGap}: {snapshots: readonly QuestionSnapshot[]; scopeGap?: number},
  ): AlignmentNeed[];
  discoverImplementation(
    {availableWork, probability, rng}: {availableWork: number; probability: number; rng: Random},
  ): ImplementationNeed[];
  implementationNeeds(work: number): ImplementationNeed[];
  restoreImplementation(work: number): ImplementationNeed;
}

/** Serialized question data. Only the snapshot boundary needs these fields. */
export interface QuestionSnapshot {
  /** Historical wire field: discovery source, not necessarily a channel. */
  channel: DiscoverySource;
  resolutionWork: number;
  scopeCorrection: number;
  severity: number;
  /** Most recent urgency during resolution; absent for unassigned or legacy questions. */
  urgency?: number;
  /** Observed boundary when a future-work question was discovered. */
  futureExposure?: {exposedWork: number; remainingWork: number};
  spent?: number;
  assignee?: number;
}

export interface DetectionReleaseRule {
  releaseSavings(options: {channel: Channel; duration: number; people: number; horizon?: number}): number;
}

/** Whether a discovered need must be resolved before release. */
export interface ReleaseRule {
  requiresResolution({need, context}: {need: AlignmentNeed; context: ResolutionContext}): boolean;
  releaseValue?({need, context}: {need: AlignmentNeed; context: ResolutionContext}): number | undefined;
}

/** Population statistics shared by forecasts and the simulation. */
export interface QuestionStatistics {
  readonly consequenceProbability: number;
  readonly expectedScopeCorrection: number;
  readonly expectedAbsoluteScopeCorrection: number;
}

/** Live context needed by a factory to value and size needs. */
export interface NeedFactoryContext {
  nextImplementationIndex?(): number;
  resolutionContext?(): ResolutionContext;
}

/** Complexity attributable to an individual implementation need. */
export interface NeedComplexity {
  readonly requirements_complexity: number;
  readonly code_complexity: number;
}

export interface StoryResolution extends NeedComplexity {
  initial: number;
  built: number;
  effort: number;
}

/** Implementation submitted for review, including restored review work. */
export interface ReviewSubmission {
  /** Implementation awaiting review, in work units. */
  workUnits: number;
  /** Earliest elapsed day on which the review can occur. */
  readyDay?: number;
  /** Feedback opportunities accumulated during implementation. */
  feedbackOpportunities: number;
  spent?: number;
  author?: number;
  assignee?: number;
  /** If omitted, complexity is estimated from the review's scope. */
  requirementsComplexity?: number;
  codeComplexity?: number;
}

/** Submitted work with its assigned review date. */
export interface PendingReview extends ReviewSubmission {
  readyDay: number;
}

/** Review state carried across simulation checkpoints. */
export interface ReviewSnapshot {
  pendingReviews?: PendingReview[];
  /** Implementation completed but not yet submitted for review. */
  unsubmittedWork?: number;
  /** Feedback opportunities not yet submitted for review. */
  unsubmittedReviewOpportunities?: number;
}

/** Elapsed time remaining in a detection session, regardless of staffing. */
export interface DetectionProgress {
  remainingDuration: number;
  assignees?: number[];
  spent?: number;
  found?: number;
}

/** Historical snapshots used separate setup and active effort. */
export type LegacyDetectionProgress = Omit<DetectionProgress, 'remainingDuration'> & {
  setupRemaining: number;
  effortRemaining: number;
};

export interface DetectionPolicyState {
  next: number;
  active: boolean;
  reviewed?: boolean;
}

/**
 * State from which a simulation can resume, independent of the format
 * used by external APIs or saved data.
 */
export interface Snapshot extends ReviewSnapshot {
  /** Elapsed calendar days, including time waiting for reviews. */
  elapsedDays?: number;
  /** Accepted implementation (work units). */
  acceptedWork: number;
  /** Understood scope (work units). */
  understoodScope: number;
  /** Negative log confidence by detection channel; legacy serialized field name. */
  hiddenNeeds: number[];
  /** Expenditure (person-days). */
  expenditure: number;
  /** Discovered alignment needs still awaiting resolution. */
  knownNeeds: QuestionSnapshot[];
  /** All implementation units built, including work later invalidated. */
  totalBuiltUnits: number;
  /** Next whole implementation unit at which to draw feedback. */
  nextBuildUnit: number;
  /** Remaining understood implementation, including unidentified work. */
  remainingImplementation?: number;
  implementation?: ImplementationSnapshot;
  /** Building-rate multiplier carried over from a partially built unit. */
  carriedBuildRate?: number | null;
  /** Next unserviced schedule milestone index, independently for each channel. */
  detectionSchedule?: Partial<ChannelValues<number>>;
  /** Legacy shared-period snapshots can still be restored. */
  examinationPolicyState?: DetectionPolicyState;
  detectionProgress?: Partial<ChannelValues<DetectionProgress | LegacyDetectionProgress>>;
  people?: PersonSnapshot[];
}

/** Observed state when expenditure first reaches a requested threshold. */
export interface ResearchCheckpoint {
  /** Requested expenditure threshold (person-days). */
  checkpoint: number;
  /** Actual expenditure when the checkpoint was reached (person-days). */
  expenditure: number;
  /** Building expenditure (person-days). */
  buildingEffort: number;
  /** Existing-work detection expenditure (person-days). */
  existingDetectionEffort: number;
  /** Future-work detection expenditure (person-days). */
  futureDetectionEffort: number;
  /** Resolution expenditure (person-days). */
  resolutionEffort: number;
  reviewEffort: number;
  /** Accepted implementation (work units). */
  acceptedWork: number;
  /** Understood scope (work units). */
  understoodScope: number;
  /** Implementation awaiting review (work units). */
  pendingWork: number;
  actualScope?: number;
  actualRemainingWork?: number;
}

/** State recorded after a simulation action, plus action-specific details. */
export interface Event {
  action: string;
  /** Cumulative expenditure (person-days). */
  expenditure: number;
  /** Accepted implementation (work units). */
  acceptedWork: number;
  /** Understood scope (work units). */
  understoodScope: number;
  /** Confidence in existing and future work, respectively. */
  existingConfidence: number;
  futureConfidence: number;
  [eventField: string]: number | string;
}

/** Cumulative expenditure by activity, in person-days. */
export interface ExpenditureSummary {
  total: number;
  limit: number;
  building: number;
  resolution: number;
  idle: number;
  existingDetection: number;
  futureDetection: number;
  existingWhatDetection: number;
  futureWhatDetection: number;
  existingHowDetection: number;
  futureHowDetection: number;
  /** Expenditure before the first build action. */
  beforeFirstBuild: number;
  /** Delivery expenditure plus the audited cost of remaining work. */
  includingRemainingBuild?: number;
}

/** True scope and useful implementation accounting, in work units. */
export interface ActualImplementation {
  scope: number;
  remainingWork: number;
  initialScope: number;
  initialRemainingWork: number;
  usefulWork?: number;
  unnecessaryWork?: number;
  wasteUnits?: number;
  completionFraction?: number;
}

/** Implementation as understood by the team, and actual work when tracked. */
export interface ImplementationSummary {
  acceptedWork: number;
  understoodScope: number;
  initialUnderstoodScope?: number;
  builtUnits: number;
  invalidatedWork: number;
  scopeCorrection: number;
  storiesCompleted: number;
  storiesCancelled: number;
  storiesAdded: number;
  resolvedStories?: StoryResolution[];
  actual?: ActualImplementation;
}

/** Final and time-averaged confidence in existing and future work. */
export interface ConfidenceSummary {
  existing: number;
  future: number;
  existingWhat: number;
  existingHow: number;
  futureWhat: number;
  futureHow: number;
  meanExisting: number;
  meanFuture: number;
  /** Time-integrated confidence shortfall weighted by understood scope. */
  existingGap: number;
  futureGap: number;
  futureBeforeFirstBuild: number;
}

/** Counts of alignment and implementation needs, including discoveries. */
export interface AlignmentNeedsSummary {
  identified: number;
  open: number;
  implementationIdentified: number;
  implementationOpen: number;
  openQuestions: number;
  existingQuestions: number;
  futureQuestions: number;
  codeReviewQuestions: number;
  existingWhat: number;
  futureWhat: number;
  existingHow: number;
  futureHow: number;
}

/** Consequences of a set of alignment needs at delivery. */
export interface ConsequenceSummary {
  bugs: number;
  changes: number;
  invalidatedWork: number;
  scopeAdded: number;
  scopeRemoved: number;
  /** Remaining implementation required to repair delivery (work units). */
  repair: number;
  /** Excess implementation (work units). */
  surplus: number;
}

/** Estimated consequences of known needs and a fresh sample of latent needs after delivery. */
export interface DeliveryAudit {
  known: ConsequenceSummary;
  latent: ConsequenceSummary;
  combined: ConsequenceSummary;
  /** Probability that at least one known need has a consequence. */
  knownConsequenceProbability: number;
  latentQuestions: number;
  /** Expenditure required to build the remaining audited work. */
  repairEffort: number;
}

/** Implementation completion and expenditure incurred after that point. */
export interface ReleaseSummary {
  implementationEffort: number;
  implementationDay: number;
  existingConfidenceAtImplementation: number;
  futureConfidenceAtImplementation: number;
  panicEffort: number;
  panicPercentage: number;
  panicDays: number;
}

/** Mandatory review activity, pending implementation and waiting time. */
export interface ReviewSummary {
  effort: number;
  idleDays: number;
  batches: number;
  peakPending: number;
  meanPending: number;
  pendingWork: number;
}

/** Completed detection sessions servicing a scheduled milestone. */
export interface TimingSummary {
  scheduledDetections: number;
}

/** Reporting information supplied when a person is assigned. */
export type AssignmentActivity = Pick<Participation, 'kind' | 'channel'>;

/** Individual participation, with timestamps in working days. */
export interface Participation {
  kind: InvestmentSpendEvent['kind'];
  channel?: Channel;
  start: number;
  end?: number;
  effort: number;
}

export interface PersonSnapshot {
  id: number;
  effort: Record<InvestmentSpendEvent['kind'] | 'idle', number>;
  assignments: number;
  /** Consecutive unassigned time in person-days, not extra expenditure. */
  waiting?: number;
  active?: Participation;
  history?: Participation[];
}

/** Simulation outcome, grouped by the model concepts it measures. */
export interface SimulationResult {
  /** Elapsed time in days, including waiting for mandatory reviews. */
  days: number;
  expenditure: ExpenditureSummary;
  people?: PersonSnapshot[];
  implementation: ImplementationSummary;
  confidence: ConfidenceSummary;
  alignmentNeeds: AlignmentNeedsSummary;
  audit?: DeliveryAudit;
  release?: ReleaseSummary;
  reviews?: ReviewSummary;
  timing?: TimingSummary;
  checkpoints?: ResearchCheckpoint[];
  events?: Event[];
}

/** Optional execution controls and observation callbacks for a simulation. */
export interface SimulationOptions {
  /** Include recorded events in the returned result. */
  trace?: boolean;
  onEvent?: (event: Event) => void;
  snapshot?: Snapshot;
  /** Maximum allowable expenditure (person-days). */
  budget?: number;
  /** Receives the incomplete result when the simulation hits a run limit. */
  onPartial?: (result: SimulationResult, reason: string) => void;
  /** Expenditure thresholds (person-days) for recording observations. */
  checkpoints?: number[];
  /** Observe the project state at a requested checkpoint. */
  onCheckpoint?: (checkpoint: ResearchCheckpoint, snapshot: Snapshot) => void;
}

/** Distribution of delivery outcomes projected from an observed checkpoint. */
export interface Forecast {
  /** Requested expenditure threshold (person-days). */
  checkpoint: number;
  /** Accepted implementation at the checkpoint (work units). */
  acceptedWork: number;
  /** Actual expenditure at the checkpoint (person-days). */
  expenditure: number;
  /** Confidence in existing and future work, respectively. */
  existingConfidence: number;
  futureConfidence: number;
  /** Mean projected delivery expenditure, capped at the simulation budget. */
  meanEffort: number;
  /** Tenth and ninetieth percentiles of projected delivery expenditure. */
  lowerEffort: number;
  upperEffort: number;
  /** Fraction of forecast branches that complete within the budget. */
  completionFraction: number;
  /** Projected delivery duration in elapsed days. */
  meanDays?: number;
  lowerDays?: number;
  upperDays?: number;
  /** Implementation awaiting review (work units). */
  pendingWork?: number;
  /** Channel-specific confidence: existing/future what and how. */
  existingWhatConfidence?: number;
  existingHowConfidence?: number;
  futureWhatConfidence?: number;
  futureHowConfidence?: number;
}

/** The public result also includes any requested forecasts. */
export interface Result extends SimulationResult {
  forecasts: Forecast[];
}

/** Options for a forecast from an observed project state. */
export interface ForecastOptions {
  seed: number;
  branches: number;
  checkpoint?: number;
  budget?: number;
  onForecastSamples?: (
    checkpoint: number,
    expenditure: number,
    effortSamples: number[],
    elapsedDays?: number,
    daySamples?: number[],
  ) => void;
}

/** Public execution options, including optional checkpoint forecasts. */
export interface Options extends Omit<SimulationOptions, 'onPartial'> {
  branches?: number;
  onForecastSamples?: ForecastOptions['onForecastSamples'];
  onPartial?: (result: Result, reason: string) => void;
}
