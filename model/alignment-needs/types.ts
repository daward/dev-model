export interface ImplementationConfig {
  readonly buildingRate: number;
  readonly buildVariability: number;
  readonly requirementsComplexity: number;
  readonly codeComplexity: number;
}

export interface ResolutionConfig {
  readonly setupCost: number;
  readonly resolutionRate: number;
  readonly priority: number;
  readonly scopeChangeMagnitude: number;
  readonly buildingRate: number;
}

export interface QuestionConfig {
  readonly project: {
    readonly actualScope: number;
    readonly fixedScope: boolean;
  };
  readonly resolution: ResolutionConfig;
}
