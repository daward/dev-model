import type {Mark} from './config.js';

export type Candidate = {
    kind: 'review' | 'resolve';
    j: number;
    x: number;
    item?: Mark;
    net: number;
    benefit: number;
    cost: number;
};
