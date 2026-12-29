/** Existing calibration reference: 200 work units at complexity 0.5. */
export const DETECTION_REFERENCE_SIZE = Math.sqrt(200);

/** Translate saved pre-fraction configurations without changing their rate. */
export function legacyDetectionEffectiveness(rate: number): number {
  return -Math.expm1(-rate / DETECTION_REFERENCE_SIZE);
}
