/** Public boundary of detection. */
export type {
  CodeReviewConfig,
  ConfidenceConfig,
  DetectionChannelConfig,
  DetectionConfig,
  DetectionScheduleConfig,
  DetectionTrigger,
} from './types.js';
export {CodeReview, validateReviewConfiguration} from './code-review.js';
export type {ReviewExecution} from './code-review.js';
export {DetectionChannel, createDetectionChannels} from './channel.js';
export type {DetectionExecution} from './channel.js';
export {legacyDetectionEffectiveness} from './configuration.js';
export {ProjectConfidence} from './confidence.js';
export {DetectionReport, ReviewReport} from './report.js';
