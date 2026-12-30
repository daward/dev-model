import type {ChannelValues} from '../common/types.js';

export type DetectionTrigger = 'economic' | 'progress' | 'time';

export interface ConfidenceConfig {
  readonly initialExistingConfidence: number | null;
  readonly initialFutureConfidence: number | null;
  readonly dailyDecay: number;
  readonly density: number;
  readonly actionDependentDecay: boolean;
  readonly riskTransferOnBuild: boolean;
}

export interface DetectionChannelConfig {
  readonly schedule?: DetectionScheduleConfig;
  readonly setupCost: number;
  readonly effectiveness: number;
  readonly implementationDiscoveryWeight: number;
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

export interface DetectionScheduleConfig {
  readonly trigger: DetectionTrigger;
  readonly interval?: number;
}
