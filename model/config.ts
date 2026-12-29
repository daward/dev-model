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
  DetectionPolicyConfig,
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
  readonly detectionPolicy: DetectionPolicyConfig;
}

/** The confidence decay parameter is referenced to a ten-person team. */
export function effectiveConfidenceDecay(
  configuration: Pick<Config, 'confidence_decay' | 'R'>,
): number {
  return configuration.confidence_decay * configuration.R / 10;
}

/** Translate the saved configuration once, before it enters the model. */
export function resolveConfiguration(configuration: Config): ModelConfiguration {
  const project = {
    actualScope: configuration.T0,
    initialAcceptedWork: configuration.I0,
    initialUnderstoodScope: configuration.initial_understood_scope,
    fixedScope: hasFixedScope(configuration),
    capacity: configuration.R,
  };
  const implementation = {
    buildingRate: configuration.kB,
    buildVariability: configuration.build_variability,
    requirementsComplexity: configuration.requirements_complexity,
    codeComplexity: configuration.code_complexity,
  };
  const confidence = {
    initialExistingConfidence: configuration.CI0,
    initialFutureConfidence: configuration.CF0,
    dailyDecay: effectiveConfidenceDecay(configuration),
    density: configuration.density,
    actionDependentDecay: configuration.action_dependent_decay ?? false,
    riskTransferOnBuild: configuration.risk_transfer_on_build ?? false,
  };
  const resolution = {
    setupCost: configuration.fR,
    resolutionRate: configuration.kR,
    priority: configuration.thetaR,
    scopeChangeMagnitude: configuration.scope_change_magnitude,
    buildingRate: implementation.buildingRate,
  };
  const codeReview = {
    required: configuration.reviewRequired ?? false,
    minimumCost: configuration.fDB ?? 0.25,
    discoveryRate: configuration.kDB ?? 5,
    latency: configuration.tDB ?? 0,
    capacity: project.capacity,
    buildingRate: implementation.buildingRate,
    codeComplexity: implementation.codeComplexity,
    feedbackProbability: configuration.betaB,
  };
  const priorities = {
    [Channel.ExistingWhat]: configuration.thetaIW ?? configuration.thetaI,
    [Channel.FutureWhat]: configuration.thetaFW ?? configuration.thetaF,
    [Channel.CodeReview]: 1,
    [Channel.ExistingHow]: configuration.thetaIH ?? configuration.thetaI,
    [Channel.FutureHow]: configuration.thetaFH ?? configuration.thetaF,
  };
  // The saved format omits code review from its four-element settings array.
  const [existingWhat, futureWhat, existingHow, futureHow] = configuration.channels ?? [];
  const settings = {
    [Channel.ExistingWhat]: existingWhat,
    [Channel.FutureWhat]: futureWhat,
    [Channel.CodeReview]: undefined,
    [Channel.ExistingHow]: existingHow,
    [Channel.FutureHow]: futureHow,
  };
  const channels = channelRecord(channel => {
    const existing = isExisting(channel);
    const what = channel === Channel.ExistingWhat || channel === Channel.FutureWhat;
    return {
      setupCost: settings[channel]?.cost
          ?? (existing ? configuration.fDI : configuration.fDF) ?? configuration.fD,
      effectiveness: settings[channel]?.rate
          ?? (existing ? configuration.kDI : configuration.kDF) ?? configuration.kD,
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
      incidentalRate: configuration.kDB,
      incidentalScale: configuration.incidentalScale ?? 1,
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
      strict: configuration.release_rule === 'strict',
      confidenceTarget: configuration.CG,
      legacyDecision: configuration.decision_policy === 'legacy',
      buildingRate: implementation.buildingRate,
      resolutionPriority: resolution.priority,
    },
    detectionPolicy: {
      trigger: configuration.examination_trigger ?? 'economic',
      interval: configuration.examination_interval,
    },
  };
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
