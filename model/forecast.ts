import type { Config } from './config.js';
import type { Options, Result, Snapshot, Forecast } from './types.js';
import { sum } from './common.js';
import { Channel, confidence } from './economics.js';
import { Random, seedOf, scopeDistribution } from './random.js';
type Simulate = (configuration: Config, seed: number, options: Options) => Result;
/** A forecast starts with observed needs, not hidden actual scope or resampled
 * consequences that have already been discovered. */
function forecastConfig(configuration: Config, { T: understoodScope, H: hiddenNeeds, known: knownNeeds }: Snapshot): Config {
    if (configuration.world_model !== 'fixed_scope') {
        return configuration;
    }
    const discovered = sum(knownNeeds.map(m => m[2]));
    const undiscovered = sum([Channel.ExistingWhat, Channel.FutureWhat].map(channel => hiddenNeeds[channel] * sum(scopeDistribution(configuration, channel).map(([pr, n]) => pr * n))));
    const gap = discovered < 0 ? Math.min(discovered, discovered + undiscovered) : Math.max(discovered, discovered + undiscovered);
    return {
        ...configuration,
        T0: Math.max(1e-8, understoodScope + gap),
        initial_understood_scope: undefined
    };
}
export function captureForecast(
    configuration: Config,
    seed: number,
    options: Options,
    checkpoint: number,
    snapshot: Snapshot,
    budget: number,
    branches: number,
    fixedScope: boolean,
    reviewRequired: boolean,
    pendingInvestment: number,
    simulate: Simulate
): Forecast {
    const {
        I: acceptedWork,
        T: understoodScope,
        H: hiddenNeeds,
        E: expenditure,
        elapsed = expenditure / configuration.R
    } = snapshot;
    const forecastConfiguration = forecastConfig(configuration, snapshot);
    const forecastRandom = new Random(seedOf(seed, 7919, Math.trunc(checkpoint * 1000)));
    const effortSamples: number[] = [];
    const daySamples: number[] = [];
    for (let i = 0; i < branches; i++) {
        const forecastSeed = forecastRandom.below48();
        try {
            const result = simulate(forecastConfiguration, forecastSeed, {
                snapshot, budget, timingAnalytic: options.timingAnalytic
            });
            effortSamples.push(result.effort);
            daySamples.push(result.days);
        }
        catch (error) {
            if (!(error instanceof Error) || !['resource limit', 'step limit'].includes(error.message)) {
                throw error;
            }
            effortSamples.push(Infinity);
            daySamples.push(Infinity);
        }
    }
    daySamples.sort((a, b) => a - b);
    effortSamples.sort((a, b) => a - b);
    options.onForecastSamples?.(checkpoint, expenditure, effortSamples.slice(), elapsed, daySamples.slice());
    return {
        checkpoint: checkpoint,
        investment: acceptedWork,
        expenditure: expenditure,
        CI: confidence(hiddenNeeds, Channel.ExistingWhat),
        CF: confidence(hiddenNeeds, Channel.FutureWhat),
        CIwhat: Math.exp(-hiddenNeeds[Channel.ExistingWhat]),
        CIhow: Math.exp(-hiddenNeeds[Channel.ExistingHow]),
        CFwhat: Math.exp(-hiddenNeeds[Channel.FutureWhat]),
        CFhow: Math.exp(-hiddenNeeds[Channel.FutureHow]),
        mean: sum(effortSamples.map(v => Math.min(budget, v))) / branches,
        lo: effortSamples[Math.max(0, Math.ceil(.1 * branches) - 1)],
        hi: effortSamples[Math.ceil(.9 * branches) - 1],
        completion: effortSamples.filter(Number.isFinite).length / branches,
        ...(reviewRequired ? {
            pending: pendingInvestment,
            mean_days: daySamples.every(Number.isFinite) ? sum(daySamples) / branches : Infinity,
            lo_days: daySamples[Math.max(0, Math.ceil(.1 * branches) - 1)],
            hi_days: daySamples[Math.ceil(.9 * branches) - 1]
        } : {})
    };
}
