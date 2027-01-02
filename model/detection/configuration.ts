import {Channel, detectionChannels} from '../common/types.js';
import {check} from '../common/utils.js';
import type {DetectionConfig} from './types.js';

/** Existing calibration reference: 200 work units at complexity 0.5. */
export const DETECTION_REFERENCE_SIZE = Math.sqrt(200);

/** Historical initial negative log confidence per unit of relevant work.
 * Independent of how many questions that deficit contains. Not calibrated. */
export const INITIAL_DEFICIT_PER_WORK_UNIT = 0.1;

/** Confidence lost per unit of unresearched work in provisional resolution.
 * Preserve the historical baseline independently of question density. */
export const UNRESEARCHED_DEFICIT_PER_WORK_UNIT = 0.1;

/** Translate saved pre-fraction configurations without changing their rate. */
export function legacyDetectionEffectiveness(rate: number): number {
  return -Math.expm1(-rate / DETECTION_REFERENCE_SIZE);
}

/** Validate the resolved settings before constructing detection channels. */
export function validateDetectionConfiguration({channels}: DetectionConfig): void {
  for (const id of detectionChannels) {
    const {implementationDiscoveryWeight, schedule, effectiveness, duration, priority} = channels[id];
    check(Number.isFinite(implementationDiscoveryWeight) &&
        implementationDiscoveryWeight >= 0 && implementationDiscoveryWeight <= 1,
        'invalid implementation discovery weight');
    const {trigger, interval} = schedule;
    check(['economic', 'progress', 'time'].includes(trigger) &&
        (trigger === 'economic' ? interval === undefined :
          interval !== undefined && Number.isFinite(interval) &&
          interval >= 0.01 && (trigger !== 'progress' || interval <= 100)),
        'invalid examination policy');
    const name = Object.entries(Channel).find(([, channel]) => channel === id)?.[0];
    check(Number.isFinite(effectiveness) && effectiveness > 0 && effectiveness < 1,
        `invalid configuration: ${name} detection effectiveness must be between 0 and 1, exclusive`);
    check(Number.isFinite(duration) && duration > 0,
        `invalid configuration: ${name} detection duration must be finite and positive`);
    check(Number.isFinite(priority) && priority > 0,
        `invalid configuration: ${name} detection priority must be finite and positive`);
  }
}
