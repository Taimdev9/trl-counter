import { getChannel, searchChannels } from './youtube';
import type { Channel } from '../shared/types';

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
        phase: 3,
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

      if (url.pathname === '/api/channel') {
        const channelId = url.searchParams.get('id')?.trim() || '';

        if (!channelId || channelId.length > 100) {
          return json({
            error: 'INVALID_CHANNEL_ID',
            message: 'A valid channel ID is required',
          }, 400);
        }

        const cacheKey = `channel:${channelId}`;
        const cached = await env.CACHE.get(cacheKey);

        if (cached) {
          return json({
            data: JSON.parse(cached),
            cached: true,
          });
        }

        const channel = await getChannel(channelId, env);

        if (!channel) {
          return json({
            error: 'CHANNEL_NOT_FOUND',
            message: 'Channel was not found',
          }, 404);
        }

        // Save only freshly fetched YouTube data.
        await saveChannel(channel, env);

        await env.CACHE.put(
          cacheKey,
          JSON.stringify(channel),
          { expirationTtl: 1800 },
        );

        return json({
          data: channel,
          cached: false,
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
