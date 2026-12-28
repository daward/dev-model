import type {Investment} from '../investment/index.js';
import type {Resolution, ResolutionContext} from './types.js';

/** A discovered piece of work, whether implementation or a question. */
export interface AlignmentNeed extends Investment {
  readonly kind: 'implementation' | 'question';
  readonly channel: number;
  cost(): number;
  resolve(context: ResolutionContext): Resolution;
}
