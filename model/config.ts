/** Public configuration format and resolved domain configuration. */
export {config, defaults, hasFixedScope} from './config/legacy.js';
export type {Config, Policy, ExaminationTrigger, ExaminationPolicyState} from './config/legacy.js';
export {
  effectiveConfidenceDecay, resolveConfiguration, validateConfiguration,
} from './config/resolve.js';
export type {ModelConfiguration} from './config/resolve.js';
