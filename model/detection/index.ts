/** Public boundary of detection. */
export type {
  CodeReviewConfig,
  ConfidenceConfig,
  DetectionChannelConfig,
  DetectionConfig,
  DetectionPolicyConfig,
  DetectionTrigger,
} from './types.js';
export {CodeReview, createWorkAcceptance} from './code-review.js';
export type {ReviewExecution} from './code-review.js';
export {DetectionChannel, createDetectionChannels} from './channel.js';
export {DetectionPolicy} from './policy.js';
export {legacyDetectionEffectiveness} from './configuration.js';
export {planReleaseDetection} from './acceptance.js';
export {ProjectConfidence} from './confidence.js';
export {DetectionFactory} from './factory.js';
export {DetectionReport} from './report.js';
