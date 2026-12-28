import type {Config} from './config.js';
import {Channel} from './channels.js';
import {check, sum} from './common.js';
import {Random, seedOf} from './random.js';

/** A discovered piece of work, whether implementation or a question. */
export interface AlignmentNeed {
  readonly kind: 'implementation' | 'question';
  cost(): number;
  resolve(context: ResolutionContext): Resolution;
}

export interface Resolution {
  readonly implementationAdded: number;
  readonly implementationInvalidated: number;
  readonly scopeCorrection: number;
  readonly newNeeds: AlignmentNeed[];
}

/** Facts required to determine the new work identified by a resolution. */
export interface ResolutionContext {
  exposedWork: number;
  understoodScope: number;
  remainingImplementation: number;
  seed: number;
  nextImplementationIndex: number;
}

/** Serialized question data. Only the snapshot boundary needs these fields. */
export interface QuestionSnapshot {
  channel: number;
  resolutionWork: number;
  scopeCorrection: number;
  severity: number;
}

/** A revelation can correct an estimate, never create or destroy true scope. */
function boundedScopeCorrection(
  channel: number,
  magnitude: number,
  gap: number
): number {
  return (channel === Channel.ExistingWhat
    || channel === Channel.FutureWhat)
    ? Math.sign(gap) * Math.min(Math.abs(gap), Math.abs(magnitude))
    : 0;
}
/** Sublinear examination scaling, without an arbitrary reference project size. */
export function examinationSize(size: number, complexity = 1): number {
  check(
    Number.isFinite(complexity) && complexity >= 0 && complexity <= 1,
    'invalid complexity'
  );
  return Math.pow(Math.max(1e-8, size), complexity);
}
/** Code-review and incidental questions are how questions. */
export function questionComplexity(
  configuration: Config,
  channel: number
): number {
  return channel === Channel.ExistingWhat || channel === Channel.FutureWhat
    ? configuration.requirements_complexity
    : configuration.code_complexity;
}
/** A wrong decision can affect at most one unit locally or all available work globally. */
export function affectedWork(size: number, complexity: number): number {
  return Math.min(Math.max(0, size), examinationSize(size, complexity));
}
/** Preserve the old existing/future average (45%) without changing a
 * problem's severity when implementation transfers its risk. The v0.13
 * probabilities were illustrative, not calibrated. Incidental code review
 * (channel 2) is a separate discovery mechanism and retains its own prior. */
function consequenceProbability(channel: number): number {
  return channel === Channel.CodeReview ? .25 : .45;
}
export function invalidatedWork(
  configuration: Config,
  channel: number,
  size: number,
  severity: number
): number {
  return Math.min(
    Math.max(0, size),
    affectedWork(size, questionComplexity(configuration, channel)) * severity
  );
}
/** Resolution work is determined at discovery, before team effectiveness and fixed overhead. */
export function resolutionWork(
  configuration: Config,
  channel: number,
  size: number
): number {
  return affectedWork(
    Math.max(0, size),
    questionComplexity(configuration, channel)
  );
}
export interface NeedComplexity {
  requirements_complexity: number;
  code_complexity: number;
}
export function implementationComplexity(
  configuration: Config,
  amount: number,
  scope: number
): NeedComplexity {
  const share = scope > 0 ? Math.min(1, Math.max(0, amount / scope)) : 0;
  return {
    requirements_complexity: configuration.requirements_complexity * share,
    code_complexity: configuration.code_complexity * share
  };
}
export interface StoryResolution extends NeedComplexity {
  initial: number;
  built: number;
  effort: number;
}
/** Fixed modeling convention, not a tunable process or capability parameter. */
export const IMPLEMENTATION_NEED_MEAN = 3;
/** Uniform +/-50%; independent of examination and building random streams. */
export function implementationExtent(
  seed: number,
  index: number,
  remaining: number
): number {
  const fraction = new Random(seedOf(seed, 1000033, index + 311)).random();
  return Math.min(
    Math.max(0, remaining),
    IMPLEMENTATION_NEED_MEAN * (.5 + fraction)
  );
}

/** A question's work and severity are established at discovery. */
export class QuestionNeed implements AlignmentNeed {
  readonly kind = 'question';

  constructor(
    private readonly configuration: Config,
    private readonly data: QuestionSnapshot,
  ) {}

  get channel(): number {
    return this.data.channel;
  }

  get scopeCorrection(): number {
    return this.data.scopeCorrection;
  }

  cost(): number {
    return this.configuration.fR +
        this.data.resolutionWork / this.configuration.kR;
  }

  invalidatedWork(exposedWork: number): number {
    return invalidatedWork(
      this.configuration, this.channel, exposedWork, this.data.severity);
  }

  fitsScopeGap(gap: number): boolean {
    return Math.abs(this.scopeCorrection -
        boundedScopeCorrection(this.channel, this.scopeCorrection, gap)) < 1e-8;
  }

  /** Size the resolution once the discovered consequences are known. */
  withDiscoverySize(size: number): QuestionNeed {
    return new QuestionNeed(this.configuration, {
      ...this.data,
      resolutionWork: resolutionWork(this.configuration, this.channel, size),
    });
  }

  resolve(context: ResolutionContext) {
    const invalidated = this.invalidatedWork(context.exposedWork);
    const scopeCorrection =
        Math.max(-context.understoodScope, this.scopeCorrection);
    const scope = context.understoodScope + scopeCorrection;
    const remaining = Math.max(0, scope - (context.exposedWork - invalidated));
    const additional = Math.max(0, remaining - context.remainingImplementation);

    return {
      implementationAdded: 0,
      implementationInvalidated: invalidated,
      scopeCorrection,
      newNeeds: implementationNeeds(
        this.configuration, scope, additional,
        context.seed, context.nextImplementationIndex),
    };
  }

  snapshot(): QuestionSnapshot {
    return {...this.data};
  }
}

/** Implementation can be completed incrementally before review. */
export class ImplementationNeed implements AlignmentNeed {
  readonly kind = 'implementation';
  private workRemaining: number;
  private built = 0;
  private spent = 0;
  private readonly needComplexity: NeedComplexity;

  constructor(
    private readonly configuration: Config,
    readonly initial: number,
    private readonly scope: number,
  ) {
    this.workRemaining = initial;
    this.needComplexity = implementationComplexity(configuration, initial, scope);
  }

  static discover(
    configuration: Config,
    scope: number,
    availableWork: number,
    seed: number,
    index: number,
  ): ImplementationNeed {
    const extent = implementationExtent(seed, index, availableWork);
    return new ImplementationNeed(configuration, extent, scope);
  }

  get complexity(): NeedComplexity {
    return {...this.needComplexity};
  }

  get remaining(): number {
    return this.workRemaining;
  }

  /** Nominal cost of remaining implementation, or the next partial build. */
  cost(workUnits = this.remaining): number {
    return workUnits / this.configuration.kB;
  }

  resolve(): Resolution {
    return {
      implementationAdded: this.remaining,
      implementationInvalidated: 0,
      scopeCorrection: 0,
      newNeeds: [],
    };
  }

  consume(amount: number, effort: number): void {
    this.workRemaining -= amount;
    this.built += amount;
    this.spent += effort;
  }

  cancel(amount: number): void {
    this.workRemaining -= amount;
  }

  storyResolution(): StoryResolution {
    return {
      initial: this.initial,
      built: this.built,
      effort: this.spent,
      ...this.complexity,
    };
  }

  copy(): ImplementationNeed {
    const copy = new ImplementationNeed(
      this.configuration, this.initial, this.scope);
    copy.workRemaining = this.remaining;
    copy.built = this.built;
    copy.spent = this.spent;
    return copy;
  }
}

/** Divide newly identified work using the existing seeded size distribution. */
export function implementationNeeds(
  configuration: Config,
  scope: number,
  work: number,
  seed: number,
  nextIndex: number,
): ImplementationNeed[] {
  const needs: ImplementationNeed[] = [];
  let remaining = work;
  while (remaining > 1e-9) {
    const need = ImplementationNeed.discover(
      configuration, scope, remaining, seed, nextIndex + needs.length);
    needs.push(need);
    remaining -= need.remaining;
  }
  return needs;
}

export function estimatedQuestion(
  configuration: Config,
  channel: number,
  size: number,
): QuestionNeed {
  return new QuestionNeed(configuration, {
    channel,
    severity: consequenceProbability(channel) / 2,
    scopeCorrection: 0,
    resolutionWork: resolutionWork(configuration, channel, size),
  });
}

export function expectedScopeCorrection(
  configuration: Config,
  channel: number,
): number {
  return sum(scopeDistribution(configuration, channel).map(change =>
    change.probability * change.scopeCorrection));
}

// Fixed stochastic shape; a single environmental multiplier scales the size of scope changes.
// Use the equal-weight mean of the old existing/future distributions: building
// transfers the same hidden problem, not a different distribution of scope changes.
// Code-review discoveries remain distinct.
interface ScopeChange {
  probability: number;
  scopeCorrection: number;
}

function scopeDistribution(
  configuration: Config,
  channel: number,
): ScopeChange[] {
  const baseline = channel === Channel.CodeReview
    ? [
      {probability: .98, scopeCorrection: 0},
      {probability: .02, scopeCorrection: 1},
    ]
    : [
      {probability: .55, scopeCorrection: 0},
      {probability: .075, scopeCorrection: -2},
      {probability: .275, scopeCorrection: 2},
      {probability: .08, scopeCorrection: 10},
      {probability: .02, scopeCorrection: 40},
    ];
  return baseline.map(({probability, scopeCorrection}) => ({
    probability,
    scopeCorrection: scopeCorrection * configuration.scope_change_magnitude,
  }));
}
// Consequence probability describes marks, not the frequency of discovery.
export function prior(
  configuration: Config,
  channel: number,
): [consequenceProbability: number, meanAbsoluteScopeChange: number, meanSeverity: number] {
  const scopeChanges = scopeDistribution(configuration, channel);
  const invalidationProbability = consequenceProbability(channel);
  const scopeChangeProbability = sum(scopeChanges.filter(change => change.scopeCorrection !== 0)
    .map(change => change.probability));
  return [
    1 - (1 - scopeChangeProbability) * (1 - invalidationProbability),
    sum(scopeChanges.map(change => change.probability * Math.abs(change.scopeCorrection))),
    invalidationProbability / 2
  ];
}
export function drawQuestion(
  configuration: Config,
  channel: number,
  rng: Random,
  scopeGap?: number,
): QuestionNeed {
  const scopeChanges = scopeDistribution(configuration, channel);
  const invalidationProbability = consequenceProbability(channel);
  let drawPosition = rng.random() * sum(scopeChanges.map(change => change.probability));
  let scopeCorrection = scopeChanges[scopeChanges.length - 1].scopeCorrection;
  for (const {probability, scopeCorrection: change} of scopeChanges) {
    drawPosition -= probability;
    if (drawPosition < 0) {
      scopeCorrection = change;
      break;
    }
  }
  const severity = rng.random() < invalidationProbability
    ? rng.uniform(0, 1)
    : 0;
  rng.random(); // preserve the random stream previously consumed by resolution difficulty
  if (scopeGap !== undefined) {
    scopeCorrection = boundedScopeCorrection(channel, scopeCorrection, scopeGap);
  }
  return new QuestionNeed(configuration, {
    channel, resolutionWork: 0, scopeCorrection, severity,
  });
}
