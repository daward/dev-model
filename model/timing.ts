import type { Mark } from './config.js';
export type Candidate = {
    kind: 'review' | 'resolve';
    channel: number;
    effort: number;
    item?: Mark;
    net: number;
    benefit: number;
    cost: number;
};
