import type {AlignmentNeed} from './alignment-needs/index.js';
export type Candidate = {
  kind: 'review' | 'resolve';
  channel: number;
  effort: number;
  item?: AlignmentNeed;
  net: number;
  benefit: number;
  cost: number;
};
