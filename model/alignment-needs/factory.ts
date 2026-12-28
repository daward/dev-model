import type {Config} from '../config.js';
import {createImplementationFactory} from './implementation.js';
import {createQuestionFactory} from './question.js';
import type {NeedFactory, ResolutionContext} from './types.js';

/** Construct complete needs using the model's discovery and sizing rules. */
export function createNeedFactory(
  configuration: Config,
  seed: number,
  project: {
    nextImplementationIndex(): number;
    resolutionContext(): ResolutionContext;
  } = {
    nextImplementationIndex: () => 0,
    resolutionContext: () => ({
      exposedWork: configuration.I0, understoodScope: configuration.T0,
    }),
  },
): NeedFactory {
  const implementation = createImplementationFactory(
      configuration, seed, project.nextImplementationIndex);
  const questions = createQuestionFactory(
      configuration, implementation.planImplementation, project.resolutionContext);

  return {
    ...questions,
    discoverImplementation: implementation.discoverImplementation,
    implementationNeeds: implementation.implementationNeeds,
  };
}
