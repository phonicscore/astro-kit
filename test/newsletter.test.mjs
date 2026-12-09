/**
 * Tests for the newsletter sign-up and its confirm reminder (worker/newsletter.ts).
 *
 *   npm test
 *
 * Node runs them alone and reads the TypeScript file as it is (Node 22.18 or
 * newer). `fetch` is replaced for every test, so nothing ever reaches Tarvent:
 * each GraphQL request is recorded and answered by a stand-in.
 *
 * They hold the sign-up to what the form relies on (one address, the page's
 * language, the same "ok" for a known address, nothing sent for bots, for
 * posts that didn't come from the form's script, other sites or bodies over
 * the limit) and the reminder to its one rule: each
 * unconfirmed sign-up gets the confirm mail once, 24 to 25 hours later, and
 * Tarvent is never asked to mail or tag without the contacts' ids, because
 * without them it acts on the whole audience. The cleanup deletes only
 * contacts that are still unconfirmed 30 days after their sign-up, one id per
 * call, and checks each contact again, so a filter Tarvent ignored could
 * never delete a confirmed subscriber. With a TURNSTILE_SECRET_KEY, nobody
 * signs up without a token siteverify passed, and a check that can't run
 * refuses.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { BASELINE_SECURITY_HEADERS } from '../worker/analytics.ts';
import {
  DEFAULT_REMINDER_TAG,
  MAX_DELETIONS_PER_RUN,
  MAX_SIGNUP_BODY,
  TARVENT_GRAPHQL,
  createNewsletter,
  limitKey,
  redact,
  reminderWindow,
} from '../worker/newsletter.ts';
import { MAX_TOKEN, SITEVERIFY, verifyTurnstile } from '../worker/turnstile.ts';

const SITE = 'https://site.test';
const ENV = { TARVENT_API_KEY: 'test-key', TARVENT_ACCOUNT_ID: '111', TARVENT_AUDIENCE_ID: '222' };
const { isNewsletterPath, newsletter, newsletterCron, doiReminder, deleteUnconfirmed } = createNewsletter({ locales: ['en', 'de', 'ar'] });

/** What went to Tarvent, how the stand-in answers, and what the Worker logged. */
let sent;
let answer;
let errors;
let logs;
const realFetch = globalThis.fetch;
const realError = console.error;
const realLog = console.log;

const data = (d) => new Response(JSON.stringify({ data: d }), { status: 200, headers: { 'content-type': 'application/json' } });
const fails = (message) =>
  new Response(JSON.stringify({ errors: [{ message }] }), { status: 200, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  sent = [];
  answer = () => data({ createContact: { id: '9' } });
  globalThis.fetch = async (url, init = {}) => {
    const body = JSON.parse(init.body);
    sent.push({ url: String(url), headers: new Headers(init.headers), query: body.query, variables: body.variables, body });
    return answer(body);
  };
  errors = [];
  logs = [];
  console.error = (...args) => errors.push(args.join(' '));
  console.log = (...args) => logs.push(args.join(' '));
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  console.log = realLog;
});

/** A sign-up as the form's script posts it (multipart), from a visitor at 203.0.113.9. */
function signup(fields = {}, { headers = {}, env = ENV, handler = newsletter } = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ lang: 'de', website: '', email: 'reader@example.com', ...fields })) form.append(k, v);
  return handler(
    new Request(SITE + '/api/newsletter', {
      method: 'POST',
      headers: { origin: SITE, 'cf-connecting-ip': '203.0.113.9', accept: 'application/json', ...headers },
      body: form,
    }),
    env
  );
}

const json = async (res) => ({ status: res.status, body: await res.json(), headers: res.headers });

// The sign-up

test('only the form target is the newsletter path', () => {
  assert.equal(isNewsletterPath('/api/newsletter'), true);
  assert.equal(isNewsletterPath('/api/newsletter/'), false);
  assert.equal(isNewsletterPath('/api/contact'), false);
  const other = createNewsletter({ locales: ['en'], endpoint: '/api/subscribe' });
  assert.equal(other.isNewsletterPath('/api/subscribe'), true);
  assert.equal(other.isNewsletterPath('/api/newsletter'), false);
});

test('the languages are required', () => {
  assert.throws(() => createNewsletter({}), /locales/);
  assert.throws(() => createNewsletter({ locales: [] }), /locales/);
});

test('a sign-up adds the address with the page language and the IPv4 address', async () => {
  const res = await json(await signup());
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.equal(sent.length, 1);
  const [call] = sent;
  assert.equal(call.url, TARVENT_GRAPHQL);
  assert.equal(call.headers.get('x-api-key'), 'test-key');
  // Tarvent's account header has no X- prefix.
  assert.equal(call.headers.get('account'), '111');
  assert.match(call.query, /createContact/);
  assert.deepEqual(call.variables.i, { audienceId: '222', email: 'reader@example.com', language: 'de', optInIp: '203.0.113.9' });
});

test('answers are JSON, never cached, with the security headers', async () => {
  const { headers } = await json(await signup());
  assert.equal(headers.get('content-type'), 'application/json');
  assert.equal(headers.get('cache-control'), 'no-store');
  for (const [name, value] of Object.entries(BASELINE_SECURITY_HEADERS)) assert.equal(headers.get(name), value);
  const own = createNewsletter({ locales: ['en'], headers: { 'X-Frame-Options': 'DENY' } });
  const res = await signup({}, { handler: own.newsletter });
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('strict-transport-security'), null);
});

test('the address is trimmed; an unknown language becomes the first one', async () => {
  await signup({ email: '  reader@example.com ', lang: 'xx' });
  assert.equal(sent[0].variables.i.email, 'reader@example.com');
  assert.equal(sent[0].variables.i.language, 'en');
});

test('an IPv6 visitor signs up without an IP address (Tarvent takes IPv4 only)', async () => {
  await signup({}, { headers: { 'cf-connecting-ip': '2001:db8::7' } });
  assert.equal('optInIp' in sent[0].variables.i, false);
});

test('JSON and urlencoded bodies work too', async () => {
  const body = JSON.stringify({ email: 'reader@example.com', lang: 'ar' });
  const a = await newsletter(
    new Request(SITE + '/api/newsletter', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body }),
    ENV
  );
  assert.deepEqual(await a.json(), { ok: true });
  assert.equal(sent[0].variables.i.language, 'ar');
  const b = await newsletter(
    new Request(SITE + '/api/newsletter', {
      method: 'POST',
      headers: { accept: 'application/json' },
      body: new URLSearchParams({ email: 'reader@example.com', lang: 'en' }),
    }),
    ENV
  );
  assert.deepEqual(await b.json(), { ok: true });
  assert.equal(sent.length, 2);
});

test('an address that is already there gets the same answer as a new one', async () => {
  answer = () => fails('Contact with this email already exists');
  const res = await json(await signup());
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.deepEqual(errors, []);
});

test('a refused language code signs the address up without it', async () => {
  answer = (body) => (body.variables.i.language ? fails('Invalid language culture code') : data({ createContact: { id: '9' } }));
  const res = await json(await signup());
  assert.deepEqual(res.body, { ok: true });
  assert.equal(sent.length, 2);
  assert.equal('language' in sent[1].variables.i, false);
});

test('a Tarvent failure answers "failed" and logs no address', async () => {
  answer = () => fails('Could not create contact reader@example.com: limit reached');
  const res = await json(await signup());
  assert.equal(res.status, 502);
  assert.deepEqual(res.body, { ok: false, error: 'failed' });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /createContact failed/);
  assert.doesNotMatch(errors[0], /reader@example\.com/);
  assert.match(errors[0], /<address>/);
});

test('an unreachable Tarvent answers "failed"', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('fetch failed');
  };
  const res = await json(await signup());
  assert.equal(res.status, 502);
  assert.deepEqual(res.body, { ok: false, error: 'failed' });
});

test('without the secret or the ids nothing is sent', async () => {
  for (const missing of ['TARVENT_API_KEY', 'TARVENT_ACCOUNT_ID', 'TARVENT_AUDIENCE_ID']) {
    const env = { ...ENV, [missing]: '' };
    const res = await json(await signup({}, { env }));
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, { ok: false, error: 'failed' });
  }
  assert.equal(sent.length, 0);
  assert.equal(errors.length, 3);
});

test('a filled honeypot gets a quiet "ok" and nothing is sent', async () => {
  const res = await json(await signup({ website: 'https://spam.test' }));
  assert.deepEqual(res.body, { ok: true });
  assert.equal(sent.length, 0);
});

test('a post that is not from the form\'s script gets a quiet "ok", nothing is sent, and one line is logged', async () => {
  // What reached opensheetmusicdisplay.org's endpoint from 3 to 8 December 2026: the form posted
  // without its script (as a page, urlencoded or multipart) and bot scripts that ask for anything.
  const page = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8';
  const urlencoded = (accept) =>
    newsletter(
      new Request(SITE + '/api/newsletter', {
        method: 'POST',
        headers: { origin: SITE, ...(accept ? { accept } : {}) },
        body: new URLSearchParams({ lang: 'en', website: '', email: 'stranger@example.com' }),
      }),
      ENV
    );
  const answers = [
    await urlencoded(page),
    await urlencoded('*/*'),
    await urlencoded(''),
    await signup({}, { headers: { accept: page } }),
    await signup({}, { headers: { accept: '*/*' } }),
  ];
  for (const res of answers) {
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  }
  assert.equal(sent.length, 0);
  assert.equal(logs.length, answers.length);
  for (const line of logs) {
    assert.match(line, /^newsletter: dropped/);
    assert.doesNotMatch(line, /@/);
  }
});

test('the script\'s Accept header is what counts, in any case', async () => {
  for (const accept of ['application/json', 'Application/JSON', 'application/json, text/plain, */*']) {
    const res = await json(await signup({}, { headers: { accept } }));
    assert.deepEqual(res.body, { ok: true });
  }
  assert.equal(sent.length, 3);
  assert.deepEqual(logs, []);
});

test('an unusable address answers "invalid" and nothing is sent', async () => {
  for (const email of ['', 'reader', 'reader@example', 'a b@example.com', `${'a'.repeat(310)}@example.com`]) {
    const res = await json(await signup({ email }));
    assert.equal(res.status, 400, email);
    assert.deepEqual(res.body, { ok: false, error: 'invalid' });
  }
  const noField = await newsletter(
    new Request(SITE + '/api/newsletter', { method: 'POST', headers: { accept: 'application/json' }, body: new URLSearchParams({ lang: 'en' }) }),
    ENV
  );
  assert.equal(noField.status, 400);
  const broken = await newsletter(
    new Request(SITE + '/api/newsletter', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: '{"email":',
    }),
    ENV
  );
  assert.equal(broken.status, 400);
  assert.equal(sent.length, 0);
});

test('a post from another site is refused', async () => {
  const res = await json(await signup({}, { headers: { origin: 'https://other.test' } }));
  assert.equal(res.status, 403);
  assert.deepEqual(res.body, { ok: false, error: 'origin' });
  assert.equal(sent.length, 0);
});

test('only POST', async () => {
  const res = await newsletter(new Request(SITE + '/api/newsletter'), ENV);
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'POST');
  assert.equal(sent.length, 0);
});

test('a body over the limit is refused, by its Content-Length and by what is read', async () => {
  const big = 'x'.repeat(MAX_SIGNUP_BODY + 1);
  const declared = await newsletter(
    new Request(SITE + '/api/newsletter', { method: 'POST', body: new URLSearchParams({ email: 'reader@example.com', note: big }) }),
    ENV
  );
  assert.equal(declared.status, 400);
  const bytes = new TextEncoder().encode(`email=reader%40example.com&note=${big}`);
  const streamed = await newsletter(
    new Request(SITE + '/api/newsletter', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new ReadableStream({
        start(c) {
          for (let i = 0; i < bytes.length; i += 4096) c.enqueue(bytes.subarray(i, i + 4096));
          c.close();
        },
      }),
      duplex: 'half',
    }),
    ENV
  );
  assert.equal(streamed.status, 400);
  assert.equal(sent.length, 0);
});

test('the rate limit counts per address, and refuses with "rate"', async () => {
  const keys = [];
  const env = { ...ENV, NEWSLETTER_LIMIT: { limit: async ({ key }) => (keys.push(key), { success: keys.length < 3 }) } };
  assert.deepEqual((await json(await signup({}, { env }))).body, { ok: true });
  await signup({}, { env, headers: { 'cf-connecting-ip': '2001:db8:aa:bb:1:2:3:4' } });
  const third = await json(await signup({}, { env }));
  assert.equal(third.status, 429);
  assert.deepEqual(third.body, { ok: false, error: 'rate' });
  assert.deepEqual(keys, ['203.0.113.9', '2001:db8:aa:bb::/64', '203.0.113.9']);
  assert.equal(sent.length, 2);
});

// Turnstile (a site with the TURNSTILE_SECRET_KEY secret)

const TURNSTILE_ENV = { ...ENV, TURNSTILE_SECRET_KEY: 'test-secret' };
/** siteverify's answer for each token; Tarvent as before. */
const verdicts = (passing) => (body) =>
  body.secret !== undefined
    ? new Response(JSON.stringify({ success: passing.includes(body.response) }), { status: 200, headers: { 'content-type': 'application/json' } })
    : data({ createContact: { id: '9' } });
const toSiteverify = () => sent.filter((c) => c.url === SITEVERIFY);
const toTarvent = () => sent.filter((c) => c.url === TARVENT_GRAPHQL);

test('without the Turnstile secret nothing asks siteverify, token or not', async () => {
  assert.deepEqual((await json(await signup())).body, { ok: true });
  assert.deepEqual((await json(await signup({ 'cf-turnstile-response': 'some-token' }))).body, { ok: true });
  assert.equal(toSiteverify().length, 0);
  assert.equal(toTarvent().length, 2);
});

test('with the secret: a passed token signs up; siteverify gets the secret, the token and the IP address', async () => {
  answer = verdicts(['good-token']);
  const res = await json(await signup({ 'cf-turnstile-response': 'good-token' }, { env: TURNSTILE_ENV }));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.deepEqual(toSiteverify().map((c) => c.body), [{ secret: 'test-secret', response: 'good-token', remoteip: '203.0.113.9' }]);
  assert.equal(toTarvent().length, 1);
  assert.equal(sent[0].url, SITEVERIFY, 'siteverify first, then Tarvent');
});

test('with the secret: no token, or one that did not pass, answers "challenge" and reaches nobody but siteverify', async () => {
  answer = verdicts(['good-token']);
  const noToken = await json(await signup({}, { env: TURNSTILE_ENV }));
  const empty = await json(await signup({ 'cf-turnstile-response': '' }, { env: TURNSTILE_ENV }));
  const failed = await json(await signup({ 'cf-turnstile-response': 'bad-token' }, { env: TURNSTILE_ENV }));
  const tooLong = await json(await signup({ 'cf-turnstile-response': 'x'.repeat(MAX_TOKEN + 1) }, { env: TURNSTILE_ENV }));
  for (const res of [noToken, empty, failed, tooLong]) {
    assert.equal(res.status, 403);
    assert.deepEqual(res.body, { ok: false, error: 'challenge' });
  }
  // Only the token that could pass was asked about.
  assert.deepEqual(toSiteverify().map((c) => c.body.response), ['bad-token']);
  assert.equal(toTarvent().length, 0);
  assert.equal(logs.length, 4);
  for (const line of logs) {
    assert.match(line, /^newsletter: refused/);
    assert.doesNotMatch(line, /@/);
  }
});

test('with the secret: siteverify unreachable or answering nonsense refuses (fails closed), and no log line holds the secret', async () => {
  answer = (body) => {
    if (body.secret !== undefined) throw new Error('network down');
    return data({ createContact: { id: '9' } });
  };
  const down = await json(await signup({ 'cf-turnstile-response': 'good-token' }, { env: TURNSTILE_ENV }));
  answer = (body) => (body.secret !== undefined ? new Response('<html>busy</html>', { status: 502 }) : data({}));
  const nonsense = await json(await signup({ 'cf-turnstile-response': 'good-token' }, { env: TURNSTILE_ENV }));
  answer = (body) => (body.secret !== undefined ? new Response('{"success":"true"}', { status: 200 }) : data({}));
  const notTrue = await json(await signup({ 'cf-turnstile-response': 'good-token' }, { env: TURNSTILE_ENV }));
  for (const res of [down, nonsense, notTrue]) assert.deepEqual(res.body, { ok: false, error: 'challenge' });
  assert.equal(toTarvent().length, 0);
  assert.ok(errors.some((e) => /^turnstile: siteverify failed/.test(e)));
  for (const line of [...errors, ...logs]) assert.doesNotMatch(line, /test-secret/);
});

test('with the secret: the honeypot, a post without the script, an unusable address and a missing setup answer as before, without asking siteverify', async () => {
  answer = verdicts(['good-token']);
  const token = { 'cf-turnstile-response': 'good-token' };
  assert.deepEqual((await json(await signup({ ...token, website: 'x' }, { env: TURNSTILE_ENV }))).body, { ok: true });
  assert.deepEqual((await json(await signup(token, { env: TURNSTILE_ENV, headers: { accept: '*/*' } }))).body, { ok: true });
  assert.deepEqual((await json(await signup({ ...token, email: 'reader' }, { env: TURNSTILE_ENV }))).body, { ok: false, error: 'invalid' });
  const bare = await json(await signup(token, { env: { ...TURNSTILE_ENV, TARVENT_API_KEY: '' } }));
  assert.deepEqual(bare.body, { ok: false, error: 'failed' });
  assert.equal(sent.length, 0);
});

test('with the secret: the rate limit counts only sign-ups that passed the check', async () => {
  answer = verdicts(['good-token']);
  const keys = [];
  const env = { ...TURNSTILE_ENV, NEWSLETTER_LIMIT: { limit: async ({ key }) => (keys.push(key), { success: true }) } };
  await signup({ 'cf-turnstile-response': 'bad-token' }, { env });
  await signup({ 'cf-turnstile-response': 'good-token' }, { env });
  assert.deepEqual(keys, ['203.0.113.9']);
});

test('verifyTurnstile: no secret or no token is false without a request', async () => {
  assert.equal(await verifyTurnstile('', 'token'), false);
  assert.equal(await verifyTurnstile('secret', ''), false);
  assert.equal(sent.length, 0);
  answer = () => new Response(JSON.stringify({ success: true }), { status: 200 });
  assert.equal(await verifyTurnstile('secret', 'token'), true);
  assert.deepEqual(sent[0].body, { secret: 'secret', response: 'token' }, 'no remoteip without an address');
});

test('limitKey: IPv4 as it is, IPv6 by its /64', () => {
  assert.equal(limitKey('198.51.100.4'), '198.51.100.4');
  assert.equal(limitKey('2001:0db8:0001:0002:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(limitKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(limitKey('::1'), '0:0:0:0::/64');
});

test('redact: no address survives a log line', () => {
  assert.equal(redact('Contact a.b+c@example.co.uk exists; ask x@y.z'), 'Contact <address> exists; ask <address>');
});

// The reminder

const T = Date.parse('2026-11-26T12:05:00Z');

test('reminderWindow: the full hour 24 hours before the run', () => {
  const w = reminderWindow(T);
  assert.equal(new Date(w.from).toISOString(), '2026-11-25T11:00:00.000Z');
  assert.equal(new Date(w.to).toISOString(), '2026-11-25T12:00:00.000Z');
  // A late start still stands for its own hour.
  assert.deepEqual(reminderWindow(Date.parse('2026-11-26T12:59:59Z')), w);
  assert.equal(new Date(reminderWindow(T, 48).to).toISOString(), '2026-11-24T12:00:00.000Z');
});

const contact = (id, created, status = 'PENDING_CONFIRM') => ({ id, status, createdUtc: created });

/** Tarvent as the reminder meets it: pages of contacts newest first, then resend and tag. */
function tarvent(pages, { resend = (ids) => ({ contactCount: ids.length, sendCount: ids.length, failCount: 0 }), tag = () => 'COMPLETED' } = {}) {
  return (body) => {
    if (/contacts\(/.test(body.query)) {
      const page = body.variables.after ? Number(body.variables.after) : 0;
      return data({ contacts: { pageInfo: { hasNextPage: page + 1 < pages.length, endCursor: String(page + 1) }, nodes: pages[page] } });
    }
    if (/resendDoiEmail/.test(body.query)) return data({ resendDoiEmail: resend(body.variables.i.contactIds) });
    if (/addContactTag/.test(body.query)) return data({ addContactTag: tag(body.variables.i) });
    throw new Error('unexpected query');
  };
}

test('the reminder resends to the unconfirmed sign-ups of its hour, then tags them', async () => {
  answer = tarvent([
    [
      contact('n1', '2026-11-26T11:59:00Z'), // too new
      contact('a', '2026-11-25T11:59:59Z'),
      contact('b', '2026-11-25T11:30:00Z', 'ACTIVE'), // confirmed
    ],
    [
      contact('c', '2026-11-25T11:00:00Z'),
      contact('o1', '2026-11-25T10:59:59Z'), // older than the window: stops here
      contact('o2', '2026-11-24T09:00:00Z'),
    ],
  ]);
  await doiReminder(T, ENV);
  const queries = sent.map((s) => s.query.match(/(contacts|resendDoiEmail|addContactTag)/)[1]);
  assert.deepEqual(queries, ['contacts', 'contacts', 'resendDoiEmail', 'addContactTag']);
  assert.equal(sent[1].variables.after, '1');
  assert.deepEqual(sent[2].variables.i, { audienceId: '222', contactIds: ['a', 'c'] });
  assert.deepEqual(sent[3].variables.i, { audienceId: '222', contactIds: ['a', 'c'], tag: DEFAULT_REMINDER_TAG });
  assert.match(logs[0], /^doi-reminder: sign-ups 2026-11-25T11:00Z to 2026-11-25T12:00Z: 2 sent, 0 failed, 2 asked: a, c$/);
  assert.match(logs[1], /tagged 2 "confirm reminder sent": COMPLETED/);
  assert.deepEqual(errors, []);
});

test('nobody unconfirmed in the hour: one line, no mail, no tag', async () => {
  answer = tarvent([[contact('a', '2026-11-25T11:20:00Z', 'ACTIVE'), contact('o', '2026-11-25T10:00:00Z')]]);
  await doiReminder(T, ENV);
  assert.equal(sent.length, 1);
  assert.deepEqual(logs, ['doi-reminder: sign-ups 2026-11-25T11:00Z to 2026-11-25T12:00Z: none unconfirmed']);
});

test('the dry run names the contacts and sends nothing', async () => {
  answer = tarvent([[contact('a', '2026-11-25T11:20:00Z')]]);
  await doiReminder(T, { ...ENV, DOI_REMINDER_DRY_RUN: '1' });
  assert.equal(sent.length, 1);
  assert.match(logs[0], /dry run, .*would remind and tag 1: a$/);
});

test('not every mail sent: no tags', async () => {
  answer = tarvent([[contact('a', '2026-11-25T11:20:00Z'), contact('b', '2026-11-25T11:10:00Z')]], {
    resend: () => ({ contactCount: 2, sendCount: 1, failCount: 1 }),
  });
  await doiReminder(T, ENV);
  assert.equal(sent.some((s) => /addContactTag/.test(s.query)), false);
  assert.match(errors[0], /not all sent, no tags added/);
});

test('a failed tag is logged and does not throw', async () => {
  const base = tarvent([[contact('a', '2026-11-25T11:20:00Z')]]);
  answer = (body) => (/addContactTag/.test(body.query) ? fails('Not authorized') : base(body));
  await doiReminder(T, ENV);
  assert.match(logs[0], /1 sent, 0 failed/);
  assert.match(errors[0], /tagging failed: Not authorized/);
});

test('a Tarvent failure is logged, never thrown', async () => {
  answer = () => fails('Unauthorized');
  await doiReminder(T, ENV);
  assert.match(errors[0], /^doi-reminder: failed: Unauthorized/);
  globalThis.fetch = async () => {
    throw new TypeError('fetch failed');
  };
  await doiReminder(T, ENV);
  assert.match(errors[1], /^doi-reminder: failed: fetch failed/);
});

test('without the secret or the ids the reminder sends nothing', async () => {
  await doiReminder(T, { ...ENV, TARVENT_API_KEY: undefined });
  assert.equal(sent.length, 0);
  assert.match(errors[0], /missing/);
});

test('remindAfterHours and reminderTag', async () => {
  const own = createNewsletter({ locales: ['en'], remindAfterHours: 48, reminderTag: 'reminded' });
  answer = tarvent([[contact('a', '2026-11-24T11:20:00Z'), contact('o', '2026-11-24T10:00:00Z')]]);
  await own.doiReminder(T, ENV);
  assert.deepEqual(sent[1].variables.i.contactIds, ['a']);
  assert.equal(sent[2].variables.i.tag, 'reminded');
});

test('the reading stops after 20 pages', async () => {
  const full = Array.from({ length: 50 }, (_, i) => contact(`p${i}`, '2026-11-26T11:00:00Z'));
  answer = tarvent(Array.from({ length: 30 }, () => full));
  await doiReminder(T, ENV);
  assert.equal(sent.filter((s) => /contacts\(/.test(s.query)).length, 20);
  assert.match(errors[0], /more than 1000 sign-ups to read, stopped/);
  assert.match(logs[0], /none unconfirmed/);
});

// The cleanup

/** Tarvent as the cleanup meets it: the stale query's answer, then one delete per contact. */
function cleanup(nodes, { failIds = [] } = {}) {
  return (body) => {
    if (/deleteContact/.test(body.query)) {
      return failIds.includes(body.variables.i.id) ? fails('Not found') : data({ deleteContact: true });
    }
    if (/contacts\(/.test(body.query) && /createdUtc:ASC/.test(body.query)) return data({ contacts: { nodes } });
    if (/contacts\(/.test(body.query)) return data({ contacts: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } });
    throw new Error('unexpected query');
  };
}

test('the cleanup deletes the sign-ups still unconfirmed after 30 days, one by one', async () => {
  answer = cleanup([contact('s1', '2026-10-01T08:00:00Z'), contact('s2', '2026-10-27T11:59:00Z')]);
  await deleteUnconfirmed(T, ENV);
  const [query, ...deletes] = sent;
  assert.deepEqual(query.variables.i.criteria, {
    operator: 'AND',
    conditions: [
      { fieldName: 'status', operator: 'EQUAL', value: 'PENDING_CONFIRM' },
      { fieldName: 'createdUtc', operator: 'LESS_THAN', value: '2026-10-27T12:00:00.000Z' },
    ],
  });
  assert.equal(query.variables.i.audienceId, '222');
  assert.deepEqual(deletes.map((d) => d.variables.i), [
    { audienceId: '222', id: 's1' },
    { audienceId: '222', id: 's2' },
  ]);
  assert.deepEqual(logs, ['doi-cleanup: unconfirmed sign-ups before 2026-10-27T12:00Z: 2 deleted, 0 failed: s1, s2']);
});

test('the cleanup never deletes a confirmed or newer contact, whatever Tarvent returns', async () => {
  answer = cleanup([
    contact('ok', '2026-10-01T08:00:00Z'),
    contact('active', '2026-10-01T09:00:00Z', 'ACTIVE'),
    contact('young', '2026-11-20T09:00:00Z'),
  ]);
  await deleteUnconfirmed(T, ENV);
  assert.deepEqual(sent.slice(1).map((d) => d.variables.i.id), ['ok']);
  assert.match(errors[0], /returned 2 contacts that are confirmed or newer; kept them/);
});

test('nothing stale: one line, no delete', async () => {
  answer = cleanup([]);
  await deleteUnconfirmed(T, ENV);
  assert.equal(sent.length, 1);
  assert.deepEqual(logs, ['doi-cleanup: unconfirmed sign-ups before 2026-10-27T12:00Z: none']);
});

test('at most 25 deletions a run; the next hour goes on', async () => {
  answer = cleanup(Array.from({ length: 50 }, (_, i) => contact(`c${i}`, '2026-10-01T08:00:00Z')));
  await deleteUnconfirmed(T, ENV);
  assert.equal(sent.filter((s) => /deleteContact/.test(s.query)).length, MAX_DELETIONS_PER_RUN);
  assert.match(logs[0], /25 deleted, 0 failed \(more next hour\)/);
});

test('a failed delete is logged and the others still go', async () => {
  answer = cleanup([contact('a', '2026-10-01T08:00:00Z'), contact('b', '2026-10-02T08:00:00Z')], { failIds: ['a'] });
  await deleteUnconfirmed(T, ENV);
  assert.match(errors[0], /deleting a failed: Not found/);
  assert.match(logs[0], /1 deleted, 1 failed: b$/);
});

test('the dry run deletes nothing', async () => {
  answer = cleanup([contact('a', '2026-10-01T08:00:00Z')]);
  await deleteUnconfirmed(T, { ...ENV, DOI_REMINDER_DRY_RUN: '1' });
  assert.equal(sent.length, 1);
  assert.match(logs[0], /dry run, .*would delete 1: a$/);
});

test('deleteUnconfirmedAfterDays: 0 keeps every sign-up; a day before the reminder is refused', async () => {
  const keep = createNewsletter({ locales: ['en'], deleteUnconfirmedAfterDays: 0 });
  await keep.deleteUnconfirmed(T, ENV);
  assert.equal(sent.length, 0);
  assert.throws(() => createNewsletter({ locales: ['en'], deleteUnconfirmedAfterDays: 1 }), /after the reminder/);
  const week = createNewsletter({ locales: ['en'], deleteUnconfirmedAfterDays: 7 });
  answer = cleanup([]);
  await week.deleteUnconfirmed(T, ENV);
  assert.equal(sent[0].variables.i.criteria.conditions[1].value, '2026-11-19T12:00:00.000Z');
});

test('a Tarvent failure in the cleanup is logged, never thrown', async () => {
  answer = () => fails('Unauthorized');
  await deleteUnconfirmed(T, ENV);
  assert.match(errors[0], /^doi-cleanup: failed: Unauthorized/);
});

test('newsletterCron runs the reminder, then the cleanup', async () => {
  answer = cleanup([contact('old', '2026-10-01T08:00:00Z')]);
  await newsletterCron(T, ENV);
  const kinds = sent.map((s) => (/createdUtc:ASC/.test(s.query) ? 'stale' : /deleteContact/.test(s.query) ? 'delete' : 'reminder'));
  assert.deepEqual(kinds, ['reminder', 'stale', 'delete']);
  assert.match(logs[0], /^doi-reminder: .* none unconfirmed$/);
  assert.match(logs[1], /^doi-cleanup: .* 1 deleted/);
});
