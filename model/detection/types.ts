import type {ChannelValues} from '../common/types.js';

export type DetectionTrigger = 'economic' | 'progress' | 'time';

export interface DetectionChannelConfig {
  readonly schedule: DetectionScheduleConfig;
  readonly duration: number;
  readonly effectiveness: number;
  readonly implementationDiscoveryWeight: number;
  readonly priority: number;
  readonly questionComplexity: number;
  readonly initialConfidence: number | null;
  readonly dailyDecay: number;
  /** Expected undiscovered questions per unit of confidence deficit. */
  readonly density: number;
  readonly capacity: number;
  /** Derived acquisition coefficient if explicit fractional feedback effectiveness was supplied. */
  readonly incidentalRate?: number;
  readonly incidentalScale: number;
  readonly riskTransfersOnBuild: boolean;
  readonly actionDependentDecay: boolean;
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
  /** Derived acquisition coefficient from fractional feedback effectiveness. */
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
