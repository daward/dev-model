export const check = (condition: boolean, msg = 'invariant failed') => {
    if (!condition) {
        throw Error(msg);
    }
};
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
function compare(a: number[], b: number[]) {
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
            return a[i] - b[i];
        }
    }
    return 0;
}
export function best<T>(items: T[], rank: (x: T) => number[]) {
    let b: T | undefined;
    for (const x of items)
        if (b === undefined || compare(rank(x), rank(b)) > 0) {
            b = x;
        }
    return b;
}
