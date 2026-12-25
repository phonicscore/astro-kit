/**
 * Tests for the loader of Usermaven's script (lib/usermaven-loader.js) and the
 * event helpers that go with it (lib/track.js).
 *
 *   npm test
 *
 * The loader runs as the text the page gets, in a small window that records
 * what it adds to the page and what it listens to. No script is fetched. How
 * the real script behaves behind it is checked in real browsers before a
 * release (README, "Analytics").
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, test } from 'node:test';
import vm from 'node:vm';
import { usermavenLoader } from '../lib/usermaven-loader.js';
import { startCounting, track } from '../lib/track.js';

const TYPES = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown', 'click'];
const OWN = { key: 'UMtest0000', src: '/um/lib.js', trackingHost: '/um' };
const DIRECT = { key: 'UMtest0000', src: 'https://t.usermaven.com/lib.js', trackingHost: 'https://events.usermaven.com' };

/** A page with one script in its head, after the loader ran in it. */
function page(options) {
  const added = [];
  const listeners = [];
  const element = (tagName) => ({
    tagName,
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  });
  const head = {
    appendChild: (node) => added.push(node),
    insertBefore: (node) => added.push(node),
  };
  const window = {
    addEventListener: (type, fn, opts) => listeners.push({ type, fn, opts }),
    removeEventListener: (type, fn, opts) => {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.opts.capture === opts.capture);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  const document = { head, createElement: element, getElementsByTagName: () => [{ parentNode: head }] };
  vm.runInNewContext(usermavenLoader(options), { window, document });
  return {
    window,
    listeners,
    scripts: () => added.filter((n) => n.tagName === 'script'),
    links: () => added.filter((n) => n.tagName === 'link'),
    fire: (event) => [...listeners].filter((l) => l.type === event.type).forEach((l) => l.fn(event)),
  };
}
const press = (type = 'pointerdown', isTrusted = true) => ({ type, isTrusted });

test('an untouched page fetches the script ahead and does not run it', () => {
  const p = page(OWN);
  assert.equal(p.scripts().length, 0);
  assert.equal(p.links().length, 1);
  const [link] = p.links();
  assert.deepEqual([link.rel, link.as, link.href, link.attributes.fetchpriority], ['preload', 'script', '/um/lib.js', 'low']);
  assert.deepEqual(p.listeners.map((l) => l.type), TYPES);
  for (const { opts } of p.listeners) assert.deepEqual({ ...opts }, { capture: true, passive: true });
});

test('each kind of real input runs it, once, and the listeners go', () => {
  for (const type of TYPES.slice(1)) {
    const p = page(OWN);
    p.fire(press(type));
    assert.equal(p.scripts().length, 1, type);
    assert.equal(p.listeners.length, 0, type);
    p.fire(press(type));
    p.window.__usermavenStart();
    assert.equal(p.scripts().length, 1, `${type}, twice`);
  }
});

test('a pointer has to move, and events made by a script do nothing', () => {
  const at = (x) => ({ type: 'pointermove', isTrusted: true, screenX: x, screenY: 5, clientX: x, clientY: 5 });
  const p = page(OWN);
  p.fire(at(5));
  p.fire(at(5));
  for (const type of TYPES) p.fire(press(type, false));
  assert.equal(p.scripts().length, 0);
  assert.equal(p.listeners.length, TYPES.length);
  p.fire(at(6));
  assert.equal(p.scripts().length, 1);
});

test('waitForInput: false runs it at once and listens to nothing', () => {
  const p = page({ ...OWN, waitForInput: false });
  assert.equal(p.scripts().length, 1);
  assert.equal(p.links().length, 0);
  assert.equal(p.listeners.length, 0);
});

test('the settings on the script tag: cookieless, a shortened address, beacons only on the own domain', () => {
  const settings = {
    'data-key': 'UMtest0000',
    'data-autocapture': 'true',
    'data-privacy-policy': 'strict',
    'data-ip-policy': 'strict',
  };
  const tag = (options) => {
    const [s] = page({ ...options, waitForInput: false }).scripts();
    assert.equal(s.src, options.src);
    assert.equal(s.defer, true);
    return s.attributes;
  };
  assert.deepEqual(tag(OWN), { ...settings, 'data-tracking-host': '/um', 'data-use-beacon-api': 'true' });
  assert.deepEqual(tag(DIRECT), { ...settings, 'data-tracking-host': 'https://events.usermaven.com' });
  // "//host" is another domain too.
  assert.equal(tag({ ...OWN, trackingHost: '//events.usermaven.com' })['data-use-beacon-api'], undefined);
});

test('window.usermaven is a queue from the start', () => {
  const p = page(OWN);
  p.window.usermaven('track', 'file_opened', { format: 'mxl' });
  assert.equal(p.window.usermavenQ.length, 1);
  assert.deepEqual([...p.window.usermavenQ[0]].slice(0, 2), ['track', 'file_opened']);
  assert.equal(p.scripts().length, 0);
});

test('values cannot close the tag', () => {
  const text = usermavenLoader({ key: '</script><b>', src: '/um/lib.js?</script>', trackingHost: '/um' });
  assert.doesNotMatch(text, /</);
  assert.equal(page({ key: '</script>', src: '/x.js', trackingHost: '/um', waitForInput: false }).scripts()[0].attributes['data-key'], '</script>');
});

test('Analytics runs the guard first, then the loader', async () => {
  const source = await readFile(new URL('../components/Analytics.astro', import.meta.url), 'utf8');
  assert.match(source, /set:html=\{usermavenGuard \+ usermavenLoader\(\{ key: usermavenKey, src, trackingHost, waitForInput \}\)\}/);
  assert.match(source, /waitForInput = true/);
});

afterEach(() => {
  delete globalThis.usermaven;
  delete globalThis.__usermavenStart;
});

/** Stands in for the loader: what reached the queue, and how often the script was started. */
function counting() {
  const calls = [];
  let starts = 0;
  globalThis.usermaven = (...args) => calls.push(args);
  globalThis.__usermavenStart = () => (starts += 1);
  return { calls, starts: () => starts };
}

test('track() waits with the script, track(…, { now: true }) starts it and sends directly', () => {
  const c = counting();
  track('file_opened', { format: 'mxl' });
  track('playback_started');
  assert.deepEqual(c.calls, [['track', 'file_opened', { format: 'mxl' }], ['track', 'playback_started', {}]]);
  assert.equal(c.starts(), 0);
  track('subscribed', { tier: 'pro' }, { now: true });
  assert.deepEqual(c.calls[2], ['track', 'subscribed', { tier: 'pro' }, true]);
  assert.equal(c.starts(), 1);
});

test('startCounting() starts the script and sends no event', () => {
  const c = counting();
  startCounting();
  assert.equal(c.starts(), 1);
  assert.equal(c.calls.length, 0);
});

test('without the loader (dev, previews) nothing happens and nothing throws', () => {
  track('file_opened');
  track('subscribed', {}, { now: true });
  startCounting();
});
