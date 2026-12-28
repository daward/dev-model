import {Channel} from '../channels.js';
import {sum} from '../common.js';
import type {Config} from '../config.js';
import type {Random} from '../random.js';

interface ScopeChange {
  readonly probability: number;
  readonly scopeCorrection: number;
}

interface QuestionStatistics {
  readonly consequenceProbability: number;
  readonly expectedScopeCorrection: number;
  readonly expectedAbsoluteScopeCorrection: number;
}

interface QuestionConsequences {
  readonly scopeCorrection: number;
  readonly severity: number;
}

/** Population of potential discoveries, rather than an individual question. */
export class QuestionDistribution {
  private readonly scopeChangeMagnitude: number;

  constructor(scopeChangeMagnitude: number) {
    this.scopeChangeMagnitude = scopeChangeMagnitude;
  }

  meanSeverity(channel: number): number {
    return this.invalidationProbability(channel) / 2;
  }

  statistics(channel: number): QuestionStatistics {
    const scopeChanges = this.scopeChanges(channel);
    const probabilityOfInvalidation = this.invalidationProbability(channel);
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

  /** Draw consequences independently of the work required to resolve them. */
  draw(channel: number, rng: Random): QuestionConsequences {
    const scopeChanges = this.scopeChanges(channel);
    let drawPosition = rng.random() *
        sum(scopeChanges.map(change => change.probability));
    let scopeCorrection = scopeChanges[scopeChanges.length - 1].scopeCorrection;
    for (const {probability, scopeCorrection: change} of scopeChanges) {
      drawPosition -= probability;
      if (drawPosition < 0) {
        scopeCorrection = change;
        break;
      }
    }
    const severity = rng.random() < this.invalidationProbability(channel)
      ? rng.uniform(0, 1)
      : 0;
    // Preserve the stream previously consumed by resolution difficulty.
    rng.random();
    return {scopeCorrection, severity};
  }

  /**
   * Illustrative, uncalibrated probabilities. Existing and future questions
   * share the old 45% average; code-review discoveries retain their 25% prior.
   */
  private invalidationProbability(channel: number): number {
    return channel === Channel.CodeReview ? 0.25 : 0.45;
  }

  /**
   * Existing/future share a distribution because building transfers the
   * same hidden problem. Code-review discoveries remain distinct.
   */
  private scopeChanges(channel: number): ScopeChange[] {
    const baseline = channel === Channel.CodeReview
      ? [
        {probability: 0.98, scopeCorrection: 0},
        {probability: 0.02, scopeCorrection: 1},
      ]
      : [
        {probability: 0.55, scopeCorrection: 0},
        {probability: 0.075, scopeCorrection: -2},
        {probability: 0.275, scopeCorrection: 2},
        {probability: 0.08, scopeCorrection: 10},
        {probability: 0.02, scopeCorrection: 40},
      ];
    return baseline.map(({probability, scopeCorrection}) => ({
      probability,
      scopeCorrection: scopeCorrection * this.scopeChangeMagnitude,
    }));
  }
}

/** Population statistics for unresolved questions, not a need's internals. */
export function questionStatistics(
  configuration: Config,
  channel: number,
): QuestionStatistics {
  const distribution = new QuestionDistribution(
      configuration.scope_change_magnitude);
  return distribution.statistics(channel);
}
