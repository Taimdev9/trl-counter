import { getChannel, searchChannels } from './youtube';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  CACHE: KVNamespace;
  YOUTUBE_API_KEY: string;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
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

    if (url.pathname.startsWith('/api/')) {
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

          if (!query) {
            return json({
              error: 'INVALID_QUERY',
              message: 'Search query is required',
            }, 400);
          }

          if (query.length > 100) {
            return json({
              error: 'INVALID_QUERY',
              message: 'Search query is too long',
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

          if (!channelId) {
            return json({
              error: 'INVALID_CHANNEL_ID',
              message: 'Channel ID is required',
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
    }

    return env.ASSETS.fetch(request);
  },
};
