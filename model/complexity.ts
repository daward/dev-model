import type {Config} from './config.js';
import {Channel} from './channels.js';
import {check} from './common.js';

/** Sublinear complexity scaling, without an arbitrary reference project size. */
export function complexityAdjustedSize(size: number, complexity = 1): number {
  check(
    Number.isFinite(complexity) && complexity >= 0 && complexity <= 1,
    'invalid complexity'
  );
  return Math.pow(Math.max(1e-8, size), complexity);
}
/** Code-review and incidental questions are how questions. */
export function questionComplexity(
  configuration: Config,
  channel: number
): number {
  return channel === Channel.ExistingWhat || channel === Channel.FutureWhat
    ? configuration.requirements_complexity
    : configuration.code_complexity;
}
export interface NeedComplexity {
  requirements_complexity: number;
  code_complexity: number;
}
export function implementationComplexity(
  configuration: Config,
  amount: number,
  scope: number
): NeedComplexity {
  const share = scope > 0 ? Math.min(1, Math.max(0, amount / scope)) : 0;
  return {
    requirements_complexity: configuration.requirements_complexity * share,
    code_complexity: configuration.code_complexity * share
  };
}
