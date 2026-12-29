import type {ImplementationConfig, ResolutionConfig} from './types.js';
import type {ImplementationExecution, ChannelValues, DetectionChannel, NeedFactory, NeedFactoryContext, ReleaseRule} from '../common/types.js';
import {createImplementationFactory} from './implementation.js';
import {createQuestionFactory} from './question.js';
import type {QuestionExecution} from './question.js';

/** Construct complete needs using the model's discovery and sizing rules. */
export function createNeedFactory(
  configuration: {
    readonly project: {
      readonly initialAcceptedWork: number;
      readonly actualScope: number;
      readonly fixedScope: boolean;
    };
    readonly implementation: ImplementationConfig;
    readonly resolution: ResolutionConfig;
  },
  seed: number,
  project: NeedFactoryContext & {
    releasePolicy: ReleaseRule;
    channels: Readonly<ChannelValues<DetectionChannel>>;
    questionExecution?: QuestionExecution;
    implementationExecution?: ImplementationExecution;
  },
): NeedFactory {
  const nextImplementationIndex = project.nextImplementationIndex ?? (() => 0);
  const readContext = project.resolutionContext ?? (() => ({
    exposedWork: configuration.project.initialAcceptedWork, understoodScope: configuration.project.actualScope,
  }));
  const implementation = createImplementationFactory(
      configuration.implementation, seed, {nextImplementationIndex, readContext,
        execution: project.implementationExecution});
  const questions = createQuestionFactory(
      configuration.resolution, implementation.planImplementation, {
        readContext, fixedScope: configuration.project.fixedScope, releasePolicy: project.releasePolicy, channels: project.channels,
        execution: project.questionExecution,
      });

  return {
    ...questions,
    discoverImplementation: implementation.discoverImplementation,
    implementationNeeds: implementation.implementationNeeds,
    restoreImplementation: implementation.restoreImplementation,
  };
}
