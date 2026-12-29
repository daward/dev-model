import {Channel, detectionChannels} from '../common/types.js';
import {channelRecord} from '../common/channels.js';
import type {NeedFactory} from '../common/types.js';
import type {CodeReview} from './code-review.js';
import type {DetectionExecution} from './detection.js';
import type {DetectionPolicy} from './policy.js';
import {planReleaseDetection} from './acceptance.js';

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
  ) {}

  investments() {
    const {confidence} = this.execution;
    const context = () => ({
      project: this.execution.state.resolutionContext(),
      needs: this.project.needs,
      codeReview: this.project.acceptance,
    });
    const state = this.execution.state;
    const requiresDiscovery = () => state.remainingWork > 1e-9 && state.identifiedWork <= 1e-9;
    const implementationDiscovery = confidence.channel(Channel.FutureWhat).implementationDiscovery(
        () => state.resolutionContext(), this.execution,
        this.policy.implementationDiscoveryOpportunity(requiresDiscovery));
    const opportunities = detectionChannels.map(channel =>
      confidence.channel(channel).investment(
          context, this.execution, this.policy.opportunity(requiresDiscovery)));
    return [...opportunities, ...(implementationDiscovery ? [implementationDiscovery] : [])];
  }

  releaseInvestments(target: number) {
    const {confidence} = this.execution;
    const plan = planReleaseDetection(channelRecord(id => ({
      channel: confidence.channel(id),
      scope: confidence.actualScope(id),
    })), target);
    return plan.map(({channel, activeEffort}) =>
      confidence.channel(channel).investmentForEffort(
          activeEffort, this.execution, {
            availability: () => 'optional',
            physicalEffort: true,
          }));
  }
}
