/**
 * Custom events for Usermaven, for goals and funnels: what a visitor did on a
 * page, such as opening a file or downloading a result. `Analytics` sets up
 * `window.usermaven` (a queue until Usermaven's script has loaded) only in a
 * production build with a key, so in the dev server, previews and local builds
 * this does nothing. Events take the page views' way, through a site's
 * own-domain proxy when it has one.
 *
 * Usermaven's script waits for the visitor's first real input
 * (lib/usermaven-loader.js), and events wait with it. `now: true` is for the
 * two kinds that can't wait:
 *   - a click that leaves the page (a store button, a checkout link): the event
 *     is sent at once instead of with the next batch a quarter of a second later;
 *   - an event that a page sends when it opens and that proves a person by
 *     itself (a purchase the shop reports): the script starts without waiting
 *     for an input that may never come.
 * Never for an event that any page view sends: it would count programs again.
 *
 * Properties are counted, not read: keep them to values from a short, fixed
 * list (a tool, a file format), never personal data such as a file name or
 * text a visitor typed.
 *
 * @param {string} event
 * @param {Record<string, string | number | boolean>} [properties]
 * @param {{ now?: boolean }} [options]
 */
export function track(event, properties = {}, { now = false } = {}) {
  if (!now) return void globalThis.usermaven?.('track', event, properties);
  startCounting();
  globalThis.usermaven?.('track', event, properties, true);
}

/**
 * Counts this page view now, without waiting for the visitor's first input: for
 * a page that learns in the browser that a person just did something, such as a
 * form that returns to its own page with `?sent=1`. A page that is only ever
 * reached that way says it in the build instead: `<Analytics waitForInput={false}>`.
 */
export function startCounting() {
  globalThis.__usermavenStart?.();
}
