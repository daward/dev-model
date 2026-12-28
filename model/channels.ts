/** Stable channel indices used by saved configurations, snapshots and results. */
export const Channel = {
  ExistingWhat: 0,
  FutureWhat: 1,
  CodeReview: 2,
  ExistingHow: 3,
  FutureHow: 4,
} as const;
export const detectionChannels: number[] = [
  Channel.ExistingWhat,
  Channel.FutureWhat,
  Channel.ExistingHow,
  Channel.FutureHow,
];
export const ids = detectionChannels;
export const isExisting = (channel: number) => channel === Channel.ExistingWhat
  || channel === Channel.ExistingHow
  || channel === Channel.CodeReview;
