import {Channel, DiscoverySource} from './types.js';
import type {ChannelValues} from './types.js';

export function channelRecord<T>(create: (channel: Channel) => T): ChannelValues<T> {
  return {
    [Channel.ExistingWhat]: create(Channel.ExistingWhat),
    [Channel.FutureWhat]: create(Channel.FutureWhat),
    [Channel.ExistingHow]: create(Channel.ExistingHow),
    [Channel.FutureHow]: create(Channel.FutureHow),
  };
}

export function isExisting(channel: Channel): boolean {
  return channel === Channel.ExistingWhat ||
      channel === Channel.ExistingHow;
}

/** The detection channel associated with a discovery, independent of its mechanism. */
export function channelOf(source: DiscoverySource): Channel {
  return source === DiscoverySource.Feedback ? Channel.ExistingHow : source;
}
