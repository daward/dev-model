import type {AlignmentNeed} from '../types.js';

/**
 * Capture the implementation sizing index now; create the needs only when
 * the resolution is applied.
 */
export type ImplementationPlanner = (work: number) => () => AlignmentNeed[];
