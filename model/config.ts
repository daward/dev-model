import {check} from './common/utils.js';
import {Channel} from './common/types.js';
import {channelRecord, isExisting} from './common/channels.js';
import {hasFixedScope} from './legacy-config.js';
import type {Config} from './legacy-config.js';
import type {ProjectConfig} from './project.js';
import type {ImplementationConfig, ResolutionConfig} from './alignment-needs/index.js';
import {validateDetectionConfiguration, validateReviewConfiguration, feedbackAcquisitionRate, DEFAULT_FEEDBACK_EFFECTIVENESS} from './detection/index.js';
import type {
  CodeReviewConfig,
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
  readonly detection: DetectionConfig;
  readonly resolution: ResolutionConfig;
  readonly codeReview: CodeReviewConfig;
  readonly release: ReleaseConfig;
}

/** Exposure grows sublinearly with team size, normalized to ten people. */
export function effectiveConfidenceDecay(
  {confidence_decay, R}: Pick<Config, 'confidence_decay' | 'R'>,
): number {
  return confidence_decay * Math.sqrt(R / 10);
}

/** Translate the saved configuration once, before it enters the model. */
export function resolveConfiguration(configuration: Config): ModelConfiguration {
  validateConfiguration(configuration);
  const {
    T0, I0, initial_understood_scope, R, world_model,
    kB, build_variability, requirements_complexity, code_complexity,
    CI0, CF0, density, confidence_decay, action_dependent_decay, risk_transfer_on_build,
    fR, kR, thetaR, scope_change_magnitude,
    reviewRequired, fDB, kDB, tDB, betaB,
    thetaIW, thetaI, thetaFW, thetaF, thetaIH, thetaFH,
    channels: channelSettings, examination_trigger, examination_interval,
    fDI, fDF, fD, kDI, kDF, kD, incidentalScale, release_rule, CG, decision_policy,
  } = configuration;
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
  const dailyDecay = effectiveConfidenceDecay({confidence_decay, R});
  const resolution = {
    capacity: R,
    setupCost: fR,
    resolutionRate: kR,
    priority: thetaR,
    scopeChangeMagnitude: scope_change_magnitude,
    buildingRate: implementation.buildingRate,
  };
  const codeReview = {
    required: reviewRequired ?? false,
    minimumCost: fDB ?? 0.25,
    discoveryRate: feedbackAcquisitionRate(kDB ?? DEFAULT_FEEDBACK_EFFECTIVENESS),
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
  const schedule: DetectionScheduleConfig = Object.freeze({
    trigger: examination_trigger ?? 'economic',
    interval: examination_interval,
  });
  const channels = channelRecord(channel => {
    const existing = isExisting(channel);
    const what = channel === Channel.ExistingWhat || channel === Channel.FutureWhat;
    return Object.freeze({
      schedule,
      duration: settings[channel]?.cost
          ?? (existing ? fDI : fDF) ?? fD,
      effectiveness: settings[channel]?.rate
          ?? (existing ? kDI : kDF) ?? kD,
      priority: priorities[channel] ?? 1,
      // Preserve the current model: only future-what identifies implementation.
      implementationDiscoveryWeight: channel === Channel.FutureWhat ? 1 : 0,
      questionComplexity: what
          ? implementation.requirementsComplexity : implementation.codeComplexity,
      initialConfidence: existing ? CI0 : CF0,
      dailyDecay,
      density,
      capacity: project.capacity,
      incidentalRate: kDB === undefined ? undefined : feedbackAcquisitionRate(kDB),
      incidentalScale: incidentalScale ?? 1,
      riskTransfersOnBuild: risk_transfer_on_build ?? false,
      actionDependentDecay: channel === Channel.ExistingWhat && (action_dependent_decay ?? false),
      reviewRequired: codeReview.required,
      reviewOpportunitiesPerWork: codeReview.feedbackProbability,
      buildingRate: implementation.buildingRate,
    });
  });
  const detection = Object.freeze({channels: Object.freeze(channels)});
  validateDetectionConfiguration(detection);
  validateReviewConfiguration(codeReview);
  return Object.freeze({
    project: Object.freeze(project),
    implementation: Object.freeze(implementation),
    detection,
    resolution: Object.freeze(resolution),
    codeReview: Object.freeze(codeReview),
    release: Object.freeze({
      strict: release_rule === 'strict',
      confidenceTarget: CG,
      legacyDecision: decision_policy === 'legacy',
      buildingRate: implementation.buildingRate,
      resolutionPriority: resolution.priority,
    }),
  });
}

/** Validate model inputs before constructing a simulation. */
export function validateConfiguration({
  world_model, decision_policy, scope_change_magnitude, confidence_decay,
  R, kB, kR, thetaI, thetaF, CG, build_variability,
  requirements_complexity, code_complexity, T0, I0, initial_understood_scope, tG,
  CI0, CF0, density, betaB, fR, thetaR, release_rule, incidentalScale,
  fDB, kDB, tDB, channels, fD, fDI, fDF, kD, kDI, kDF, thetaIW, thetaFW, thetaIH, thetaFH,
  reviewRequired, action_dependent_decay, risk_transfer_on_build, incidentalMode,
}: Config): void {
  const nonnegative = (value: number | undefined) =>
    value === undefined || Number.isFinite(value) && value >= 0;
  const positive = (value: number | undefined) =>
    value === undefined || Number.isFinite(value) && value > 0;
  const fraction = (value: number | undefined) =>
    value === undefined || Number.isFinite(value) && value >= 0 && value <= 1;
  const confidence = (value: number | null) =>
    value === null || Number.isFinite(value) && value > 0 && value <= 1;
  const effectiveness = (value: number | undefined) =>
    value === undefined || Number.isFinite(value) && value > 0 && value < 1;
  check(release_rule === 'strict' || release_rule === 'permissive', 'invalid release rule');
  check(Number.isFinite(T0) && T0 >= 0 && Number.isFinite(I0) && I0 >= 0 && nonnegative(initial_understood_scope), 'invalid scope');
  check(tG === null || Number.isFinite(tG) && tG > 0, 'invalid target delivery time');
  check(hasFixedScope({world_model})
      ? initial_understood_scope === undefined || initial_understood_scope >= I0
      : I0 <= T0, 'initial accepted work exceeds understood scope');
  check(confidence(CI0) && confidence(CF0), 'invalid initial confidence');
  check(Number.isFinite(density) && density >= 0 && Number.isFinite(fR) && fR >= 0 && Number.isFinite(thetaR) && thetaR > 0, 'invalid resolution or density settings');
  check(Number.isFinite(betaB) && fraction(betaB) && nonnegative(incidentalScale), 'invalid feedback settings');
  check(nonnegative(fDB) && nonnegative(tDB), 'invalid review settings');
  check(kDB === undefined || Number.isFinite(kDB) && kDB >= 0 && kDB < 1,
      'feedback effectiveness must be in [0, 1)');
  check([reviewRequired, action_dependent_decay, risk_transfer_on_build].every(
      value => value === undefined || typeof value === 'boolean'), 'invalid boolean configuration');
  check(incidentalMode === undefined || incidentalMode === 'either' || incidentalMode === 'existing',
      'invalid incidental mode');
  check([thetaIW, thetaFW, thetaIH, thetaFH].every(positive), 'invalid channel priority');
  check(Number.isFinite(fD) && [fD, fDI, fDF].every(positive), 'invalid detection duration');
  check(Number.isFinite(kD) && [kD, kDI, kDF].every(effectiveness), 'invalid detection effectiveness');
  // A dense partial prefix is supported for historical configurations; omitted
  // trailing channels inherit global settings. Holes/nulls are ambiguous.
  check(channels === undefined || Array.isArray(channels) && channels.length <= 4 &&
      Array.from(channels).every(channel => channel !== null &&
          typeof channel === 'object' &&
          (Object.getPrototypeOf(channel) === Object.prototype || Object.getPrototypeOf(channel) === null) &&
          Object.keys(channel).every(key => key === 'cost' || key === 'rate') &&
          positive(channel.cost) && effectiveness(channel.rate)),
      'invalid channel settings');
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
