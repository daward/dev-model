import type {ImplementationConfig, ResolutionConfig} from './types.js';
import type {ImplementationExecution, ChannelValues, DetectionChannel, NeedFactory, NeedFactoryContext, ReleaseRule} from '../common/types.js';
import {createImplementationFactory} from './implementation.js';
import {createQuestionFactory} from './question.js';
import type {QuestionExecution} from './question.js';

/** Construct complete needs using the model's discovery and sizing rules. */
export function createNeedFactory(
  {project: {initialAcceptedWork, actualScope, fixedScope}, implementation: implementationConfig, resolution}: {
    readonly project: {
      readonly initialAcceptedWork: number;
      readonly actualScope: number;
      readonly fixedScope: boolean;
    };
    readonly implementation: ImplementationConfig;
    readonly resolution: ResolutionConfig;
  },
  seed: number,
  {
    nextImplementationIndex: readImplementationIndex, resolutionContext,
    implementationExecution, releasePolicy, channels, questionExecution,
  }: NeedFactoryContext & {
    releasePolicy: ReleaseRule;
    channels: Readonly<ChannelValues<DetectionChannel>>;
    questionExecution?: QuestionExecution;
    implementationExecution?: ImplementationExecution;
  },
): NeedFactory {
  const nextImplementationIndex = readImplementationIndex ?? (() => 0);
  const readContext = resolutionContext ?? (() => ({
    exposedWork: initialAcceptedWork, understoodScope: actualScope,
  }));
  const implementation = createImplementationFactory(
      implementationConfig, seed, {nextImplementationIndex, readContext,
        execution: implementationExecution});
  const questions = createQuestionFactory(
      resolution, implementation.planImplementation, {
        readContext, fixedScope, releasePolicy, channels,
        execution: questionExecution,
      });

  return {
    ...questions,
    discoverImplementation: implementation.discoverImplementation,
    implementationNeeds: implementation.implementationNeeds,
    restoreImplementation: implementation.restoreImplementation,
  };
}
