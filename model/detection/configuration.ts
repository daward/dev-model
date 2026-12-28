import type {Config} from '../config.js';

/** Existing calibration reference: 200 work units at complexity 0.5. */
export const DETECTION_REFERENCE_SIZE = Math.sqrt(200);

/** Translate saved pre-fraction configurations without changing their rate. */
export function legacyDetectionEffectiveness(rate: number): number {
  return -Math.expm1(-rate / DETECTION_REFERENCE_SIZE);
}

/** The confidence decay parameter is referenced to a ten-person team. */
export function effectiveConfidenceDecay(
  configuration: Pick<Config, 'confidence_decay' | 'R'>,
): number {
  return configuration.confidence_decay * configuration.R / 10;
}
