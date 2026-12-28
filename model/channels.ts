import {Channel} from './types.js';

export {Channel} from './types.js';
export const detectionChannels: Exclude<Channel, typeof Channel.CodeReview>[] = [
  Channel.ExistingWhat,
  Channel.FutureWhat,
  Channel.ExistingHow,
  Channel.FutureHow,
];
export const ids = detectionChannels;
export const isExisting = (channel: Channel) => channel === Channel.ExistingWhat
  || channel === Channel.ExistingHow
  || channel === Channel.CodeReview;
