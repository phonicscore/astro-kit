// @ts-check
/**
 * The inline script that loads Usermaven, as text (`Analytics` runs it right
 * after the guard of lib/usermaven-guard.js).
 *
 * Visits count people (Thomas, 2026-12-25), not the programs that open one page
 * and do nothing. So the page fetches Usermaven's script ahead
 * (`<link rel="preload">`) but runs it, and with it sends the page view, only
 * at the first real input (lib/first-input.js). A page nobody touches is not
 * counted. Nothing is remembered from page to page: that would need storage.
 *
 * `window.usermaven` is there from the start, a queue as before, so `track()`
 * can be called at any time; what it holds is sent once the script runs.
 *
 * `window.__usermavenStart()` runs the script without waiting. `track()` calls
 * it for `{ now: true }`, and `startCounting()` in lib/track.js is the same for
 * a page that finds out in the browser that a person did something.
 *
 * On the site's own domain (`trackingHost` is a path such as "/um") events go
 * by `navigator.sendBeacon`, Usermaven's switch `data-use-beacon-api`. The
 * script starts with the first input, and that input is often the tap on a link
 * that leaves the page. Usermaven's default, XMLHttpRequest, is cancelled then:
 * in WebKit the event of a first tap on a store button arrived 0 times in 8,
 * by beacon 8 in 8 (2026-12-25). For a host of another domain it stays off: a
 * beacon would carry that domain's cookies along.
 *
 * Values go in through JSON.stringify with "<" escaped, so they can never
 * close the tag.
 */
import { inputTypes, realInput } from './first-input.js';

/** @param {string} value */
const js = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/**
 * @param {{ key: string, src: string, trackingHost: string, waitForInput?: boolean }} options
 * @returns {string}
 */
export function usermavenLoader({ key, src, trackingHost, waitForInput = true }) {
  const ownDomain = /^\/(?!\/)/.test(trackingHost);
  /** @type {[string, string][]} */
  const attributes = [
    ['data-key', key],
    ['data-tracking-host', trackingHost],
    ['data-autocapture', 'true'],
    ['data-privacy-policy', 'strict'],
    ['data-ip-policy', 'strict'],
  ];
  if (ownDomain) attributes.push(['data-use-beacon-api', 'true']);
  return [
    '(function(w,d){',
    'w.usermaven=w.usermaven||function(){(w.usermavenQ=w.usermavenQ||[]).push(arguments)};',
    `var on=!1,t=${inputTypes},real=${realInput},o={capture:!0,passive:!0};`,
    // Runs Usermaven's script, once; the listeners go with it.
    'function start(){if(on)return;on=!0;',
    't.forEach(function(n){w.removeEventListener(n,input,o)});',
    'var s=d.createElement("script");s.defer=!0;',
    `s.src=${js(src)};`,
    ...attributes.map(([name, value]) => `s.setAttribute(${js(name)},${js(value)});`),
    'var f=d.getElementsByTagName("script")[0];f.parentNode.insertBefore(s,f)}',
    'function input(e){if(real(e))start()}',
    'w.__usermavenStart=start;',
    ...(waitForInput
      ? [
          'var l=d.createElement("link");l.rel="preload";l.as="script";',
          `l.setAttribute("fetchpriority","low");l.href=${js(src)};d.head.appendChild(l);`,
          't.forEach(function(n){w.addEventListener(n,input,o)});',
        ]
      : ['start();']),
    '})(window,document);',
  ].join('');
}
