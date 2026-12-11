import type {
  Channel,
  ChannelSearchResult,
} from '../shared/types';

interface YouTubeEnv {
  YOUTUBE_API_KEY: string;
}

interface YouTubeApiError {
  error?: {
    message?: string;
  };
}

interface YouTubeChannelItem {
  id: string;
  snippet: {
    title: string;
    customUrl?: string;
    thumbnails?: {
      default?: { url: string };
      medium?: { url: string };
      high?: { url: string };
    };
  };
  statistics?: {
    subscriberCount?: string;
    viewCount?: string;
    videoCount?: string;
    hiddenSubscriberCount?: boolean;
  };
}

interface YouTubeSearchItem {
  id: {
    channelId?: string;
  };
  snippet: {
    title: string;
    channelId: string;
    customUrl?: string;
    thumbnails?: {
      default?: { url: string };
      medium?: { url: string };
      high?: { url: string };
    };
  };
}

interface YouTubeResponse<T> {
  items?: T[];
}

const API_BASE = 'https://www.googleapis.com/youtube/v3';

async function youtubeRequest<T>(
  endpoint: string,
  params: Record<string, string>,
  env: YouTubeEnv,
): Promise<T> {
  const url = new URL(`${API_BASE}/${endpoint}`);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  url.searchParams.set('key', env.YOUTUBE_API_KEY);

  const response = await fetch(url.toString());
  const result = await response.json() as T & YouTubeApiError;

  if (!response.ok) {
    throw new Error(
      result.error?.message || `YouTube API error: ${response.status}`,
    );
  }

  return result;
}

function getThumbnail(
  thumbnails?: YouTubeChannelItem['snippet']['thumbnails'],
): string | null {
  return (
    thumbnails?.high?.url ||
    thumbnails?.medium?.url ||
    thumbnails?.default?.url ||
    null
  );
}

export async function searchChannels(
  query: string,
  env: YouTubeEnv,
): Promise<ChannelSearchResult[]> {
  const cleanQuery = query.trim();

  if (!cleanQuery) {
    throw new Error('Search query is required');
  }

  const result = await youtubeRequest<
    YouTubeResponse<YouTubeSearchItem>
  >(
    'search',
    {
      part: 'snippet',
      type: 'channel',
      maxResults: '10',
      q: cleanQuery,
    },
    env,
  );

  return (result.items || [])
    .filter((item) => item.id.channelId || item.snippet.channelId)
    .map((item) => ({
      channelId: item.id.channelId || item.snippet.channelId,
      title: item.snippet.title,
      handle: item.snippet.customUrl || null,
      thumbnailUrl: getThumbnail(item.snippet.thumbnails),
    }));
}

export async function getChannel(
  channelId: string,
  env: YouTubeEnv,
): Promise<Channel | null> {
  if (!channelId.trim()) {
    throw new Error('Channel ID is required');
  }

  const result = await youtubeRequest<
    YouTubeResponse<YouTubeChannelItem>
  >(
    'channels',
    {
      part: 'snippet,statistics',
      id: channelId,
    },
    env,
  );

  const item = result.items?.[0];

  if (!item) {
    return null;
  }

  const statistics = item.statistics;

  return {
    channelId: item.id,
    title: item.snippet.title,
    handle: item.snippet.customUrl || null,
    thumbnailUrl: getThumbnail(item.snippet.thumbnails),
    customUrl: item.snippet.customUrl || null,
    subscriberCount:
      statistics?.hiddenSubscriberCount
        ? null
        : statistics?.subscriberCount
          ? Number(statistics.subscriberCount)
          : null,
    viewCount: Number(statistics?.viewCount || 0),
    videoCount: Number(statistics?.videoCount || 0),
    fetchedAt: new Date().toISOString(),
  };
}
