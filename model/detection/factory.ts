import {Channel, detectionChannels} from '../types.js';
import type {NeedFactory, ResolutionContext} from '../types.js';
import type {CodeReview} from './code-review.js';
import type {DetectionExecution} from './detection.js';
import type {DetectionPolicy} from './policy.js';
import {planReleaseDetection} from './acceptance.js';

interface InvestmentSources {
  context(): ResolutionContext;
  readonly needs: Pick<NeedFactory, 'estimateQuestion'>;
  readonly acceptance: Pick<CodeReview, 'discoveryProbability'>;
  requiresImplementationDiscovery(): boolean;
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
      project: this.project.context(),
      needs: this.project.needs,
      codeReview: this.project.acceptance,
    });
    const requiresDiscovery = () => this.project.requiresImplementationDiscovery();
    const implementationDiscovery = confidence.channel(Channel.FutureWhat).implementationDiscovery(
        () => this.project.context(), this.execution,
        this.policy.implementationDiscoveryOpportunity(requiresDiscovery));
    const opportunities = detectionChannels.map(channel =>
      confidence.channel(channel).investment(
          context, this.execution, this.policy.opportunity(requiresDiscovery)));
    return [...opportunities, ...(implementationDiscovery ? [implementationDiscovery] : [])];
  }

  forcedInvestment(channel: Channel, effort: number) {
    return this.execution.confidence.channel(channel).investmentForEffort(
        effort, this.execution, {
          availability: () => 'optional',
          afterExecution: () => this.policy.recordDetection(),
        });
  }

  releaseInvestments(target: number) {
    const {confidence} = this.execution;
    const plan = planReleaseDetection(confidence.questionChannels.map(({id}) => ({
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
