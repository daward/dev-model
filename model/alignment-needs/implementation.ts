import type {Config} from '../config.js';
import {Channel} from '../channels.js';
import {Random, seedOf} from '../random.js';
import type {AlignmentNeed} from './alignment-need.js';
import type {Resolution} from './types.js';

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
    return Object.freeze(new Implementation(amount, configuration.kB));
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

/** Identified implementation work. Execution progress is owned by the queue. */
class Implementation implements AlignmentNeed {
  readonly kind = 'implementation';
  readonly channel = Channel.FutureWhat;
  readonly #amount: number;
  readonly #cost: number;

  constructor(amount: number, buildingRate: number) {
    this.#amount = amount;
    this.#cost = amount / buildingRate;
  }

  cost(): number {
    return this.#cost;
  }

  resolve(): Resolution {
    return {
      implementationAdded: this.#amount,
      implementationInvalidated: 0,
      scopeCorrection: 0,
      newNeeds: [],
    };
  }
}
