import type {Config} from './config.js';
import {Channel} from './channels.js';
import {check, sum} from './common.js';
import {Random, seedOf} from './random.js';

/** A discovered piece of work, whether implementation or a question. */
export interface AlignmentNeed {
  readonly kind: 'implementation' | 'question';
  readonly channel: number;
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
  remainingImplementation?: number;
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
function invalidatedWork(
  size: number,
  complexity: number,
  severity: number,
): number {
  return Math.min(
    Math.max(0, size),
    affectedWork(size, complexity) * severity,
  );
}
/** Resolution work is determined at discovery, before team effectiveness and fixed overhead. */
function resolutionWork(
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
function implementationExtent(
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

/** Current facts at the moment a question is discovered. */
export interface DiscoveryContext {
  exposedWork: number;
  understoodScope: number;
  actual?: {scope: number; validWork: number};
  scopeGap?: number;
}

export interface NeedFactory {
  discoverQuestion(
    channel: number, rng: Random, context: DiscoveryContext,
  ): AlignmentNeed;
  estimateQuestion(channel: number, size: number): AlignmentNeed;
  restoreQuestion(snapshot: QuestionSnapshot): AlignmentNeed;
  discoverImplementation(availableWork: number): AlignmentNeed;
  implementationNeeds(work: number): AlignmentNeed[];
}

/** Construct complete needs; neither their storage nor their sizing policy
 * becomes part of their public interface.
 */
export function createNeedFactory(
  configuration: Config,
  seed: number,
  nextImplementationIndex: () => number = () => 0,
): NeedFactory {
  function implementation(amount: number): AlignmentNeed {
    const cost = amount / configuration.kB;
    return Object.freeze({
      kind: 'implementation' as const,
      channel: Channel.FutureWhat,
      cost: () => cost,
      resolve: () => ({
        implementationAdded: amount,
        implementationInvalidated: 0,
        scopeCorrection: 0,
        newNeeds: [],
      }),
    });
  }

  function split(work: number, index: number): AlignmentNeed[] {
    const needs: AlignmentNeed[] = [];
    let remaining = work;
    while (remaining > 1e-9) {
      const extent = implementationExtent(seed, index + needs.length, remaining);
      needs.push(implementation(extent));
      remaining -= extent;
    }
    return needs;
  }

  function question(data: QuestionSnapshot): AlignmentNeed {
    return Object.freeze(new Question(configuration, data, work => {
      const index = nextImplementationIndex();
      return () => split(work, index);
    }));
  }

  return {
    discoverQuestion(channel, rng, context) {
      const data = drawQuestion(channel, configuration, rng, context.scopeGap);
      const {exposedWork, understoodScope, actual} = context;
      let size = exposedWork;
      if (channel === Channel.FutureWhat || channel === Channel.FutureHow) {
        size = understoodScope - exposedWork;
        if (actual) {
          const correction = configuration.world_model === 'fixed_scope'
            ? 0 : data.scopeCorrection;
          const scope = Math.max(0, actual.scope + correction);
          const validWork = actual.validWork - invalidatedWork(
            actual.validWork, questionComplexity(configuration, channel), data.severity);
          size = Math.max(0, scope - validWork);
        }
      }
      return question({
        ...data,
        resolutionWork: resolutionWork(configuration, channel, size),
      });
    },
    estimateQuestion(channel, size) {
      return question({
        channel,
        severity: consequenceProbability(channel) / 2,
        scopeCorrection: 0,
        resolutionWork: resolutionWork(configuration, channel, size),
      });
    },
    restoreQuestion: question,
    discoverImplementation(availableWork) {
      return implementation(
        implementationExtent(seed, nextImplementationIndex(), availableWork));
    },
    implementationNeeds(work) {
      return split(work, nextImplementationIndex());
    },
  };
}

/** Private representation. The snapshot adapter is the only access to data. */
class Question implements AlignmentNeed {
  readonly kind = 'question';
  readonly channel: number;
  readonly #data: QuestionSnapshot;
  readonly #cost: number;
  readonly #complexity: number;
  readonly #planImplementation: (work: number) => () => AlignmentNeed[];

  constructor(
    configuration: Config,
    data: QuestionSnapshot,
    planImplementation: (work: number) => () => AlignmentNeed[],
  ) {
    this.#data = {...data};
    this.#cost = configuration.fR + data.resolutionWork / configuration.kR;
    this.#complexity = questionComplexity(configuration, data.channel);
    this.#planImplementation = planImplementation;
    this.channel = data.channel;
  }

  cost(): number {
    return this.#cost;
  }

  resolve(context: ResolutionContext): Resolution {
    const {exposedWork, understoodScope} = context;
    const scopeCorrection = this.#data.scopeCorrection;
    const loss = invalidatedWork(
      exposedWork, this.#complexity, this.#data.severity);
    const scope = Math.max(0, understoodScope + scopeCorrection);
    const currentRemaining = context.remainingImplementation ??
        Math.max(0, understoodScope - exposedWork);
    const remaining = Math.max(0, scope - (exposedWork - loss));
    const createNeeds = this.#planImplementation(
      Math.max(0, remaining - currentRemaining));

    return {
      implementationAdded: 0,
      implementationInvalidated: loss,
      scopeCorrection,
      // Valuation inspects the changes without allocating implementation.
      // Only applying a resolution materializes its seeded work items.
      get newNeeds() {
        return createNeeds();
      },
    };
  }

  static snapshot(need: AlignmentNeed): QuestionSnapshot {
    if (!(need instanceof Question)) {
      throw Error('expected a question');
    }
    return {...need.#data};
  }
}

export function snapshotQuestion(need: AlignmentNeed): QuestionSnapshot {
  return Question.snapshot(need);
}

export function validateQuestionSnapshot(
  snapshot: QuestionSnapshot, scopeGap: number,
): void {
  check(Math.abs(snapshot.scopeCorrection - boundedScopeCorrection(
    snapshot.channel, snapshot.scopeCorrection, scopeGap)) < 1e-8,
    'snapshot scope correction exceeds fixed target');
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
function drawQuestion(
  channel: number,
  configuration: Config,
  rng: Random,
  scopeGap?: number,
): QuestionSnapshot {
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
  return {channel, resolutionWork: 0, scopeCorrection, severity};
}
