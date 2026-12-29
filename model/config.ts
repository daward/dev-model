/** Public configuration format and resolved domain configuration. */
export {config, defaults, hasFixedScope} from './config/legacy.js';
export type {Config, Policy, ExaminationTrigger, ExaminationPolicyState} from './config/legacy.js';
export {
  effectiveConfidenceDecay, resolveConfiguration, validateConfiguration,
} from './config/resolve.js';
export type {
  CodeReviewConfig,
  ConfidenceConfig,
  DetectionChannelConfig,
  DetectionConfig,
  DetectionPolicyConfig,
  DetectionTrigger,
  ImplementationConfig,
  ModelConfiguration,
  ProjectConfig,
  ReleaseConfig,
  ResolutionConfig,
} from './config/domains.js';
