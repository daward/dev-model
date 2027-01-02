import {Random, seedOf} from '../common/random.js';
import {detectionChannels} from '../common/types.js';
import type {
  AlignmentNeed,
  ChannelValues,
  ConsequenceSummary,
  DeliveryAudit,
  NeedFactory,
} from '../common/types.js';

/** Estimate delivery quality using known needs and a fresh sample of latent needs.
 * This does not execute investments or change the project.
 */
export function auditDelivery(
  {
    configuration: {fixedScope, actualScope, buildingRate},
    state: {acceptedWork, understoodScope, expectedUndiscoveredQuestions, knownNeeds},
    factory,
    seed,
  }: {
    configuration: {
      readonly fixedScope: boolean;
      readonly actualScope: number;
      readonly buildingRate: number;
    };
    state: {
      acceptedWork: number;
      understoodScope: number;
      expectedUndiscoveredQuestions: Readonly<ChannelValues<number>>;
      knownNeeds: readonly AlignmentNeed[];
    };
    factory: Pick<NeedFactory, 'discoverQuestion' | 'questionStatistics'>;
    seed: number;
  },
): DeliveryAudit {
  const auditSeed = seedOf(seed, 104729, 987654321);
  const discoveryRandom = new Random(seedOf(auditSeed, 4, 2));
  const consequenceRandom = new Random(seedOf(auditSeed, 4, 3));
  // Sample latent questions from the density-adjusted expectation.
  const latentNeeds: AlignmentNeed[] = [];
  for (const channel of detectionChannels) {
    for (let k = discoveryRandom.poisson(expectedUndiscoveredQuestions[channel]); k > 0; k--) {
      latentNeeds.push(factory.discoverQuestion({
        source: channel,
        rng: consequenceRandom,
        context: {
          exposedWork: acceptedWork,
          understoodScope,
        },
      }));
    }
  }
  const initial = {
    acceptedWork,
    scope: fixedScope ? actualScope : understoodScope,
  };
  const known = evaluate({items: knownNeeds, state: initial, fixedScope});
  const latent = evaluate({items: latentNeeds, state: initial, fixedScope});
  const combined = evaluate({items: [...knownNeeds, ...latentNeeds], state: initial, fixedScope});

  return {
    known,
    latent,
    combined,
    knownConsequenceProbability: 1
      - knownNeeds.reduce(
        (confidence, {source, channel}) => {
          const {consequenceProbability: probability} =
              factory.questionStatistics(source ?? channel);
          return confidence * (1 - probability);
        },
        1
      ),
    latentQuestions: latentNeeds.length,
    repairEffort: combined.repair / buildingRate,
  };
}

function evaluate(
  {
    items,
    state: {acceptedWork, scope: initialScope},
    fixedScope,
  }: {
    items: readonly AlignmentNeed[];
    state: {acceptedWork: number; scope: number};
    fixedScope: boolean;
  },
): ConsequenceSummary {
  let validWork = acceptedWork;
  let scope = initialScope;
  let missing = 0;
  let removed = 0;
  let bugs = 0;
  let changes = 0;
  for (const need of items) {
    const resolution = need.resolve({exposedWork: validWork, understoodScope: scope});
    const {scopeCorrection, implementationInvalidated: loss} = resolution;
    validWork -= loss;
    if (!fixedScope) {
      scope += Math.max(-scope, scopeCorrection);
      missing += Math.max(0, scopeCorrection);
      removed += Math.max(0, -scopeCorrection);
    }
    bugs += Number((!fixedScope
      && scopeCorrection > 0)
      || loss > 0);
    changes += Number((!fixedScope
      && scopeCorrection !== 0)
      || loss > 0);
  }
  return {
    bugs,
    changes,
    invalidatedWork: acceptedWork - validWork,
    scopeAdded: missing,
    scopeRemoved: removed,
    repair: Math.max(0, scope - validWork),
    surplus: Math.max(0, validWork - scope),
  };
}
