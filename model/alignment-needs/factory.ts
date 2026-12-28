import type {Config} from '../config.js';
import type {ImplementationExecution, ChannelValues, DetectionChannel, NeedFactory, NeedFactoryContext, ReleaseRule} from '../types.js';
import {createImplementationFactory} from './implementation.js';
import {createQuestionFactory} from './question.js';
import type {QuestionExecution} from './question.js';

/** Construct complete needs using the model's discovery and sizing rules. */
export function createNeedFactory(
  configuration: Config,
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
    exposedWork: configuration.I0, understoodScope: configuration.T0,
  }));
  const implementation = createImplementationFactory(
      configuration, seed, {nextImplementationIndex, readContext,
        execution: project.implementationExecution});
  const questions = createQuestionFactory(
      configuration, implementation.planImplementation, {
        readContext, releasePolicy: project.releasePolicy, channels: project.channels,
        execution: project.questionExecution,
      });

  return {
    ...questions,
    discoverImplementation: implementation.discoverImplementation,
    implementationNeeds: implementation.implementationNeeds,
    restoreImplementation: implementation.restoreImplementation,
  };
}
