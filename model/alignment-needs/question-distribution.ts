import type {Config} from '../config.js';
import {Channel} from '../channels.js';
import {sum} from '../common.js';
import type {Random} from '../random.js';

interface ScopeChange {
  probability: number;
  scopeCorrection: number;
}

/** Population of potential discoveries, rather than an individual question. */
export class QuestionDistribution {
  readonly #scopeChangeMagnitude: number;

  constructor(scopeChangeMagnitude: number) {
    this.#scopeChangeMagnitude = scopeChangeMagnitude;
  }

  meanSeverity(channel: number): number {
    return this.#invalidationProbability(channel) / 2;
  }

  statistics(channel: number) {
    const scopeChanges = this.#scopeChanges(channel);
    const probabilityOfInvalidation = this.#invalidationProbability(channel);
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
  draw(channel: number, rng: Random) {
    const scopeChanges = this.#scopeChanges(channel);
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
    const severity = rng.random() < this.#invalidationProbability(channel)
      ? rng.uniform(0, 1)
      : 0;
    rng.random(); // preserve the stream previously consumed by resolution difficulty
    return {scopeCorrection, severity};
  }

  /** Illustrative, uncalibrated probabilities. Existing and future questions
   * share the old 45% average; code-review discoveries retain their 25% prior.
   */
  #invalidationProbability(channel: number): number {
    return channel === Channel.CodeReview ? .25 : .45;
  }

  /** Existing/future share a distribution because building transfers the
   * same hidden problem. Code-review discoveries remain distinct.
   */
  #scopeChanges(channel: number): ScopeChange[] {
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
      scopeCorrection: scopeCorrection * this.#scopeChangeMagnitude,
    }));
  }
}

/** Population statistics for unresolved questions, not a need's internals. */
export function questionStatistics(configuration: Config, channel: number) {
  return new QuestionDistribution(configuration.scope_change_magnitude)
    .statistics(channel);
}
