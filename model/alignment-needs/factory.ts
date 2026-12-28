import type {Config} from '../config.js';
import type {DetectionChannel, NeedFactory, NeedFactoryContext, ReleaseRule} from '../types.js';
import {createImplementationFactory} from './implementation.js';
import {createQuestionFactory} from './question.js';

/** Construct complete needs using the model's discovery and sizing rules. */
export function createNeedFactory(
  configuration: Config,
  seed: number,
  project: NeedFactoryContext & {
    releasePolicy: ReleaseRule;
    channels: readonly DetectionChannel[];
  },
): NeedFactory {
  const nextImplementationIndex = project.nextImplementationIndex ?? (() => 0);
  const readContext = project.resolutionContext ?? (() => ({
    exposedWork: configuration.I0, understoodScope: configuration.T0,
  }));
  const implementation = createImplementationFactory(
      configuration, seed, {nextImplementationIndex, readContext});
  const questions = createQuestionFactory(
      configuration, implementation.planImplementation, {
        readContext, releasePolicy: project.releasePolicy, channels: project.channels,
      });

  return {
    ...questions,
    discoverImplementation: implementation.discoverImplementation,
    implementationNeeds: implementation.implementationNeeds,
    restoreImplementation: implementation.restoreImplementation,
  };
}
