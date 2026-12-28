import type {Config} from './config.js';
import {Channel} from './channels.js';
import {check, sum} from './common.js';
import {Random, seedOf} from './random.js';
import {examinationSize, questionComplexity} from './complexity.js';
import type {QuestionSnapshot} from './types.js';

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

/** Current facts at the moment a question is discovered. */
interface DiscoveryContext {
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
  restoreQuestions(snapshots: readonly QuestionSnapshot[], scopeGap?: number): AlignmentNeed[];
  discoverImplementation(
    availableWork: number, probability: number, rng: Random,
  ): AlignmentNeed[];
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
  // Illustrative implementation-need size, independent of examination streams.
  const meanImplementationSize = 3;

  function implementationExtent(index: number, remaining: number): number {
    const fraction = new Random(seedOf(seed, 1000033, index + 311)).random();
    return Math.min(
      Math.max(0, remaining),
      meanImplementationSize * (.5 + fraction),
    );
  }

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
      const extent = implementationExtent(index + needs.length, remaining);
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
      return question(Question.discoveredData(configuration, channel, rng, context));
    },
    estimateQuestion(channel, size) {
      return question(Question.estimatedData(configuration, channel, size));
    },
    restoreQuestions(snapshots, scopeGap) {
      return snapshots.map(snapshot => {
        if (scopeGap !== undefined) {
          Question.validateSnapshot(snapshot, scopeGap);
          scopeGap -= snapshot.scopeCorrection;
        }
        return question(snapshot);
      });
    },
    discoverImplementation(availableWork, probability, rng) {
      const needs: AlignmentNeed[] = [];
      const opportunities = Math.ceil(availableWork / meanImplementationSize);
      const index = nextImplementationIndex();
      let remaining = availableWork;
      for (let i = 0; i < opportunities; i++) {
        if (rng.random() >= probability) {
          continue;
        }
        if (remaining <= 1e-9) {
          break;
        }
        const extent = implementationExtent(index + needs.length, remaining);
        needs.push(implementation(extent));
        remaining -= extent;
      }
      return needs;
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

  /** Determine resolution difficulty once, at discovery. */
  static discoveredData(
    configuration: Config,
    channel: number,
    rng: Random,
    context: DiscoveryContext,
  ): QuestionSnapshot {
    const consequences = drawConsequences(configuration, channel, rng);
    const {severity} = consequences;
    const {exposedWork, understoodScope, actual, scopeGap} = context;
    const scopeCorrection = scopeGap === undefined
      ? consequences.scopeCorrection
      : Question.#boundedScopeCorrection(
        channel, consequences.scopeCorrection, scopeGap);
    const complexity = questionComplexity(configuration, channel);
    let size = exposedWork;

    if (channel === Channel.FutureWhat || channel === Channel.FutureHow) {
      size = understoodScope - exposedWork;
      if (actual) {
        const correction = configuration.world_model === 'fixed_scope'
          ? 0 : scopeCorrection;
        const scope = Math.max(0, actual.scope + correction);
        const validWork = actual.validWork - Question.#affectedWork(
          actual.validWork, complexity, severity);
        size = Math.max(0, scope - validWork);
      }
    }

    return {
      channel,
      severity,
      scopeCorrection,
      resolutionWork: Question.#affectedWork(size, complexity),
    };
  }

  static estimatedData(
    configuration: Config,
    channel: number,
    size: number,
  ): QuestionSnapshot {
    return {
      channel,
      severity: invalidationProbability(channel) / 2,
      scopeCorrection: 0,
      resolutionWork: Question.#affectedWork(
        size, questionComplexity(configuration, channel)),
    };
  }

  /** Resolution addresses the affected area; invalidation affects only
   * the consequential fraction of that area.
   */
  static #affectedWork(size: number, complexity: number, severity = 1): number {
    const available = Math.max(0, size);
    const affected = Math.min(available, examinationSize(available, complexity));
    return Math.min(available, affected * severity);
  }

  /** Fixed scope can be revealed, never created or destroyed. */
  static #boundedScopeCorrection(channel: number, magnitude: number, gap: number) {
    return channel === Channel.ExistingWhat || channel === Channel.FutureWhat
      ? Math.sign(gap) * Math.min(Math.abs(gap), Math.abs(magnitude))
      : 0;
  }

  static validateSnapshot(snapshot: QuestionSnapshot, scopeGap: number): void {
    const bounded = Question.#boundedScopeCorrection(
      snapshot.channel, snapshot.scopeCorrection, scopeGap);
    check(Math.abs(snapshot.scopeCorrection - bounded) < 1e-8,
      'snapshot scope correction exceeds fixed target');
  }

  cost(): number {
    return this.#cost;
  }

  resolve(context: ResolutionContext): Resolution {
    const {exposedWork, understoodScope} = context;
    const scopeCorrection = this.#data.scopeCorrection;
    const loss = Question.#affectedWork(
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

// Fixed stochastic shape; a single environmental multiplier scales the size of scope changes.
// Use the equal-weight mean of the old existing/future distributions: building
// transfers the same hidden problem, not a different distribution of scope changes.
// Code-review discoveries remain distinct.
interface ScopeChange {
  probability: number;
  scopeCorrection: number;
}

/** Assumed probability that a discovered question invalidates implementation.
 * Existing and future questions share the old 45% average. Code-review
 * discoveries retain their separate 25% prior. Neither is calibrated.
 */
function invalidationProbability(channel: number): number {
  return channel === Channel.CodeReview ? .25 : .45;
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
/** Population statistics for unresolved questions, not a need's internals. */
export function questionStatistics(configuration: Config, channel: number) {
  const scopeChanges = scopeDistribution(configuration, channel);
  const probabilityOfInvalidation = invalidationProbability(channel);
  const scopeChangeProbability = sum(scopeChanges
    .filter(change => change.scopeCorrection !== 0)
    .map(change => change.probability));
  return {
    consequenceProbability:
        1 - (1 - scopeChangeProbability) * (1 - probabilityOfInvalidation),
    expectedScopeCorrection: sum(scopeChanges.map(change =>
      change.probability * change.scopeCorrection)),
    expectedAbsoluteScopeCorrection: sum(scopeChanges.map(change =>
      change.probability * Math.abs(change.scopeCorrection))),
  };
}

/** Draw consequences, independently of the work required to resolve them. */
function drawConsequences(
  configuration: Config,
  channel: number,
  rng: Random,
) {
  const scopeChanges = scopeDistribution(configuration, channel);
  const probabilityOfInvalidation = invalidationProbability(channel);
  let drawPosition = rng.random() * sum(scopeChanges.map(change => change.probability));
  let scopeCorrection = scopeChanges[scopeChanges.length - 1].scopeCorrection;
  for (const {probability, scopeCorrection: change} of scopeChanges) {
    drawPosition -= probability;
    if (drawPosition < 0) {
      scopeCorrection = change;
      break;
    }
  }
  const severity = rng.random() < probabilityOfInvalidation
    ? rng.uniform(0, 1)
    : 0;
  rng.random(); // preserve the random stream previously consumed by resolution difficulty
  return {scopeCorrection, severity};
}
