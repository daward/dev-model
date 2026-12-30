import {DiscoverySource} from '../common/types.js';
import type {QuestionStatistics} from '../common/types.js';
import {sum} from '../common/utils.js';
import type {ResolutionConfig} from './types.js';
import type {Random} from '../common/random.js';

interface ScopeChange {
  readonly probability: number;
  readonly scopeCorrection: number;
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

  meanSeverity(source: DiscoverySource): number {
    return this.invalidationProbability(source) / 2;
  }

  statistics(source: DiscoverySource): QuestionStatistics {
    const scopeChanges = this.scopeChanges(source);
    const probabilityOfInvalidation = this.invalidationProbability(source);
    const scopeChangeProbability = sum(scopeChanges
      .filter(({scopeCorrection}) => scopeCorrection !== 0)
      .map(({probability}) => probability));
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
  draw({source, rng}: {source: DiscoverySource; rng: Random}): QuestionConsequences {
    const scopeChanges = this.scopeChanges(source);
    let drawPosition = rng.random() *
        sum(scopeChanges.map(({probability}) => probability));
    let scopeCorrection = scopeChanges[scopeChanges.length - 1].scopeCorrection;
    for (const {probability, scopeCorrection: change} of scopeChanges) {
      drawPosition -= probability;
      if (drawPosition < 0) {
        scopeCorrection = change;
        break;
      }
    }
    const severity = rng.random() < this.invalidationProbability(source)
      ? rng.uniform(0, 1)
      : 0;
    return {scopeCorrection, severity};
  }

  /**
   * Illustrative, uncalibrated probabilities. Existing and future questions
   * share the old 45% average; code-review discoveries retain their 25% prior.
   */
  private invalidationProbability(source: DiscoverySource): number {
    return source === DiscoverySource.Feedback ? 0.25 : 0.45;
  }

  /**
   * Existing/future share a distribution because building transfers the
   * same hidden problem. Code-review discoveries remain distinct.
   */
  private scopeChanges(source: DiscoverySource): ScopeChange[] {
    const baseline = source === DiscoverySource.Feedback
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
  {configuration: {scopeChangeMagnitude}, source}: {configuration: ResolutionConfig; source: DiscoverySource},
): QuestionStatistics {
  const distribution = new QuestionDistribution(
      scopeChangeMagnitude);
  return distribution.statistics(source);
}
