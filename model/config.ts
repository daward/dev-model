export type ExaminationTrigger = 'economic' | 'progress' | 'time';
export interface ExaminationPolicyState {
  next: number;
  active: boolean;
  reviewed?: boolean;
}
export type Policy = 'legacy' | 'efficiency' | 'net_value' | 'exposure' | 'resolution_first' | 'consequence_first';
/** Legacy snapshot format; use AlignmentNeed for simulation calculations. */
export type Mark = [
  channel: number,
  resolutionWork: number,
  scopeCorrection: number,
  severity: number,
];

export interface AlignmentNeed {
  channel: number;
  resolutionWork: number;
  scopeCorrection: number;
  severity: number;
}

export function needFromMark(
  [channel, resolutionWork, scopeCorrection, severity]: Mark,
): AlignmentNeed {
  return {channel, resolutionWork, scopeCorrection, severity};
}

export function markFromNeed(need: AlignmentNeed): Mark {
  return [need.channel, need.resolutionWork, need.scopeCorrection, need.severity];
}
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
  decision_policy: Policy;
  /** Experimental scheduling of deliberate examination only. */
  examination_trigger?: ExaminationTrigger;
  /** Percent of current known scope (progress) or elapsed days (time). */
  examination_interval?: number;
  /** Experimental scalar realized scope accounting; no pre-generated questions. */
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
