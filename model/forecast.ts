import type { Config } from './config.js';
import type { Snapshot } from './types.js';
import { sum } from './common.js';
import { Channel } from './economics.js';
import { scopeDistribution } from './random.js';
/** A forecast starts with observed needs, not hidden actual scope or resampled
 * consequences that have already been discovered. */
export function forecastConfig(
  configuration: Config,
  { T: understoodScope, H: hiddenNeeds, known: knownNeeds }: Snapshot
): Config {
  if (configuration.world_model !== 'fixed_scope') {
    return configuration;
  }
  const discovered = sum(knownNeeds.map(([, , scopeCorrection]) => scopeCorrection));
  const undiscovered = sum([Channel.ExistingWhat, Channel.FutureWhat].map(channel => hiddenNeeds[channel]
    * sum(scopeDistribution(configuration, channel).map(({probability, scopeCorrection}) => probability * scopeCorrection))));
  const gap = discovered < 0
    ? Math.min(discovered, discovered + undiscovered)
    : Math.max(discovered, discovered + undiscovered);
  return {
    ...configuration,
    T0: Math.max(1e-8, understoodScope + gap),
    initial_understood_scope: undefined
  };
}
