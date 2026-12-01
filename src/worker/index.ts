interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  CACHE: KVNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({
        status: 'ok',
        phase: 2,
        services: {
          database: Boolean(env.DB),
          cache: Boolean(env.CACHE),
          assets: Boolean(env.ASSETS),
        },
        timestamp: new Date().toISOString(),
      });
    }

    return env.ASSETS.fetch(request);
  },
};
