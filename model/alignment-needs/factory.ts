import type {Config} from '../config.js';
import {createImplementationFactory} from './implementation-need.js';
import {createQuestionFactory} from './question.js';
import type {NeedFactory} from './types.js';

/** Construct complete needs using the model's discovery and sizing rules. */
export function createNeedFactory(
  configuration: Config,
  seed: number,
  nextImplementationIndex: () => number = () => 0,
): NeedFactory {
  const implementation = createImplementationFactory(
    configuration, seed, nextImplementationIndex);
  const questions = createQuestionFactory(
    configuration, implementation.planImplementation);

  return {
    ...questions,
    discoverImplementation: implementation.discoverImplementation,
    implementationNeeds: implementation.implementationNeeds,
  };
}
