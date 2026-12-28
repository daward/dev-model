import {Channel} from '../channels.js';
import {check} from '../common.js';
import {complexityAdjustedSize, questionComplexity} from '../complexity.js';
import type {Config} from '../config.js';
import type {Random} from '../random.js';
import type {AlignmentNeed} from './alignment-need.js';
import {QuestionDistribution} from './question-distribution.js';
import type {
  DiscoveryContext,
  ImplementationPlanner,
  NeedFactory,
  QuestionSnapshot,
  Resolution,
  ResolutionContext,
} from './types.js';

type QuestionFactory = Pick<
  NeedFactory, 'discoverQuestion' | 'estimateQuestion' | 'restoreQuestions'
>;

/**
 * Resolution addresses the affected area; invalidation affects only
 * the consequential fraction of that area.
 */
function affectedWork(size: number, complexity: number, severity = 1): number {
  const available = Math.max(0, size);
  const affected = Math.min(available, complexityAdjustedSize(available, complexity));
  return Math.min(available, affected * severity);
}

/** Discover, estimate and restore questions using the same resolution rules. */
export function createQuestionFactory(
  configuration: Config,
  planImplementation: ImplementationPlanner,
): QuestionFactory {
  const distribution = new QuestionDistribution(
      configuration.scope_change_magnitude);

  /** Fixed scope can be revealed, never created or destroyed. */
  function boundedScopeCorrection(
    channel: number,
    magnitude: number,
    gap: number,
  ): number {
    return channel === Channel.ExistingWhat || channel === Channel.FutureWhat
        ? Math.sign(gap) * Math.min(Math.abs(gap), Math.abs(magnitude))
        : 0;
  }

  function question(snapshot: QuestionSnapshot): AlignmentNeed {
    return Object.freeze(
        new Question(configuration, snapshot, planImplementation));
  }

  return {
    /** Determine resolution difficulty once, at discovery. */
    discoverQuestion(
      channel: number,
      rng: Random,
      context: DiscoveryContext,
    ): AlignmentNeed {
      const consequences = distribution.draw(channel, rng);
      const {severity} = consequences;
      const {exposedWork, understoodScope, actual, scopeGap} = context;
      const scopeCorrection = scopeGap === undefined
          ? consequences.scopeCorrection
          : boundedScopeCorrection(
              channel, consequences.scopeCorrection, scopeGap);
      const complexity = questionComplexity(configuration, channel);
      let size = exposedWork;

      if (channel === Channel.FutureWhat || channel === Channel.FutureHow) {
        size = understoodScope - exposedWork;
        if (actual) {
          const correction = configuration.world_model === 'fixed_scope'
              ? 0 : scopeCorrection;
          const scope = Math.max(0, actual.scope + correction);
          const validWork = actual.validWork - affectedWork(
              actual.validWork, complexity, severity);
          size = Math.max(0, scope - validWork);
        }
      }

      return question({
        channel,
        severity,
        scopeCorrection,
        resolutionWork: affectedWork(size, complexity),
      });
    },

    estimateQuestion(channel: number, size: number): AlignmentNeed {
      return question({
        channel,
        severity: distribution.meanSeverity(channel),
        scopeCorrection: 0,
        resolutionWork: affectedWork(
            size, questionComplexity(configuration, channel)),
      });
    },

    restoreQuestions(
      snapshots: readonly QuestionSnapshot[],
      scopeGap?: number,
    ): AlignmentNeed[] {
      let remainingScopeGap = scopeGap;
      return snapshots.map(snapshot => {
        if (remainingScopeGap !== undefined) {
          const bounded = boundedScopeCorrection(
              snapshot.channel, snapshot.scopeCorrection, remainingScopeGap);
          check(Math.abs(snapshot.scopeCorrection - bounded) < 1e-8,
              'snapshot scope correction exceeds fixed target');
          remainingScopeGap -= snapshot.scopeCorrection;
        }
        return question(snapshot);
      });
    },
  };
}

/** A question owns its cost, consequences and serialized state. */
class Question implements AlignmentNeed {
  readonly kind = 'question';
  readonly channel: number;
  private readonly data: QuestionSnapshot;
  private readonly resolutionCost: number;
  private readonly complexity: number;
  private readonly planImplementation: ImplementationPlanner;

  constructor(
    configuration: Config,
    data: QuestionSnapshot,
    planImplementation: ImplementationPlanner,
  ) {
    this.data = {...data};
    this.channel = data.channel;
    this.resolutionCost =
        configuration.fR + data.resolutionWork / configuration.kR;
    this.complexity = questionComplexity(configuration, data.channel);
    this.planImplementation = planImplementation;
  }

  cost(): number {
    return this.resolutionCost;
  }

  resolve(context: ResolutionContext): Resolution {
    const {exposedWork, understoodScope} = context;
    const {scopeCorrection, severity} = this.data;
    const loss = affectedWork(exposedWork, this.complexity, severity);
    const scope = Math.max(0, understoodScope + scopeCorrection);
    const currentRemaining = context.remainingImplementation ??
        Math.max(0, understoodScope - exposedWork);
    const remaining = Math.max(0, scope - (exposedWork - loss));
    const createNeeds = this.planImplementation(
        Math.max(0, remaining - currentRemaining));

    return {
      implementationAdded: 0,
      implementationInvalidated: loss,
      scopeCorrection,
      createNeeds,
    };
  }

  snapshot(): QuestionSnapshot {
    return {...this.data};
  }
}

/** Serialize a question without exposing its internal state. */
export function snapshotQuestion(need: AlignmentNeed): QuestionSnapshot {
  if (!(need instanceof Question)) {
    throw new Error('expected a question');
  }
  return need.snapshot();
}
