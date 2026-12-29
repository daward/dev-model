import {Channel} from './types.js';
import type {ChannelValues} from './types.js';

export function channelRecord<T>(create: (channel: Channel) => T): ChannelValues<T> {
  return {
    [Channel.ExistingWhat]: create(Channel.ExistingWhat),
    [Channel.FutureWhat]: create(Channel.FutureWhat),
    [Channel.CodeReview]: create(Channel.CodeReview),
    [Channel.ExistingHow]: create(Channel.ExistingHow),
    [Channel.FutureHow]: create(Channel.FutureHow),
  };
}

export function isExisting(channel: Channel): boolean {
  return channel === Channel.ExistingWhat ||
      channel === Channel.ExistingHow ||
      channel === Channel.CodeReview;
}
