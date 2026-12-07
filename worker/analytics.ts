/**
 * The Usermaven proxy, shared by every PhonicScore site that sends its
 * statistics through its own domain. The visitor's browser then talks to the
 * site only: `Analytics` (components/Analytics.astro) with
 * `src="/um/lib.js" trackingHost="/um"` loads the script and sends its events
 * here, and the Worker passes them on.
 *
 *   GET  /um/lib.js              t.usermaven.com/lib.js, kept a day
 *   POST /um/api/v1/event        events.usermaven.com/api/v1/event
 *   POST /um/api/v1/s2s/event    events.usermaven.com/api/v1/s2s/event, the script's fallback path
 *
 * Any other path under /um/ answers 404. The two upstream hosts are fixed and
 * a redirect is never followed (a 3xx counts as a failed upstream), so the
 * proxy can't be used to reach anything else.
 *
 * Usermaven's cookieless mode counts visitors by a hash of IP address and
 * browser, so the visitor's IP goes along in X-Forwarded-For, and every event
 * asks Usermaven to shorten it before processing (ip_policy=strict) and to set
 * no cookie (cookie_policy=strict). The Worker writes those two itself,
 * whatever the browser asked for. Cookies from upstream are dropped: no answer
 * sets one. A browser that sends the Global Privacy Control signal
 * (Sec-GPC: 1) is not counted: its events end here with 204.
 *
 * Only events for the site's own workspace go on, and not without limit:
 *
 * - every `token` in the query is the site's key, and there is at least one;
 *   an `api_key` in the query is the site's key too (either name in any case);
 * - the upstream query is written by the Worker: the key and the two policies,
 *   nothing from the browser's query;
 * - the body is parsed as JSON (not JSON: 400). It is one event or a flat list
 *   of events (anything else: 403), at most MAX_EVENTS of them (more: 413),
 *   nested at most MAX_DEPTH deep (deeper: 403).
 *   Each event carries the site's key as its own `api_key`, and every field
 *   that names a workspace (`api_key`, `apiKey`, `write_key`, `token`), at any
 *   depth, names the site's (otherwise 403);
 * - what goes upstream is the body as checked, serialized again, so Usermaven
 *   reads exactly what was checked: a second `api_key` in one event can't name
 *   another workspace. For what the script sends, these are the same bytes;
 * - a body over 64 KB is refused (413) by its Content-Length and, whatever that
 *   says, by what is read;
 * - with a rate-limit binding (ANALYTICS_LIMIT in the env the site passes),
 *   event requests count per visitor address, an IPv6 address by its /64
 *   (worker/rate-limit.ts), and over the limit answer 429. Without the binding
 *   there is no limit.
 *
 * A refused event answers with its status and nothing goes upstream. What
 * comes back from Usermaven: for a 2xx its status and body as JSON; for a 4xx
 * its status without a body; for anything else (a 3xx, a 5xx, no answer) 502
 * without a body. Never a cookie, never one of Usermaven's own pages.
 *
 *   // worker/analytics.ts in a site
 *   import { createAnalyticsProxy } from '@phonicscore/astro-kit/worker/analytics.ts';
 *   export const { isAnalyticsPath, analytics } = createAnalyticsProxy({ key: 'UMxxxxxxxx' });
 *
 *   // worker/index.ts
 *   if (isAnalyticsPath(url.pathname)) return analytics(request, env);
 *
 * The key is the workspace key the site passes to `Analytics` as
 * `usermavenKey` (public: it is in every page). `headers` are the security
 * headers the Worker's own answers carry, since public/_headers reaches only
 * what ASSETS serves; the default is the kit's baseline set. Whatever
 * `headers` says, every answer also carries `X-Content-Type-Options: nosniff`
 * and a sandboxing Content-Security-Policy: nothing the proxy answers is a
 * page.
 *
 * Types are kept light so sites build without @cloudflare/workers-types.
 * test/analytics.test.mjs holds the proxy to all of the above.
 */
import { limitKey, type RateLimit } from './rate-limit.ts';

export interface AnalyticsProxyOptions {
  /** The site's Usermaven workspace key, the `usermavenKey` it passes to `Analytics`. */
  key: string;
  /**
   * Headers set on every answer the proxy builds (values already there are replaced).
   * Default: the kit's baseline security headers, as in its `_headers`. A site
   * that ships its own public/_headers passes the same set. The two of
   * PROXY_HEADERS are set after these, whatever they say.
   */
  headers?: Record<string, string>;
}

/** What the proxy reads from the site's Worker env. */
export interface AnalyticsEnv {
  /** Optional rate-limit binding: event requests per visitor address. Without it, no limit. */
  ANALYTICS_LIMIT?: RateLimit;
}

export interface AnalyticsProxy {
  /** True for every path the proxy answers: everything under /um/. */
  isAnalyticsPath(pathname: string): boolean;
  /** The answer for a request under /um/. Pass the Worker's env for the optional rate limit. */
  analytics(request: Request, env?: AnalyticsEnv): Promise<Response>;
}

/** The `/*` block of the kit's baseline `_headers` (index.js); test/analytics.test.mjs keeps them in step. */
export const BASELINE_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=(self)',
  'X-Frame-Options': 'SAMEORIGIN',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
});

/** Set on every answer after the site's headers: nothing the proxy answers may act as a page of the site. */
export const PROXY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
});

/** The largest event body that goes on, in bytes. */
export const MAX_EVENT_BODY = 64 * 1024;
/** The most events one request may carry: the script sends up to ten, twice that leaves room. */
export const MAX_EVENTS = 20;
/**
 * The deepest a body may nest, counting the list and the event: the script's
 * page view is 3 deep. The check walks the body recursively, so without a limit
 * a very deep body would run it out of stack and the Worker would fail instead
 * of answering 403.
 */
export const MAX_DEPTH = 32;

const PREFIX = '/um/';
const SCRIPT = 'https://t.usermaven.com/lib.js';
const EVENTS = 'https://events.usermaven.com';
const EVENT_PATHS = new Set(['/um/api/v1/event', '/um/api/v1/s2s/event']);
/** The browser's headers that go upstream with an event; nothing else does (no cookie). */
const FORWARDED = ['content-type', 'user-agent', 'accept-language', 'origin', 'referer'];
/** The fields that name a workspace, at any depth of an event: every one must be the site's key. */
const KEY_FIELDS = new Set(['api_key', 'apiKey', 'write_key', 'token']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function createAnalyticsProxy(options: AnalyticsProxyOptions): AnalyticsProxy {
  const key = options?.key;
  if (typeof key !== 'string' || key.trim() === '' || key !== key.trim()) {
    throw new Error('createAnalyticsProxy: pass the site\'s Usermaven workspace key as `key`');
  }
  const extra = options.headers ?? BASELINE_SECURITY_HEADERS;

  /** The headers with the site's set added, then the proxy's own two. */
  function secure(init?: HeadersInit): Headers {
    const headers = new Headers(init);
    for (const [name, value] of Object.entries(extra)) headers.set(name, value);
    for (const [name, value] of Object.entries(PROXY_HEADERS)) headers.set(name, value);
    return headers;
  }

  function empty(status: number, init: Record<string, string> = {}): Response {
    return new Response(null, { status, headers: secure({ 'Cache-Control': 'no-store', ...init }) });
  }

  /**
   * Every field that names a workspace, at any depth, names the site's, and no
   * list or object sits deeper than MAX_DEPTH (`depth` is the value's own level).
   */
  function onlyOwnKey(value: unknown, depth: number): boolean {
    if (Array.isArray(value)) return depth <= MAX_DEPTH && value.every((v) => onlyOwnKey(v, depth + 1));
    if (!isObject(value)) return true;
    if (depth > MAX_DEPTH) return false;
    return Object.entries(value).every(([name, v]) => (KEY_FIELDS.has(name) ? v === key : onlyOwnKey(v, depth + 1)));
  }

  /**
   * Why a parsed body is refused, or 0 when it goes on: one event or a flat
   * list of them, at most MAX_EVENTS, each with the site's key as its api_key,
   * no other workspace named anywhere, nested at most MAX_DEPTH deep.
   */
  function refusal(data: unknown): 0 | 403 | 413 {
    const events: unknown[] = Array.isArray(data) ? data : [data];
    if (events.length === 0 || !events.every(isObject)) return 403;
    if (events.length > MAX_EVENTS) return 413;
    if (!events.every((e) => (e as Record<string, unknown>).api_key === key)) return 403;
    return onlyOwnKey(data, 1) ? 0 : 403;
  }

  async function script(request: Request): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return empty(405, { Allow: 'GET, HEAD' });
    // Cloudflare keeps the script a day, so most page views never reach Usermaven for it.
    const init: RequestInit & { cf?: Record<string, unknown> } = {
      redirect: 'manual',
      cf: { cacheEverything: true, cacheTtl: 60 * 60 * 24 },
    };
    let upstream: Response;
    try {
      upstream = await fetch(SCRIPT, init);
    } catch (e) {
      console.error('analytics: script fetch failed', e);
      return empty(502);
    }
    if (upstream.status !== 200) {
      await upstream.body?.cancel();
      return empty(upstream.status === 404 ? 404 : 502);
    }
    if (request.method === 'HEAD') await upstream.body?.cancel();
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      headers: secure({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }),
    });
  }

  async function event(request: Request, url: URL, env?: AnalyticsEnv): Promise<Response> {
    if (request.method !== 'POST') return empty(405, { Allow: 'POST' });
    if (request.headers.get('sec-gpc') === '1') return empty(204);
    // The site's workspace only: every token in the query is its key (at least one), and so is an
    // api_key there, each name in any spelling.
    const query = [...url.searchParams];
    const named = (name: string) => query.filter(([n]) => n.toLowerCase() === name).map(([, value]) => value);
    const tokens = named('token');
    if (tokens.length === 0 || tokens.some((t) => t !== key)) return empty(403);
    if (named('api_key').some((k) => k !== key)) return empty(403);
    const ip = request.headers.get('cf-connecting-ip');
    // The optional rate limit, before the body is read. Without the binding there is none.
    if (env?.ANALYTICS_LIMIT) {
      const { success } = await env.ANALYTICS_LIMIT.limit({ key: limitKey(ip) });
      if (!success) return empty(429);
    }
    // The body: its declared size first, then at most MAX_EVENT_BODY bytes read, whatever it said.
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (declared > MAX_EVENT_BODY) return empty(413);
    const body = await readCapped(request, MAX_EVENT_BODY);
    if (body === null) return empty(413);
    let data: unknown;
    try {
      data = JSON.parse(body);
    } catch {
      return empty(400);
    }
    const refused = refusal(data);
    if (refused) return empty(refused);

    const headers = new Headers();
    for (const name of FORWARDED) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (ip) headers.set('x-forwarded-for', ip);
    // Written here, never copied from the browser: the key and the strict policies, nothing else.
    const upstreamQuery = new URLSearchParams({ token: key, cookie_policy: 'strict', ip_policy: 'strict' });
    let upstream: Response;
    try {
      upstream = await fetch(EVENTS + url.pathname.slice('/um'.length) + '?' + upstreamQuery.toString(), {
        method: 'POST',
        headers,
        // What was checked, not the bytes as sent: a field written twice keeps the value the check saw.
        body: JSON.stringify(data),
        redirect: 'manual',
      });
    } catch (e) {
      console.error('analytics: event forward failed', e);
      return empty(502);
    }
    if (upstream.status >= 200 && upstream.status < 300) {
      const noBody = upstream.status === 204 || upstream.status === 205;
      if (noBody) await upstream.body?.cancel();
      return new Response(noBody ? null : upstream.body, {
        status: upstream.status,
        headers: secure({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }),
      });
    }
    await upstream.body?.cancel();
    return empty(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502);
  }

  return {
    isAnalyticsPath(pathname: string): boolean {
      return pathname.startsWith(PREFIX);
    },
    async analytics(request: Request, env?: AnalyticsEnv): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname === '/um/lib.js') return script(request);
      if (EVENT_PATHS.has(url.pathname)) return event(request, url, env);
      return empty(404);
    },
  };
}

/** The body as text, or null when it is longer than `limit` bytes (read no further than that). */
async function readCapped(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}
