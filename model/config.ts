import {check} from './common/utils.js';
import {Channel} from './common/types.js';
import {channelRecord, isExisting} from './common/channels.js';
import {hasFixedScope} from './legacy-config.js';
import type {Config} from './legacy-config.js';
import type {ProjectConfig} from './project.js';
import type {ImplementationConfig, ResolutionConfig} from './alignment-needs/index.js';
import type {
  CodeReviewConfig,
  ConfidenceConfig,
  DetectionConfig,
  DetectionScheduleConfig,
} from './detection/index.js';
import type {ReleaseConfig} from './release/index.js';

export {config, defaults, hasFixedScope} from './legacy-config.js';
export type {Config, Policy, ExaminationTrigger, ExaminationPolicyState} from './legacy-config.js';

/** Immutable settings grouped by the domain that consumes them. */
export interface ModelConfiguration {
  readonly project: ProjectConfig;
  readonly implementation: ImplementationConfig;
  readonly confidence: ConfidenceConfig;
  readonly detection: DetectionConfig;
  readonly resolution: ResolutionConfig;
  readonly codeReview: CodeReviewConfig;
  readonly release: ReleaseConfig;
}

/** The confidence decay parameter is referenced to a ten-person team. */
export function effectiveConfidenceDecay(
  {confidence_decay, R}: Pick<Config, 'confidence_decay' | 'R'>,
): number {
  return confidence_decay * R / 10;
}

/** Translate the saved configuration once, before it enters the model. */
export function resolveConfiguration({
  T0, I0, initial_understood_scope, R, world_model,
  kB, build_variability, requirements_complexity, code_complexity,
  CI0, CF0, density, confidence_decay, action_dependent_decay, risk_transfer_on_build,
  fR, kR, thetaR, scope_change_magnitude,
  reviewRequired, fDB, kDB, tDB, betaB,
  thetaIW, thetaI, thetaFW, thetaF, thetaIH, thetaFH,
  channels: channelSettings, examination_trigger, examination_interval,
  fDI, fDF, fD, kDI, kDF, kD, incidentalScale, release_rule, CG, decision_policy,
}: Config): ModelConfiguration {
  const project = {
    actualScope: T0,
    initialAcceptedWork: I0,
    initialUnderstoodScope: initial_understood_scope,
    fixedScope: hasFixedScope({world_model}),
    capacity: R,
  };
  const implementation = {
    buildingRate: kB,
    buildVariability: build_variability,
    requirementsComplexity: requirements_complexity,
    codeComplexity: code_complexity,
  };
  const confidence = {
    initialExistingConfidence: CI0,
    initialFutureConfidence: CF0,
    dailyDecay: effectiveConfidenceDecay({confidence_decay, R}),
    density,
    actionDependentDecay: action_dependent_decay ?? false,
    riskTransferOnBuild: risk_transfer_on_build ?? false,
  };
  const resolution = {
    setupCost: fR,
    resolutionRate: kR,
    priority: thetaR,
    scopeChangeMagnitude: scope_change_magnitude,
    buildingRate: implementation.buildingRate,
  };
  const codeReview = {
    required: reviewRequired ?? false,
    minimumCost: fDB ?? 0.25,
    discoveryRate: kDB ?? 5,
    latency: tDB ?? 0,
    capacity: project.capacity,
    buildingRate: implementation.buildingRate,
    codeComplexity: implementation.codeComplexity,
    feedbackProbability: betaB,
  };
  const priorities = {
    [Channel.ExistingWhat]: thetaIW ?? thetaI,
    [Channel.FutureWhat]: thetaFW ?? thetaF,
    [Channel.ExistingHow]: thetaIH ?? thetaI,
    [Channel.FutureHow]: thetaFH ?? thetaF,
  };
  // The saved format omits code review from its four-element settings array.
  const [existingWhat, futureWhat, existingHow, futureHow] = channelSettings ?? [];
  const settings = {
    [Channel.ExistingWhat]: existingWhat,
    [Channel.FutureWhat]: futureWhat,
    [Channel.ExistingHow]: existingHow,
    [Channel.FutureHow]: futureHow,
  };
  const schedule: DetectionScheduleConfig = {
    trigger: examination_trigger ?? 'economic',
    interval: examination_interval,
  };
  const channels = channelRecord(channel => {
    const existing = isExisting(channel);
    const what = channel === Channel.ExistingWhat || channel === Channel.FutureWhat;
    return {
      schedule,
      setupCost: settings[channel]?.cost
          ?? (existing ? fDI : fDF) ?? fD,
      effectiveness: settings[channel]?.rate
          ?? (existing ? kDI : kDF) ?? kD,
      priority: priorities[channel] ?? 1,
      // Preserve the current model: only future-what identifies implementation.
      implementationDiscoveryWeight: channel === Channel.FutureWhat ? 1 : 0,
      questionComplexity: what
          ? implementation.requirementsComplexity : implementation.codeComplexity,
      initialConfidence: existing
          ? confidence.initialExistingConfidence : confidence.initialFutureConfidence,
      dailyDecay: confidence.dailyDecay,
      density: confidence.density,
      capacity: project.capacity,
      incidentalRate: kDB,
      incidentalScale: incidentalScale ?? 1,
      riskTransfersOnBuild: confidence.riskTransferOnBuild,
      reviewRequired: codeReview.required,
      reviewOpportunitiesPerWork: codeReview.feedbackProbability,
      buildingRate: implementation.buildingRate,
    };
  });
  return {
    project,
    implementation,
    confidence,
    detection: {channels},
    resolution,
    codeReview,
    release: {
      strict: release_rule === 'strict',
      confidenceTarget: CG,
      legacyDecision: decision_policy === 'legacy',
      buildingRate: implementation.buildingRate,
      resolutionPriority: resolution.priority,
    },
  };
}

/** Validate model inputs before constructing a simulation. */
export function validateConfiguration({
  world_model, decision_policy, scope_change_magnitude, confidence_decay,
  R, kB, kR, thetaI, thetaF, CG, build_variability,
  requirements_complexity, code_complexity,
}: Config): void {
  check(
      world_model === undefined || world_model === 'legacy' || hasFixedScope({world_model}),
      'invalid world model');
  check(
      decision_policy === 'legacy' || decision_policy === 'net_value',
      'unsupported decision policy');
  check(Number.isFinite(scope_change_magnitude) && scope_change_magnitude >= 0,
      'invalid configuration: scope_change_magnitude must be finite and nonnegative');
  check(Number.isFinite(confidence_decay) && confidence_decay >= 0,
      'invalid configuration: confidence_decay must be finite and nonnegative');
  check(Number.isSafeInteger(R) && R > 0,
      'invalid configuration: R must be a positive integer');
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
