import type {DetectionPolicyState} from './common/types.js';

export type ExaminationTrigger = 'economic' | 'progress' | 'time';
export type ExaminationPolicyState = DetectionPolicyState;
export type Policy = 'legacy' | 'net_value';
/** Historical field names are retained for existing saved scenarios and reports. */
export interface Config {
  /** Dense prefix in order: existing what, future what, existing how, future how.
   * Omitted trailing channels inherit the global settings. */
  channels?: {
    cost?: number;
    rate?: number;
  }[];
  /** True project scope in implementation units. */
  T0: number;
  /** Available team capacity, in people. */
  R: number;
  /** Target delivery time, in elapsed days. */
  tG: number | null;
  /** Initially accepted implementation, in work units. */
  I0: number;
  /** Optional starting team estimate; T0 is the fixed true scope in fixed_scope mode. */
  initial_understood_scope?: number;
  /** Initial existing-work confidence; null derives it from scope and a fixed initial confidence-deficit coefficient. */
  CI0: number | null;
  /** Initial future-work confidence; null derives it from scope and a fixed initial confidence-deficit coefficient. */
  CF0: number | null;
  /** Required release confidence for existing and future work. */
  CG: number;
  /** Implementation units built per person-day. */
  kB: number;
  /** Fraction of the confidence deficit removed by one person in a full detection session at reference scope/complexity. */
  kD: number;
  /** Override of detection effectiveness for existing work. */
  kDI?: number;
  /** Override of detection effectiveness for future work. */
  kDF?: number;
  /** Resolution work units per person-day. */
  kR: number;
  /** Probability of a feedback opportunity per implementation unit built. */
  betaB: number;
  incidentalMode?: "either" | "existing";
  incidentalScale?: number;
  /** Enable mandatory review before crediting built investment. */
  reviewRequired?: boolean;
  /** Minimum elapsed days from submission to reviewer availability. */
  tDB?: number;
  /** Minimum reviewer effort per submitted batch (person-days). */
  fDB?: number;
  /** Reference fraction of existing-how deficit restored per feedback opportunity, in [0, 1). */
  kDB?: number;
  /** Detection session duration, in working days. */
  fD: number;
  /** Existing-work detection duration override, in working days. */
  fDI?: number;
  /** Future-work detection duration override, in working days. */
  fDF?: number;
  /** Resolution setup cost, in person-days. */
  fR: number;
  /** Confidence hazard added per elapsed day for the reference team. */
  confidence_decay: number;
  /** Existing-work detection sensitivity (inverse priority). */
  thetaI: number;
  /** Future-work detection sensitivity (inverse priority). */
  thetaF: number;
  /** Optional per-channel sensitivities (inverse priority). Unset inherits thetaI/thetaF. */
  thetaIW?: number;
  thetaFW?: number;
  thetaIH?: number;
  thetaFH?: number;
  /** Resolution sensitivity (inverse priority). */
  thetaR: number;
  /** Expected undiscovered questions per unit of confidence deficit (-log confidence). */
  density: number;
  /** Multiplier of the historical scope-correction distribution. */
  scope_change_magnitude: number;
  /** Ordering of required resolutions at release; investments always use net value. */
  decision_policy: Policy;
  /** Experimental scheduling of deliberate examination only. */
  examination_trigger?: ExaminationTrigger;
  /** Percent of current known scope (progress) or elapsed days (time). */
  examination_interval?: number;
  /** Historical world-model names; actual_scope is an alias for fixed_scope. */
  world_model?: 'legacy' | 'actual_scope' | 'fixed_scope';
  /** Experimental: extra existing-what confidence decay during building and resolution. */
  action_dependent_decay?: boolean;
  /** Experimental: transfer undiscovered-problem risk as remaining work is built. */
  risk_transfer_on_build?: boolean;
  release_rule: 'strict' | 'permissive';
  /** Fractional variation in the implementation rate. */
  build_variability: number;
  /** 0 is fully local; 1 can affect the whole relevant work. */
  requirements_complexity: number;
  code_complexity: number;
}
export const defaults: Readonly<Config> = Object.freeze({
  T0: 200,
  R: 10,
  tG: 30,
  I0: 0,
  CI0: null,
  CF0: null,
  CG: .9,
  kB: 1,
  kD: .4,
  kR: 1,
  betaB: .05,
  fD: 4,
  fR: .25,
  confidence_decay: .025,
  thetaI: 1,
  thetaF: 1,
  thetaR: 1,
  density: 1,
  scope_change_magnitude: 1,
  decision_policy: 'legacy',
  world_model: 'fixed_scope',
  action_dependent_decay: true,
  risk_transfer_on_build: true,
  release_rule: 'strict',
  build_variability: 0,
  requirements_complexity: .4,
  code_complexity: .4
});
export const config = (overrides: Partial<Config> = {}): Config => {
  const result = { ...defaults, ...overrides };
  delete (result as Record<string, unknown>).story_size;
  return result;
};

/** The historical actual_scope name now uses the fixed project target. */
export function hasFixedScope({world_model}: Pick<Config, 'world_model'>): boolean {
  return world_model === 'fixed_scope' ||
      world_model === 'actual_scope';
}
