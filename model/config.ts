

export type ExaminationTrigger = 'economic' | 'progress' | 'time';
export interface ExaminationPolicyState { next: number; active: boolean; reviewed?: boolean; }
export type Policy = 'legacy' | 'efficiency' | 'net_value' | 'exposure' | 'resolution_first' | 'consequence_first';
export type Mark = [
    channel: number,
    cost: number, // complexity-scaled resolution work at discovery, not expenditure
    scope: number,
    invalidation: number,
    count?: number // expected number represented by an aggregate forecast need; actual needs omit it
];
export interface Config {
    /** Order: existing what, future what, existing how, future how. */
    channels?: { cost?:number; rate?:number }[];
    T0: number;
    R: number;
    tG: number | null;
    I0: number;
    /** Optional starting team estimate; T0 is the fixed true scope in fixed_scope mode. */
    initial_understood_scope?: number;
    CI0: number | null;
    CF0: number | null;
    CG: number;
    kB: number;
    /** Fraction of remaining uncertainty removed by one active person-day at reference scope/complexity. */
    kD: number;
    kDI?: number;
    kDF?: number;
    kR: number;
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
    fD: number;
    fDI?: number;
    fDF?: number;
    fR: number;
    confidence_decay: number;
    thetaI: number;
    thetaF: number;
    /** Optional per-channel sensitivities (inverse priority). Unset inherits thetaI/thetaF. */
    thetaIW?: number;
    thetaFW?: number;
    thetaIH?: number;
    thetaFH?: number;
    thetaR: number;
    density: number;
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
    build_variability: number;
    /** 0 is fully local; 1 can affect the whole relevant work. */
    requirements_complexity: number;
    code_complexity: number;
}
export const defaults: Config = { T0: 200, R: 10, tG: 30, I0: 0, CI0: null, CF0: null, CG: .9, kB: 1, kD: .25, kR: 1, betaB: .05, fD: 4, fR: .25, confidence_decay: .025, thetaI: 1, thetaF: 1, thetaR: .25, density: .025, scope_change_magnitude: 1, decision_policy: 'legacy', world_model: 'fixed_scope', action_dependent_decay: true, risk_transfer_on_build: true, release_rule: 'strict', build_variability: 0, requirements_complexity: .5, code_complexity: .5 };
export const config = (overrides: Partial<Config> = {}): Config => { const result={...defaults,...overrides}; delete (result as Record<string,unknown>).story_size; return result; };
