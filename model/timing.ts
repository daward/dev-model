import type {AlignmentNeed} from './alignment-need.js';
export type Candidate = {
  kind: 'review' | 'resolve';
  channel: number;
  effort: number;
  item?: AlignmentNeed;
  net: number;
  benefit: number;
  cost: number;
};
