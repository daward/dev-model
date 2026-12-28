/** Public boundary of the alignment-need model. */
export type {AlignmentNeed} from './alignment-need.js';
export type {
  NeedFactory,
  QuestionSnapshot,
  Resolution,
  ResolutionContext,
} from './types.js';
export {createNeedFactory} from './factory.js';
export {snapshotQuestion} from './question.js';
export {questionStatistics} from './question-distribution.js';
