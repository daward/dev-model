/** An available use of effort and its expected economic benefit. */
export interface Investment {
  cost(): number;
  benefit(): number;
}

export {InvestmentPolicy} from './policy.js';
export type {InvestmentOption} from './policy.js';
