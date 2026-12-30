export interface ImplementationConfig {
  readonly buildingRate: number;
  readonly buildVariability: number;
  readonly requirementsComplexity: number;
  readonly codeComplexity: number;
}

export interface ResolutionConfig {
  readonly capacity: number;
  readonly setupCost: number;
  readonly resolutionRate: number;
  readonly priority: number;
  readonly scopeChangeMagnitude: number;
  readonly buildingRate: number;
}
