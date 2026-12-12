// Relay between the Downtime Tracker and the openFDA NDC API.
// The openFDA API key is stored as a Worker secret (FDA_API_KEY) and never
// reaches the browser or the repo.
//
// GET /health  -> { ok: true } (reachability check, no FDA call)
// GET /ndc?search=<openFDA search>&limit=<1-10>
//   Only the NDC endpoint is relayed, only `search` on package_ndc/product_ndc
//   is accepted, and only browsers on ALLOWED_ORIGINS may call it.

const FDA_URL = 'https://api.fda.gov/drug/ndc.json';
const CACHE_SECONDS = 60 * 60 * 24; // drug listings change slowly
const SEARCH_PATTERN = /^((packaging\.package_ndc|product_ndc):"[0-9-]{6,14}"\+?){1,6}$/;

function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin) ? origin : null;
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(status, body, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...(origin ? corsHeaders(origin) : {}) },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = allowedOrigin(request, env);

    if (!origin) return json(403, { error: { code: 'ORIGIN_NOT_ALLOWED' } }, null);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
    // Cheap reachability check for the app's connected/local status. No FDA call.
    if (request.method === 'GET' && url.pathname === '/health') {
      const res = json(200, { ok: true }, origin);
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    if (request.method !== 'GET' || url.pathname !== '/ndc') return json(404, { error: { code: 'NOT_FOUND' } }, origin);

    // URLSearchParams decodes + as a space; openFDA needs the + back for OR.
    const search = (url.searchParams.get('search') || '').replace(/ /g, '+');
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '10', 10) || 10, 1), 10);
    if (!SEARCH_PATTERN.test(search)) return json(400, { error: { code: 'BAD_SEARCH' } }, origin);

    // Per-client limit so a leaked relay URL can't burn the daily FDA quota quickly.
    if (env.LIMITER) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.LIMITER.limit({ key: ip });
      if (!success) return json(429, { error: { code: 'RATE_LIMITED' } }, origin);
    }

    // Cache by the search itself (not the key), so repeat lookups don't use quota.
    const cacheKey = new Request(`https://fda-cache.internal/ndc?search=${encodeURIComponent(search)}&limit=${limit}`);
    const cache = caches.default;
    let upstream = await cache.match(cacheKey);

    if (!upstream) {
      // openFDA uses a literal + for OR, so only quotes are percent-encoded.
      const q = search.replace(/"/g, '%22');
      const fdaUrl = `${FDA_URL}?api_key=${encodeURIComponent(env.FDA_API_KEY)}&search=${q}&limit=${limit}`;
      const res = await fetch(fdaUrl, { signal: AbortSignal.timeout(8000) });
      const body = await res.text();
      // Hide key problems from the browser; they're for the owner to fix.
      const status = res.status === 403 ? 502 : res.status;
      upstream = new Response(body, {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
      });
      if (status === 200 || status === 404) ctx.waitUntil(cache.put(cacheKey, upstream.clone()));
    }

    const out = new Response(upstream.body, upstream);
    for (const [k, v] of Object.entries(corsHeaders(origin))) out.headers.set(k, v);
    out.headers.set('Cache-Control', 'no-store');
    return out;
  },
};
