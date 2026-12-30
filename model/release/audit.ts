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
  configuration: {
    readonly fixedScope: boolean;
    readonly actualScope: number;
    readonly buildingRate: number;
  },
  state: {
    acceptedWork: number;
    understoodScope: number;
    hiddenNeeds: Readonly<ChannelValues<number>>;
    knownNeeds: readonly AlignmentNeed[];
  },
  factory: Pick<NeedFactory, 'discoverQuestion' | 'questionStatistics'>,
  seed: number,
): DeliveryAudit {
  const {acceptedWork, understoodScope, hiddenNeeds, knownNeeds} = state;
  const auditSeed = seedOf(seed, 104729, 987654321);
  const discoveryRandom = new Random(seedOf(auditSeed, 4, 2));
  const consequenceRandom = new Random(seedOf(auditSeed, 4, 3));
  const latentNeeds: AlignmentNeed[] = [];
  for (const channel of detectionChannels) {
    for (let k = discoveryRandom.poisson(hiddenNeeds[channel]); k > 0; k--) {
      latentNeeds.push(factory.discoverQuestion(channel, consequenceRandom, {
        exposedWork: acceptedWork, understoodScope,
      }));
    }
  }
  const fixedScope = configuration.fixedScope;
  const initial = {
    acceptedWork,
    scope: fixedScope ? configuration.actualScope : understoodScope,
  };
  const known = evaluate(knownNeeds, initial, fixedScope);
  const latent = evaluate(latentNeeds, initial, fixedScope);
  const combined = evaluate([...knownNeeds, ...latentNeeds], initial, fixedScope);

  return {
    known,
    latent,
    combined,
    knownConsequenceProbability: 1
      - knownNeeds.reduce(
        (confidence, need) => {
          const {consequenceProbability: probability} =
              factory.questionStatistics(need.source ?? need.channel);
          return confidence * (1 - probability);
        },
        1
      ),
    latentQuestions: latentNeeds.length,
    repairEffort: combined.repair / configuration.buildingRate,
  };
}

function evaluate(
  items: readonly AlignmentNeed[],
  initial: {acceptedWork: number; scope: number},
  fixedScope: boolean,
): ConsequenceSummary {
  let validWork = initial.acceptedWork;
  let scope = initial.scope;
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
    invalidatedWork: initial.acceptedWork - validWork,
    scopeAdded: missing,
    scopeRemoved: removed,
    repair: Math.max(0, scope - validWork),
    surplus: Math.max(0, validWork - scope),
  };
}
