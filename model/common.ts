export function check(condition: boolean, message = 'invariant failed'): void {
  if (!condition) {
    throw Error(message);
  }
}

export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** Select the highest scalar value, retaining the first item on a tie. */
export function bestBy<T>(
  items: readonly T[],
  value: (item: T) => number,
): T | undefined {
  let selected: T | undefined;
  let highest = -Infinity;
  for (const item of items) {
    const score = value(item);
    if (score > highest) {
      selected = item;
      highest = score;
    }
  }
  return selected;
}
