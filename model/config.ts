import {check} from './common.js';

export type ExaminationTrigger = 'economic' | 'progress' | 'time';
export interface ExaminationPolicyState {
  next: number;
  active: boolean;
  reviewed?: boolean;
}
export type Policy = 'legacy' | 'net_value';
/** Historical field names are retained for existing saved scenarios and reports. */
export interface Config {
  /** Order: existing what, future what, existing how, future how. */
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
  /** Initial existing-work confidence; null derives it from hidden-need density. */
  CI0: number | null;
  /** Initial future-work confidence; null derives it from hidden-need density. */
  CF0: number | null;
  /** Required release confidence for existing and future work. */
  CG: number;
  /** Implementation units built per person-day. */
  kB: number;
  /** Fraction of hidden needs discovered in one active person-day at reference scope/complexity. */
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
  /** Independent confidence acquisition effectiveness for learning by doing. */
  kDB?: number;
  /** Detection setup cost, in person-days. */
  fD: number;
  /** Existing-work detection setup cost override, in person-days. */
  fDI?: number;
  /** Future-work detection setup cost override, in person-days. */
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
  /** Initial expected hidden needs per implementation unit. */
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
export const defaults: Config = {
  T0: 200,
  R: 10,
  tG: 30,
  I0: 0,
  CI0: null,
  CF0: null,
  CG: .9,
  kB: 1,
  kD: .25,
  kR: 1,
  betaB: .05,
  fD: 4,
  fR: .25,
  confidence_decay: .025,
  thetaI: 1,
  thetaF: 1,
  thetaR: .25,
  density: .025,
  scope_change_magnitude: 1,
  decision_policy: 'legacy',
  world_model: 'fixed_scope',
  action_dependent_decay: true,
  risk_transfer_on_build: true,
  release_rule: 'strict',
  build_variability: 0,
  requirements_complexity: .5,
  code_complexity: .5
};
export const config = (overrides: Partial<Config> = {}): Config => {
  const result = { ...defaults, ...overrides };
  delete (result as Record<string, unknown>).story_size;
  return result;
};

/** The historical actual_scope name now uses the fixed project target. */
export function hasFixedScope(configuration: Config): boolean {
  return configuration.world_model === 'fixed_scope' ||
      configuration.world_model === 'actual_scope';
}

/** Validate model inputs before constructing a simulation. */
export function validateConfiguration(configuration: Config): void {
  const {
    world_model, decision_policy, scope_change_magnitude, confidence_decay,
    R, kB, kR, thetaI, thetaF, CG, build_variability,
    requirements_complexity, code_complexity,
  } = configuration;
  check(
      world_model === undefined || world_model === 'legacy' || hasFixedScope(configuration),
      'invalid world model');
  check(
      decision_policy === 'legacy' || decision_policy === 'net_value',
      'unsupported decision policy');
  check(Number.isFinite(scope_change_magnitude) && scope_change_magnitude >= 0,
      'invalid configuration: scope_change_magnitude must be finite and nonnegative');
  check(Number.isFinite(confidence_decay) && confidence_decay >= 0,
      'invalid configuration: confidence_decay must be finite and nonnegative');
  check(Number.isFinite(R) && R > 0,
      'invalid configuration: R must be finite and positive');
  check(Number.isFinite(kB) && kB > 0,
      'invalid configuration: kB must be finite and positive');
  check(Number.isFinite(kR) && kR > 0,
      'invalid configuration: kR must be finite and positive');
  check(Number.isFinite(thetaI) && thetaI > 0,
      'invalid configuration: thetaI must be finite and positive');
  check(Number.isFinite(thetaF) && thetaF > 0,
      'invalid configuration: thetaF must be finite and positive');
  check(Number.isFinite(CG) && CG > 0 && CG < 1,
      'invalid configuration: CG must be between 0 and 1, exclusive');
  check(Number.isFinite(build_variability) && build_variability >= 0 && build_variability < 1,
      'invalid configuration: build_variability must be at least 0 and below 1');
  check(Number.isFinite(requirements_complexity) &&
      requirements_complexity >= 0 && requirements_complexity <= 1,
      'invalid complexity: requirements_complexity must be between 0 and 1');
  check(Number.isFinite(code_complexity) && code_complexity >= 0 && code_complexity <= 1,
      'invalid complexity: code_complexity must be between 0 and 1');
}
