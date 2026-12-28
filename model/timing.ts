import type {QuestionNeed} from './alignment-need.js';
export type Candidate = {
  kind: 'review' | 'resolve';
  channel: number;
  effort: number;
  item?: QuestionNeed;
  net: number;
  benefit: number;
  cost: number;
};
