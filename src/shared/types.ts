// Shared API types between the client and Cloudflare Worker.

export interface Channel {
  channelId: string;
  title: string;
  handle: string | null;
  thumbnailUrl: string | null;
  customUrl: string | null;
  subscriberCount: number | null;
  viewCount: number;
  videoCount: number;
  fetchedAt: string;
}

export interface ChannelSearchResult {
  channelId: string;
  title: string;
  handle: string | null;
  thumbnailUrl: string | null;
}

export interface ChannelSnapshot {
  subscriberCount: number | null;
  viewCount: number;
  videoCount: number;
  snapshotFetchedAt: string;
}

export interface ChannelHistory {
  channelId: string;
  range: string;
  snapshots: ChannelSnapshot[];
}

export interface ChannelComparison {
  channelA: Channel;
  channelB: Channel;
}

export interface ApiError {
  error: string;
  message: string;
}

export interface ApiResponse<T> {
  data?: T;
  error?: ApiError;
}
