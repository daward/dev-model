import type {ChannelValues} from '../types.js';

export type DetectionTrigger = 'economic' | 'progress' | 'time';

export interface ProjectConfig {
  readonly actualScope: number;
  readonly initialAcceptedWork: number;
  readonly initialUnderstoodScope?: number;
  readonly fixedScope: boolean;
  readonly capacity: number;
}

export interface ImplementationConfig {
  readonly buildingRate: number;
  readonly buildVariability: number;
  readonly requirementsComplexity: number;
  readonly codeComplexity: number;
}

export interface ConfidenceConfig {
  readonly initialExistingConfidence: number | null;
  readonly initialFutureConfidence: number | null;
  readonly dailyDecay: number;
  readonly density: number;
  readonly actionDependentDecay: boolean;
  readonly riskTransferOnBuild: boolean;
}

/** Resolved settings needed by a single channel, including its economic inputs. */
export interface DetectionChannelConfig {
  readonly setupCost: number;
  readonly effectiveness: number;
  readonly priority: number;
  readonly questionComplexity: number;
  readonly initialConfidence: number | null;
  readonly dailyDecay: number;
  readonly density: number;
  readonly capacity: number;
  readonly incidentalRate?: number;
  readonly incidentalScale: number;
  readonly riskTransfersOnBuild: boolean;
  readonly reviewRequired: boolean;
  readonly reviewOpportunitiesPerWork: number;
  readonly buildingRate: number;
}

export interface DetectionConfig {
  readonly channels: Readonly<ChannelValues<DetectionChannelConfig>>;
}

export interface ResolutionConfig {
  readonly setupCost: number;
  readonly resolutionRate: number;
  readonly priority: number;
  readonly scopeChangeMagnitude: number;
  readonly buildingRate: number;
}

export interface CodeReviewConfig {
  readonly required: boolean;
  readonly minimumCost: number;
  readonly discoveryRate: number;
  readonly latency: number;
  readonly capacity: number;
  readonly buildingRate: number;
  readonly codeComplexity: number;
  readonly feedbackProbability: number;
}

export interface ReleaseConfig {
  readonly strict: boolean;
  readonly confidenceTarget: number;
  readonly legacyDecision: boolean;
  readonly buildingRate: number;
  readonly resolutionPriority: number;
}

export interface DetectionPolicyConfig {
  readonly trigger: DetectionTrigger;
  readonly interval?: number;
}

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
