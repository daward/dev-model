import type {Investment} from './types.js';

/** Select the greatest economic value without inspecting the investment. */
export function bestInvestment<T extends Investment>(
  investments: readonly T[],
): T | undefined {
  let selected: T | undefined;
  let highestValue = -Infinity;
  for (const investment of investments) {
    const value = investment.economicValue();
    if (value > highestValue) {
      selected = investment;
      highestValue = value;
    }
  }
  return selected;
}
