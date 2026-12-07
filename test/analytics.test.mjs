/**
 * Tests for the Usermaven proxy (worker/analytics.ts).
 *
 *   npm test
 *
 * Node runs them alone and reads the TypeScript file as it is (Node 22.18 or
 * newer). `fetch` is replaced for every test, so nothing ever reaches
 * Usermaven: each upstream request is recorded and answered by a stand-in.
 *
 * The page view is the shape Usermaven's script sends it from a built page
 * (test/fixtures/usermaven-event.json, with a neutral key and host). What goes
 * upstream is the body as checked, serialized again, and for the page view
 * that is exactly what came, with the query the Worker writes. Every event for
 * another workspace, every body that is not a batch of events, every body over
 * the limit and every request over the optional rate limit stays here:
 * nothing goes upstream.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, test } from 'node:test';
import {
  BASELINE_SECURITY_HEADERS,
  MAX_DEPTH,
  MAX_EVENTS,
  MAX_EVENT_BODY,
  PROXY_HEADERS,
  createAnalyticsProxy,
} from '../worker/analytics.ts';
import { limitKey } from '../worker/rate-limit.ts';

const fixture = JSON.parse(await readFile(new URL('./fixtures/usermaven-event.json', import.meta.url), 'utf8'));
const KEY = 'UMsitekey0';
const OTHER = 'UMotherkey';
const SITE = 'https://site.test';
const UPSTREAM_EVENT = `https://events.usermaven.com/api/v1/event?token=${KEY}&cookie_policy=strict&ip_policy=strict`;

const { isAnalyticsPath, analytics } = createAnalyticsProxy({ key: KEY });

/** What went upstream, and how the stand-in answers. */
let sent;
let answer;
let logged;
const realFetch = globalThis.fetch;
const realError = console.error;

beforeEach(() => {
  sent = [];
  answer = () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json', 'set-cookie': 'x=1' } });
  globalThis.fetch = async (url, init = {}) => {
    sent.push({
      url: String(url),
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: init.body,
      cf: init.cf,
      redirect: init.redirect,
    });
    return answer();
  };
  logged = [];
  console.error = (...args) => logged.push(args.join(' '));
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

/** An event as the browser posts it, from a visitor at 203.0.113.9. */
const event = (path = fixture.path, { headers = {}, body = fixture.body, proxy = analytics } = {}) =>
  proxy(
    new Request(SITE + path, {
      method: 'POST',
      headers: { ...fixture.headers, 'cf-connecting-ip': '203.0.113.9', ...headers },
      body,
    })
  );

/** A body as a stream, so the request declares no Content-Length. */
function streamed(bytes) {
  return new Request(SITE + fixture.path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += 4096) c.enqueue(bytes.subarray(i, i + 4096));
        c.close();
      },
    }),
    duplex: 'half',
  });
}

test('the captured page view goes upstream unchanged, with the query the Worker writes', async () => {
  const r = await event();
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].method, 'POST');
  assert.equal(sent[0].url, UPSTREAM_EVENT);
  assert.equal(sent[0].body, fixture.body, 'body byte for byte');
  assert.equal(sent[0].redirect, 'manual', 'a redirect would not be followed');
  assert.equal(sent[0].headers.get('x-forwarded-for'), '203.0.113.9');
  assert.equal(sent[0].headers.get('content-type'), 'application/json');
  assert.equal(sent[0].headers.get('origin'), fixture.headers.origin);
  assert.equal(sent[0].headers.get('user-agent'), fixture.headers['user-agent']);
});

test('no cookie goes up, no Set-Cookie comes down, and the answer is not cached', async () => {
  const r = await event(fixture.path, { headers: { cookie: 'a=1' } });
  assert.equal(sent[0].headers.has('cookie'), false);
  assert.equal(sent[0].headers.has('cf-connecting-ip'), false);
  assert.equal(r.headers.has('set-cookie'), false);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8');
});

test('a 2xx from Usermaven comes back with its status and body, always as JSON', async () => {
  answer = () => new Response('{"status":"Ok"}', { status: 202, headers: { 'content-type': 'text/html' } });
  const r = await event();
  assert.equal(r.status, 202);
  assert.equal(await r.text(), '{"status":"Ok"}');
  assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8');
});

test('a 204 from Usermaven comes back without a body', async () => {
  answer = () => new Response(null, { status: 204 });
  const r = await event();
  assert.equal(r.status, 204);
  assert.equal(await r.text(), '');
});

test('a 4xx from Usermaven comes back as its status, never its page', async () => {
  answer = () => new Response('<script>alert(document.domain)</script>', { status: 400, headers: { 'content-type': 'text/html' } });
  const r = await event();
  assert.equal(r.status, 400);
  assert.equal(await r.text(), '');
  assert.doesNotMatch(r.headers.get('content-type') ?? '', /html/);
  assert.equal(r.headers.get('content-security-policy'), "default-src 'none'; sandbox");
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('a 5xx or a redirect from Usermaven answers 502 without a body; a redirect is never followed', async () => {
  for (const upstream of [
    () => new Response('<html>down</html>', { status: 503, headers: { 'content-type': 'text/html' } }),
    () => new Response(null, { status: 307, headers: { location: 'https://example.com/collect' } }),
  ]) {
    answer = upstream;
    sent = [];
    const r = await event();
    assert.equal(r.status, 502);
    assert.equal(await r.text(), '');
    assert.equal(r.headers.get('location'), null);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].redirect, 'manual');
  }
});

test('the fallback path goes to its own upstream path', async () => {
  const r = await event(`/um/api/v1/s2s/event?token=${KEY}&cookie_policy=strict&ip_policy=strict`);
  assert.equal(r.status, 200);
  assert.equal(sent[0].url, `https://events.usermaven.com/api/v1/s2s/event?token=${KEY}&cookie_policy=strict&ip_policy=strict`);
});

test('the Worker sets the strict policies, whatever the browser asks for', async () => {
  await event(`/um/api/v1/event?token=${KEY}&cookie_policy=none&ip_policy=keep`);
  assert.equal(sent[0].url, UPSTREAM_EVENT);
});

test('missing policies are added', async () => {
  await event(`/um/api/v1/event?token=${KEY}`);
  assert.equal(sent[0].url, UPSTREAM_EVENT);
});

test('nothing else from the browser\'s query goes upstream', async () => {
  await event(`/um/api/v1/event?ip_policy=keep&token=${KEY}&debug=1&api_key=${KEY}`);
  assert.equal(sent[0].url, UPSTREAM_EVENT);
});

test('the site\'s own key as api_key in the query passes', async () => {
  const r = await event(`/um/api/v1/event?token=${KEY}&api_key=${KEY}`);
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
});

const escaped = fixture.body.replace(`"api_key":"${KEY}"`, `"\\u0061pi_key":"${OTHER}"`);
const first = JSON.parse(fixture.body)[0];
/** `n` page views in one request, as a batch of the script's would be. */
const batch = (n) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ ...first, event_id: `event-${i}` })));
/** A list with one event whose field `a` is `levels` lists deep: the body nests `levels + 2` deep. Built as text, since JSON.stringify can't write it at thousands of levels. */
const nested = (levels) => `[{"api_key":"${KEY}","event_type":"pageview","a":${'['.repeat(levels)}${']'.repeat(levels)}}]`;

for (const [label, path, body, status] of [
  ['another workspace\'s token', `/um/api/v1/event?token=${OTHER}&cookie_policy=strict&ip_policy=strict`, fixture.body, 403],
  ['no token', '/um/api/v1/event', fixture.body, 403],
  ['an empty token', '/um/api/v1/event?token=', fixture.body, 403],
  ['the site\'s token and a second one', `/um/api/v1/event?token=${KEY}&token=${OTHER}&cookie_policy=strict&ip_policy=strict`, fixture.body, 403],
  ['the site\'s token and another api_key in the query', `/um/api/v1/event?token=${KEY}&api_key=${OTHER}`, fixture.body, 403],
  ['another api_key in the body', fixture.path, fixture.body.replace(`"api_key":"${KEY}"`, `"api_key":"${OTHER}"`), 403],
  ['another api_key written with unicode escapes', fixture.path, escaped, 403],
  ['another api_key nested in the body', fixture.path, JSON.stringify({ events: [{ api_key: OTHER, event_type: 'pageview' }] }), 403],
  ['an api_key that is not a string', fixture.path, JSON.stringify([{ api_key: [KEY] }]), 403],
  ['another workspace\'s token, spelled in capitals', `/um/api/v1/event?token=${KEY}&TOKEN=${OTHER}`, fixture.body, 403],
  ['another api_key in the query, spelled in capitals', `/um/api/v1/event?token=${KEY}&API_KEY=${OTHER}`, fixture.body, 403],
  ['an event without api_key', fixture.path, JSON.stringify([{ event_type: 'pageview' }]), 403],
  ['one of two events for another workspace', fixture.path, JSON.stringify([first, { ...first, api_key: OTHER }]), 403],
  ['another workspace as token in an event', fixture.path, JSON.stringify([{ ...first, token: OTHER }]), 403],
  ['another workspace as write_key, nested', fixture.path, JSON.stringify([{ ...first, props: { write_key: OTHER } }]), 403],
  ['another workspace as apiKey, in a list in an event', fixture.path, JSON.stringify([{ ...first, ctx: [{ apiKey: OTHER }] }]), 403],
  ['an empty list', fixture.path, '[]', 403],
  ['a list of lists', fixture.path, JSON.stringify([[first]]), 403],
  ['a list with something that is not an event', fixture.path, JSON.stringify([first, 1]), 403],
  ['a string', fixture.path, JSON.stringify(KEY), 403],
  ['null', fixture.path, 'null', 403],
  ['a number', fixture.path, '42', 403],
  [`a body nested ${MAX_DEPTH + 1} deep`, fixture.path, nested(MAX_DEPTH - 1), 403],
  ['a body nested thousands of levels deep, which ran the check out of stack before', fixture.path, nested(30000), 403],
  [`more than ${MAX_EVENTS} events in one request`, fixture.path, batch(MAX_EVENTS + 1), 413],
  ['a body that is not JSON', fixture.path, `api_key=${KEY}`, 400],
  ['an empty body', fixture.path, '', 400],
  ['a body over the limit, by its Content-Length', fixture.path, 'x'.repeat(MAX_EVENT_BODY + 1), 413],
]) {
  test(`refused, nothing upstream: ${label} (${status})`, async () => {
    const r = await event(path, { body });
    assert.equal(r.status, status);
    assert.equal(sent.length, 0);
    assert.equal(await r.text(), '');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });
}

test('the escaped case really holds an escaped key that JSON reads as api_key', () => {
  assert.ok(escaped.includes('\\u0061pi_key'));
  assert.equal(JSON.parse(escaped)[0].api_key, OTHER);
});

test(`a body nested ${MAX_DEPTH} deep goes on; the thousands-deep one is refused for its depth, not its size`, async () => {
  assert.ok(nested(30000).length < MAX_EVENT_BODY, 'the 403 above comes from the depth');
  const r = await event(fixture.path, { body: nested(MAX_DEPTH - 2) });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body, nested(MAX_DEPTH - 2));
});

test(`a batch of ${MAX_EVENTS} events goes on, and the one over it is refused before the size limit`, async () => {
  assert.ok(batch(MAX_EVENTS + 1).length < MAX_EVENT_BODY, 'the 413 above comes from the count');
  const r = await event(fixture.path, { body: batch(MAX_EVENTS) });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body, batch(MAX_EVENTS));
});

test('what goes upstream is the body as checked: a second api_key in one event cannot name another workspace', async () => {
  // JSON.parse keeps the last of two equal names; the bytes as sent would still carry the first.
  const twice = `[{"api_key":"${OTHER}","api_key":"${KEY}","event_type":"pageview"}]`;
  const r = await event(fixture.path, { body: twice });
  assert.equal(r.status, 200);
  assert.equal(sent[0].body, JSON.stringify([{ api_key: KEY, event_type: 'pageview' }]));
  assert.ok(!sent[0].body.includes(OTHER));
});

test('a text/plain body with spaces (as sendBeacon may send it) goes on serialized again, its content type kept', async () => {
  const spaced = `[ { "api_key" : "${KEY}", "event_type" : "pageview" } ]`;
  const r = await event(fixture.path, { body: spaced, headers: { 'content-type': 'text/plain;charset=UTF-8' } });
  assert.equal(r.status, 200);
  assert.equal(sent[0].body, JSON.stringify(JSON.parse(spaced)));
  assert.equal(sent[0].headers.get('content-type'), 'text/plain;charset=UTF-8');
});

test('one event on its own, not in a list, goes on', async () => {
  const r = await event(fixture.path, { body: JSON.stringify(first) });
  assert.equal(r.status, 200);
  assert.equal(sent[0].body, JSON.stringify(first));
});

test('a body over the limit without Content-Length is refused by what is read', async () => {
  const big = new TextEncoder().encode('[' + '"x",'.repeat(20000) + '"x"]');
  assert.ok(big.length > MAX_EVENT_BODY);
  const request = streamed(big);
  assert.equal(request.headers.get('content-length'), null);
  const r = await analytics(request);
  assert.equal(r.status, 413);
  assert.equal(sent.length, 0);
});

test('a body over the limit that declares a small Content-Length is refused by what is read', async () => {
  const big = new TextEncoder().encode(JSON.stringify(['x'.repeat(MAX_EVENT_BODY)]));
  const request = streamed(big);
  // What a client may claim; the Worker reads no further than the limit either way.
  const lying = new Request(request, { headers: { 'content-type': 'application/json', 'content-length': '10' } });
  assert.equal(lying.headers.get('content-length'), '10');
  const r = await analytics(lying);
  assert.equal(r.status, 413);
  assert.equal(sent.length, 0);
});

test('a streamed body under the limit goes on', async () => {
  const request = streamed(new TextEncoder().encode(fixture.body));
  const r = await analytics(new Request(SITE + `/um/api/v1/event?token=${KEY}`, request));
  assert.equal(r.status, 200);
  assert.equal(sent[0].body, fixture.body);
});

test('Global Privacy Control: Sec-GPC 1 answers 204 and nothing goes upstream', async () => {
  const r = await event(fixture.path, { headers: { 'sec-gpc': '1' } });
  assert.equal(r.status, 204);
  assert.equal(sent.length, 0);
});

test('an event upstream that is down answers 502 without a body', async () => {
  answer = () => {
    throw new TypeError('network down');
  };
  const r = await event();
  assert.equal(r.status, 502);
  assert.equal(await r.text(), '');
  assert.match(logged[0], /event forward failed/);
});

test('events take POST only', async () => {
  const r = await analytics(new Request(SITE + fixture.path));
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'POST');
  assert.equal(sent.length, 0);
});

test('the script comes from Usermaven and is kept a day', async () => {
  answer = () => new Response('/* lib */', { status: 200, headers: { 'content-type': 'application/javascript', 'set-cookie': 'x=1' } });
  const r = await analytics(new Request(SITE + '/um/lib.js'));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '/* lib */');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://t.usermaven.com/lib.js');
  assert.deepEqual(sent[0].cf, { cacheEverything: true, cacheTtl: 86400 });
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'public, max-age=86400');
  assert.equal(r.headers.has('set-cookie'), false);
});

test('the script answers HEAD without a body, and refuses other methods', async () => {
  let r = await analytics(new Request(SITE + '/um/lib.js', { method: 'HEAD' }));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '');
  r = await analytics(new Request(SITE + '/um/lib.js', { method: 'POST', body: 'x' }));
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'GET, HEAD');
});

test('a script upstream that is down or failing answers 502 without a body, a missing one 404', async () => {
  answer = () => {
    throw new TypeError('network down');
  };
  let r = await analytics(new Request(SITE + '/um/lib.js'));
  assert.equal(r.status, 502);
  assert.equal(await r.text(), '');
  assert.match(logged[0], /script fetch failed/);
  answer = () => new Response('oops', { status: 500 });
  r = await analytics(new Request(SITE + '/um/lib.js'));
  assert.equal(r.status, 502);
  assert.equal(await r.text(), '');
  answer = () => new Response('gone', { status: 404 });
  r = await analytics(new Request(SITE + '/um/lib.js'));
  assert.equal(r.status, 404);
  assert.equal(await r.text(), '');
});

test('the script: a redirect is never followed, a plain 502', async () => {
  answer = () => new Response(null, { status: 302, headers: { location: 'https://example.com/evil.js' } });
  const r = await analytics(new Request(SITE + '/um/lib.js'));
  assert.equal(r.status, 502);
  assert.equal(await r.text(), '');
  assert.equal(r.headers.get('location'), null);
  assert.equal(sent[0].redirect, 'manual');
});

test('any other path under /um/ answers 404, and nothing goes upstream', async () => {
  for (const path of ['/um/anything', '/um/', '/um/api/v1/other', '/um/lib.js/x', '/um/api/v1/event/']) {
    const r = await analytics(new Request(SITE + path, { method: 'POST', body: fixture.body }));
    assert.equal(r.status, 404, path);
  }
  assert.equal(sent.length, 0);
});

test('isAnalyticsPath is everything under /um/ and nothing else', () => {
  assert.equal(isAnalyticsPath('/um/lib.js'), true);
  assert.equal(isAnalyticsPath('/um/api/v1/event'), true);
  assert.equal(isAnalyticsPath('/um/anything'), true);
  assert.equal(isAnalyticsPath('/um'), false);
  assert.equal(isAnalyticsPath('/umbrella/'), false);
  assert.equal(isAnalyticsPath('/de/um/lib.js'), false);
});

test('every answer carries the kit\'s baseline security headers by default', async () => {
  for (const r of [await event(), await event('/um/api/v1/event'), await analytics(new Request(SITE + '/um/lib.js')), await analytics(new Request(SITE + '/um/x'))]) {
    for (const [name, value] of Object.entries(BASELINE_SECURITY_HEADERS)) assert.equal(r.headers.get(name), value, name);
  }
});

test('a site\'s own headers replace the default set', async () => {
  const own = { 'X-Content-Type-Options': 'nosniff', 'Permissions-Policy': 'microphone=()' };
  const proxy = createAnalyticsProxy({ key: KEY, headers: own }).analytics;
  const r = await event(fixture.path, { proxy });
  assert.equal(r.headers.get('permissions-policy'), 'microphone=()');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.has('x-frame-options'), false);
});

test('the default set is the one in the kit\'s baseline _headers', async () => {
  const index = await readFile(new URL('../index.js', import.meta.url), 'utf8');
  const block = /\n\/\*\n((?:  .+\n)+)/.exec(index);
  assert.ok(block, 'the /* block of BASELINE_HEADERS in index.js');
  const baseline = Object.fromEntries(
    block[1]
      .trim()
      .split('\n')
      .map((line) => line.trim().split(/:\s(.*)/s).slice(0, 2))
  );
  assert.deepEqual({ ...BASELINE_SECURITY_HEADERS }, baseline);
});

test('another key is another workspace: each proxy takes only its own', async () => {
  const other = createAnalyticsProxy({ key: OTHER }).analytics;
  const r = await event(fixture.path, { proxy: other });
  assert.equal(r.status, 403);
  assert.equal(sent.length, 0);
});

test('a proxy without a key is not made', () => {
  assert.throws(() => createAnalyticsProxy({}), /key/);
  assert.throws(() => createAnalyticsProxy({ key: '' }), /key/);
  assert.throws(() => createAnalyticsProxy({ key: ' UMsitekey0' }), /key/);
  assert.throws(() => createAnalyticsProxy(), /key/);
});

test('every answer carries nosniff and the sandboxing CSP, whatever the site\'s headers say', async () => {
  const proxy = createAnalyticsProxy({
    key: KEY,
    headers: { 'Content-Security-Policy': "default-src 'self'", 'X-Content-Type-Options': 'none' },
  }).analytics;
  const answers = [
    await event(fixture.path, { proxy }),
    await event('/um/api/v1/event', { proxy }),
    await event(fixture.path, { proxy, body: 'not json' }),
    await proxy(new Request(SITE + '/um/lib.js')),
    await proxy(new Request(SITE + '/um/lib.js', { method: 'POST', body: 'x' })),
    await proxy(new Request(SITE + '/um/x')),
  ];
  for (const r of answers) {
    for (const [name, value] of Object.entries(PROXY_HEADERS)) assert.equal(r.headers.get(name), value, `${r.status} ${name}`);
  }
});

/** A stand-in for Cloudflare's rate-limit binding: `allowed` requests per key, and every key it was asked for. */
function limited(allowed) {
  const counts = new Map();
  const keys = [];
  return {
    keys,
    ANALYTICS_LIMIT: {
      async limit({ key }) {
        keys.push(key);
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return { success: counts.get(key) <= allowed };
      },
    },
  };
}

/** The captured page view from the visitor address `ip`, with the env the site passes. */
const from = (ip, env) =>
  analytics(
    new Request(SITE + fixture.path, { method: 'POST', headers: { ...fixture.headers, 'cf-connecting-ip': ip }, body: fixture.body }),
    env
  );

test('with ANALYTICS_LIMIT one visitor address gets its count of event requests, then 429 with nothing upstream', async () => {
  const env = limited(3);
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await from('198.51.100.7', env)).status);
  assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
  assert.equal(sent.length, 3, 'a refused request reaches nobody');
  assert.equal((await from('198.51.100.8', env)).status, 200, 'another address has its own count');
  const r = await from('198.51.100.7', env);
  assert.equal(r.status, 429);
  assert.equal(await r.text(), '');
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('IPv6 addresses count by their /64', async () => {
  const env = limited(2);
  assert.equal((await from('2001:db8:aa:1::1', env)).status, 200);
  assert.equal((await from('2001:db8:aa:1:ffff:eeee:dddd:2', env)).status, 200);
  assert.equal((await from('2001:db8:aa:1::3', env)).status, 429, 'a third address in the same /64');
  assert.equal((await from('2001:db8:aa:2::1', env)).status, 200, 'another /64 has its own count');
  assert.deepEqual([...new Set(env.keys)], ['2001:db8:aa:1::/64', '2001:db8:aa:2::/64']);
});

test('the rate limit counts event requests only: not the script, not Global Privacy Control, not a refused query', async () => {
  const env = limited(1);
  await analytics(new Request(SITE + '/um/lib.js'), env);
  const headers = { ...fixture.headers, 'cf-connecting-ip': '198.51.100.9' };
  await analytics(new Request(SITE + fixture.path, { method: 'POST', headers: { ...headers, 'sec-gpc': '1' }, body: fixture.body }), env);
  await analytics(new Request(SITE + '/um/api/v1/event', { method: 'POST', headers, body: fixture.body }), env);
  assert.deepEqual(env.keys, []);
  assert.equal((await from('198.51.100.9', env)).status, 200, 'the first event request still has its count');
});

test('without ANALYTICS_LIMIT, or without an env, there is no limit', async () => {
  for (let i = 0; i < 25; i++) assert.equal((await from('198.51.100.10')).status, 200);
  for (let i = 0; i < 25; i++) assert.equal((await from('198.51.100.10', {})).status, 200);
  assert.equal(sent.length, 50);
});

test('limitKey: IPv4 as it is, IPv6 by its /64, IPv4 written as IPv6 as the IPv4 address', () => {
  assert.equal(limitKey('198.51.100.4'), '198.51.100.4');
  assert.equal(limitKey('2001:0DB8:0001:0002:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(limitKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(limitKey('::ffff:198.51.100.4'), '198.51.100.4');
  assert.equal(limitKey('::1'), '0:0:0:0::/64');
  assert.equal(limitKey(null), 'unknown');
  assert.equal(limitKey(''), 'unknown');
});
