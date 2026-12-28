import {Channel} from '../types.js';
import type {Config} from '../config.js';
import {Random, seedOf} from '../random.js';
import type {AlignmentNeed, NeedFactory, Resolution} from '../types.js';

/**
 * Capture the implementation sizing index now; create the needs only when
 * the resolution is applied.
 */
export type ImplementationPlanner = (work: number) => () => AlignmentNeed[];

interface ImplementationFactory extends Pick<
  NeedFactory, 'discoverImplementation' | 'implementationNeeds'
> {
  planImplementation: ImplementationPlanner;
}

/** Creation and sizing of identified implementation work. */
export function createImplementationFactory(
  configuration: Config,
  seed: number,
  nextImplementationIndex: () => number,
): ImplementationFactory {
  // Illustrative implementation-need size, independent of examination streams.
  const meanImplementationSize = 3;
  const remainingWorkTolerance = 1e-9;

  // Preserve the existing implementation sizing stream and its seeded results.
  const sizingSeedMultiplier = 1000033;
  const sizingSeedOffset = 311;

  function implementationExtent(index: number, remaining: number): number {
    const sizingSeed = seedOf(
        seed, sizingSeedMultiplier, index + sizingSeedOffset);
    const fraction = new Random(sizingSeed).random();
    return Math.min(
        Math.max(0, remaining),
        meanImplementationSize * (0.5 + fraction),
    );
  }

  function implementation(amount: number): AlignmentNeed {
    return Object.freeze(new Implementation(amount, configuration.kB));
  }

  function split(work: number, index: number): AlignmentNeed[] {
    const needs: AlignmentNeed[] = [];
    let remaining = work;
    while (remaining > remainingWorkTolerance) {
      const extent = implementationExtent(index + needs.length, remaining);
      needs.push(implementation(extent));
      remaining -= extent;
    }
    return needs;
  }

  return {
    discoverImplementation(
      availableWork: number,
      probability: number,
      rng: Random,
    ): AlignmentNeed[] {
      const needs: AlignmentNeed[] = [];
      const opportunities = Math.ceil(availableWork / meanImplementationSize);
      const index = nextImplementationIndex();
      let remaining = availableWork;
      for (let i = 0; i < opportunities; i++) {
        if (rng.random() >= probability) {
          continue;
        }
        if (remaining <= remainingWorkTolerance) {
          break;
        }
        const extent = implementationExtent(index + needs.length, remaining);
        needs.push(implementation(extent));
        remaining -= extent;
      }
      return needs;
    },
    planImplementation(work: number): () => AlignmentNeed[] {
      const index = nextImplementationIndex();
      return () => split(work, index);
    },
    implementationNeeds(work: number): AlignmentNeed[] {
      return split(work, nextImplementationIndex());
    },
  };
}

/** Identified implementation work. Execution progress is owned by the queue. */
class Implementation implements AlignmentNeed {
  readonly kind = 'implementation';
  readonly channel = Channel.FutureWhat;
  private readonly amount: number;
  private readonly buildingCost: number;

  constructor(amount: number, buildingRate: number) {
    this.amount = amount;
    this.buildingCost = amount / buildingRate;
  }

  cost(): number {
    return this.buildingCost;
  }

  economicValue(): number {
    // Required implementation is the baseline against which savings are measured.
    return 0;
  }

  resolve(): Resolution {
    return {
      implementationAdded: this.amount,
      implementationInvalidated: 0,
      scopeCorrection: 0,
      createNeeds: () => [],
    };
  }
}
