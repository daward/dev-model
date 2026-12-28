import type {Config} from '../config.js';
import {Channel} from '../channels.js';
import {Random, seedOf} from '../random.js';
import type {AlignmentNeed} from './alignment-need.js';

/** Creation and sizing of identified implementation work. */
export function createImplementationFactory(
  configuration: Config,
  seed: number,
  nextImplementationIndex: () => number,
) {
  // Illustrative implementation-need size, independent of examination streams.
  const meanImplementationSize = 3;

  function implementationExtent(index: number, remaining: number): number {
    const fraction = new Random(seedOf(seed, 1000033, index + 311)).random();
    return Math.min(
      Math.max(0, remaining),
      meanImplementationSize * (.5 + fraction),
    );
  }

  function implementation(amount: number): AlignmentNeed {
    const cost = amount / configuration.kB;
    return Object.freeze({
      kind: 'implementation' as const,
      channel: Channel.FutureWhat,
      cost: () => cost,
      resolve: () => ({
        implementationAdded: amount,
        implementationInvalidated: 0,
        scopeCorrection: 0,
        newNeeds: [],
      }),
    });
  }

  function split(work: number, index: number): AlignmentNeed[] {
    const needs: AlignmentNeed[] = [];
    let remaining = work;
    while (remaining > 1e-9) {
      const extent = implementationExtent(index + needs.length, remaining);
      needs.push(implementation(extent));
      remaining -= extent;
    }
    return needs;
  }

  return {
    discoverImplementation(availableWork: number, probability: number, rng: Random) {
      const needs: AlignmentNeed[] = [];
      const opportunities = Math.ceil(availableWork / meanImplementationSize);
      const index = nextImplementationIndex();
      let remaining = availableWork;
      for (let i = 0; i < opportunities; i++) {
        if (rng.random() >= probability) {
          continue;
        }
        if (remaining <= 1e-9) {
          break;
        }
        const extent = implementationExtent(index + needs.length, remaining);
        needs.push(implementation(extent));
        remaining -= extent;
      }
      return needs;
    },
    planImplementation(work: number) {
      const index = nextImplementationIndex();
      return () => split(work, index);
    },
    implementationNeeds(work: number) {
      return split(work, nextImplementationIndex());
    },
  };
}

