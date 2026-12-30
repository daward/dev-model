import type {ResearchCheckpoint, SimulationOptions, Snapshot} from './common/types.js';

/** Records observations when expenditure reaches requested thresholds. */
export class CheckpointRecorder {
  private readonly targets: readonly number[];
  private readonly recorded: ResearchCheckpoint[] = [];

  private readonly options: Pick<SimulationOptions, 'checkpoints' | 'onCheckpoint'>;
  private readonly capture: () => Omit<ResearchCheckpoint, 'checkpoint'>;
  private readonly snapshot: () => Snapshot;

  constructor(
    {
      options,
      capture,
      snapshot,
    }: {
      options: Pick<SimulationOptions, 'checkpoints' | 'onCheckpoint'>;
      capture: () => Omit<ResearchCheckpoint, 'checkpoint'>;
      snapshot: () => Snapshot;
    },
  ) {
    this.options = options;
    this.capture = capture;
    this.snapshot = snapshot;
    this.targets = options.checkpoints ?? [];
  }

  observe(expenditure: number): void {
    while (this.recorded.length < this.targets.length &&
        expenditure >= this.targets[this.recorded.length] - 1e-9) {
      const checkpoint: ResearchCheckpoint = {
        checkpoint: this.targets[this.recorded.length],
        ...this.capture(),
      };
      this.recorded.push(checkpoint);
      this.options.onCheckpoint?.({...checkpoint}, this.snapshot());
    }
  }

  get results(): ResearchCheckpoint[] | undefined {
    return this.targets.length ? this.recorded.slice() : undefined;
  }
}
