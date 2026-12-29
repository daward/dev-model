import {Channel, detectionChannels} from '../common/types.js';
import type {NeedFactory} from '../common/types.js';
import type {CodeReview} from './code-review.js';
import type {DetectionExecution} from './detection.js';
import type {DetectionPolicy} from './policy.js';

interface InvestmentSources {
  readonly needs: Pick<NeedFactory, 'estimateQuestion'>;
  readonly acceptance: Pick<CodeReview, 'discoveryProbability'>;
}

/** Offers detection investments; execution and selection belong to the investments and queue. */
export class DetectionFactory {
  constructor(
    private readonly execution: DetectionExecution,
    private readonly project: InvestmentSources,
    private readonly policy: DetectionPolicy,
    private readonly release: {confidenceTarget: number; readyForRelease(): boolean},
  ) {}

  investments() {
    const {confidence} = this.execution;
    const context = () => ({
      project: this.execution.state.resolutionContext(),
      needs: this.project.needs,
      codeReview: this.project.acceptance,
      confidence,
      confidenceTarget: this.release.confidenceTarget,
      requiredForRelease: this.release.readyForRelease(),
    });
    const state = this.execution.state;
    const requiresDiscovery = () => state.remainingWork > 1e-9 && state.identifiedWork <= 1e-9;
    const implementationDiscovery = confidence.channel(Channel.FutureWhat).implementationDiscovery(
        () => state.resolutionContext(), this.execution,
        this.policy.implementationDiscoveryOpportunity(requiresDiscovery));
    const opportunities = detectionChannels.map(channel =>
      confidence.channel(channel).investment(
          context, this.execution, this.policy.opportunity(requiresDiscovery, () => this.release.readyForRelease())));
    return [...opportunities, ...(implementationDiscovery ? [implementationDiscovery] : [])];
  }
}
