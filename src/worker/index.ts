import { getChannel, searchChannels } from './youtube';
import type { Channel, ChannelSnapshot } from '../shared/types';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  CACHE: KVNamespace;
  YOUTUBE_API_KEY: string;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function saveChannel(channel: Channel, env: Env): Promise<void> {
  const upsert = env.DB.prepare(`
    INSERT INTO channels (
      channel_id, title, handle, thumbnail_url, custom_url
    )
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(channel_id) DO UPDATE SET
      title = excluded.title,
      handle = excluded.handle,
      thumbnail_url = excluded.thumbnail_url,
      custom_url = excluded.custom_url,
      updated_at = CURRENT_TIMESTAMP
  `).bind(
    channel.channelId,
    channel.title,
    channel.handle,
    channel.thumbnailUrl,
    channel.customUrl,
  );

  const snapshot = env.DB.prepare(`
    INSERT INTO snapshots (
      channel_id,
      subscriber_count,
      view_count,
      video_count,
      snapshot_fetched_at
    )
    SELECT ?, ?, ?, ?, ?
    WHERE NOT EXISTS (
      SELECT 1 FROM snapshots
      WHERE channel_id = ?
      AND julianday(snapshot_fetched_at) >=
          julianday(?) - (6.0 / 24.0)
    )
  `).bind(
    channel.channelId,
    channel.subscriberCount,
    channel.viewCount,
    channel.videoCount,
    channel.fetchedAt,
    channel.channelId,
    channel.fetchedAt,
  );

  await env.DB.batch([upsert, snapshot]);
}

async function loadChannel(
  channelId: string,
  env: Env,
): Promise<{ channel: Channel | null; cached: boolean }> {
  const cacheKey = `channel:${channelId}`;
  const cached = await env.CACHE.get(cacheKey);

  if (cached) {
    return {
      channel: JSON.parse(cached) as Channel,
      cached: true,
    };
  }

  const channel = await getChannel(channelId, env);

  if (!channel) {
    return { channel: null, cached: false };
  }

  await saveChannel(channel, env);

  await env.CACHE.put(
    cacheKey,
    JSON.stringify(channel),
    { expirationTtl: 1800 },
  );

  return { channel, cached: false };
}

function errorResponse(error: unknown): Response {
  const message =
    error instanceof Error ? error.message : 'Internal server error';

  return json({
    error: 'API_ERROR',
    message,
  }, 500);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({
        status: 'ok',
        phase: 5,
        services: {
          database: Boolean(env.DB),
          cache: Boolean(env.CACHE),
          assets: Boolean(env.ASSETS),
          youtubeKey: Boolean(env.YOUTUBE_API_KEY),
        },
        timestamp: new Date().toISOString(),
      });
    }

    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== 'GET') {
      return json({
        error: 'METHOD_NOT_ALLOWED',
        message: 'Only GET requests are supported',
      }, 405);
    }

    if (!env.YOUTUBE_API_KEY) {
      return json({
        error: 'CONFIGURATION_ERROR',
        message: 'YouTube API key is not configured',
      }, 503);
    }

    try {
      // Search channels
      if (url.pathname === '/api/search') {
        const query = url.searchParams.get('q')?.trim() || '';

        if (!query || query.length > 100) {
          return json({
            error: 'INVALID_QUERY',
            message: 'Provide a search query of 1 to 100 characters',
          }, 400);
        }

        const cacheKey = `search:${query.toLowerCase()}`;
        const cached = await env.CACHE.get(cacheKey);

        if (cached) {
          return json({
            data: JSON.parse(cached),
            cached: true,
          });
        }

        const results = await searchChannels(query, env);

        await env.CACHE.put(
          cacheKey,
          JSON.stringify(results),
          { expirationTtl: 600 },
        );

        return json({
          data: results,
          cached: false,
        });
      }

      // Compare two channels
      if (url.pathname === '/api/compare') {
        const idA = url.searchParams.get('a')?.trim() || '';
        const idB = url.searchParams.get('b')?.trim() || '';

        if (!idA || !idB || idA.length > 100 || idB.length > 100) {
          return json({
            error: 'INVALID_CHANNEL_IDS',
            message: 'Two valid channel IDs are required',
          }, 400);
        }

        if (idA === idB) {
          return json({
            error: 'SAME_CHANNEL',
            message: 'Please provide two different channels',
          }, 400);
        }

        const [resultA, resultB] = await Promise.all([
          loadChannel(idA, env),
          loadChannel(idB, env),
        ]);

        if (!resultA.channel || !resultB.channel) {
          return json({
            error: 'CHANNEL_NOT_FOUND',
            message: 'One or both channels were not found',
          }, 404);
        }

        const channelA = resultA.channel;
        const channelB = resultB.channel;

        const subscriberA = channelA.subscriberCount;
        const subscriberB = channelB.subscriberCount;

        const subscriberDifference =
          subscriberA !== null && subscriberB !== null
            ? Math.abs(subscriberA - subscriberB)
            : null;

        const subscriberLeader =
          subscriberA === null || subscriberB === null
            ? null
            : subscriberA > subscriberB
              ? 'A'
              : subscriberB > subscriberA
                ? 'B'
                : 'tie';

        return json({
          data: {
            channelA,
            channelB,
            comparison: {
              subscriberDifference,
              viewDifference: Math.abs(
                channelA.viewCount - channelB.viewCount,
              ),
              videoDifference: Math.abs(
                channelA.videoCount - channelB.videoCount,
              ),
              subscriberLeader,
            },
          },
          cached: resultA.cached && resultB.cached,
        });
      }

      // Read channel history
      const historyMatch = url.pathname.match(
        /^\/api\/channel\/([^/]+)\/history$/,
      );

      if (historyMatch) {
        const channelId = decodeURIComponent(historyMatch[1]);

        if (!channelId || channelId.length > 100) {
          return json({
            error: 'INVALID_CHANNEL_ID',
            message: 'A valid channel ID is required',
          }, 400);
        }

        const range = url.searchParams.get('range') || '30d';

        const rangeDays: Record<string, number> = {
          '7d': 7,
          '30d': 30,
          '90d': 90,
          '365d': 365,
        };

        const days = rangeDays[range];

        if (!days) {
          return json({
            error: 'INVALID_RANGE',
            message: 'Supported ranges: 7d, 30d, 90d, 365d',
          }, 400);
        }

        const result = await env.DB.prepare(`
          SELECT
            subscriber_count AS subscriberCount,
            view_count AS viewCount,
            video_count AS videoCount,
            snapshot_fetched_at AS snapshotFetchedAt
          FROM snapshots
          WHERE channel_id = ?
            AND julianday(snapshot_fetched_at) >=
                julianday('now', ?)
          ORDER BY snapshot_fetched_at ASC
          LIMIT 2000
        `).bind(channelId, `-${days} days`).all<ChannelSnapshot>();

        return json({
          data: {
            channelId,
            range,
            snapshots: result.results || [],
          },
        });
      }

      // Get channel details
      if (url.pathname === '/api/channel') {
        const channelId = url.searchParams.get('id')?.trim() || '';

        if (!channelId || channelId.length > 100) {
          return json({
            error: 'INVALID_CHANNEL_ID',
            message: 'A valid channel ID is required',
          }, 400);
        }

        const result = await loadChannel(channelId, env);

        if (!result.channel) {
          return json({
            error: 'CHANNEL_NOT_FOUND',
            message: 'Channel was not found',
          }, 404);
        }

        return json({
          data: result.channel,
          cached: result.cached,
        });
      }

      return json({
        error: 'NOT_FOUND',
        message: 'API endpoint not found',
      }, 404);
    } catch (error) {
      return errorResponse(error);
    }
  },
};
