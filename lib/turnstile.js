// @ts-check
/**
 * Cloudflare Turnstile in the browser, for the kit's newsletter form and a
 * site's own forms. Nothing loads with the page: Turnstile's script comes from
 * challenges.cloudflare.com on the first `start()` (once per page, whatever
 * the number of widgets), and the widget stays out of sight unless Turnstile
 * asks the visitor to click (`appearance: interaction-only`). Its token lands
 * in the form's field `cf-turnstile-response`, which the Worker checks
 * (worker/turnstile.ts).
 *
 *   import { turnstileWidget } from '@phonicscore/astro-kit/lib/turnstile.js';
 *   const widget = turnstileWidget(box, { siteKey, lang, action: 'contact' });
 *   form.addEventListener('focusin', widget.start, { once: true });   // load when the visitor starts
 *   const token = await widget.token();   // '' when the check failed, can't run or took too long
 *   widget.reset();                       // a token counts once: a new one after a failed post
 *   widget.remove();                      // after a post that went through
 *
 * `token()` waits for the check (it starts it, too). It gives up after
 * `timeout` ms (default 30 s), except while Turnstile shows the visitor a
 * click: then it waits for the click.
 *
 * The box is empty until the first start and has no height while the widget
 * is out of sight. When Turnstile shows it, the box gets `data-turnstile-shown`,
 * so the site can give it room only then (`data-[turnstile-shown]:mt-3`).
 */

/** @typedef {{ render: (el: HTMLElement, options: Record<string, unknown>) => string, reset: (id: string) => void, remove: (id: string) => void }} Turnstile */

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=';
const ONLOAD = 'phonicscoreKitTurnstileReady';
/** Turnstile's names for languages it has under another code; the rest are the same. */
const LANGUAGES = /** @type {Record<string, string>} */ ({ zh: 'zh-cn', pt: 'pt-br' });

/** @type {Promise<Turnstile> | null} */
let loading = null;

/** Turnstile's script, loaded once for the page. Rejects when it can't load. */
function loadTurnstile() {
  const w = /** @type {Window & { turnstile?: Turnstile } & Record<string, unknown>} */ (window);
  if (w.turnstile) return Promise.resolve(w.turnstile);
  loading ??= new Promise((resolve, reject) => {
    w[ONLOAD] = () => (w.turnstile ? resolve(w.turnstile) : reject(new Error('turnstile missing')));
    const script = document.createElement('script');
    script.src = SCRIPT + ONLOAD;
    script.async = true;
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('turnstile did not load'));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * @param {HTMLElement} box  where the widget goes, inside the form
 * @param {{ siteKey: string, lang?: string, action?: string, timeout?: number }} options
 */
export function turnstileWidget(box, { siteKey, lang = '', action, timeout = 30_000 }) {
  /** @type {Turnstile | null} */
  let api = null;
  /** @type {string | null} */
  let id = null;
  let value = '';
  let interactive = false;
  /** @type {Promise<void> | null} */
  let started = null;
  /** @type {((token: string) => void)[]} */
  let waiting = [];

  const settle = (/** @type {string} */ token) => {
    for (const done of waiting.splice(0)) done(token);
  };

  function start() {
    started ??= loadTurnstile().then(
      (turnstile) => {
        api = turnstile;
        const theme = document.documentElement.dataset.theme;
        const language = lang.toLowerCase();
        id = turnstile.render(box, {
          sitekey: siteKey,
          ...(action ? { action } : {}),
          language: LANGUAGES[language] ?? (language || 'auto'),
          theme: theme === 'dark' || theme === 'light' ? theme : 'auto',
          appearance: 'interaction-only',
          // The flexible size needs 300 px; a phone's narrow box gets the compact one.
          size: box.clientWidth > 0 && box.clientWidth < 300 ? 'compact' : 'flexible',
          'response-field-name': 'cf-turnstile-response',
          callback: (/** @type {string} */ token) => {
            value = token;
            interactive = false;
            settle(token);
          },
          'expired-callback': () => (value = ''),
          'timeout-callback': () => (value = ''),
          'before-interactive-callback': () => {
            interactive = true;
            box.dataset.turnstileShown = '';
          },
          'after-interactive-callback': () => (interactive = false),
          'unsupported-callback': () => settle(''),
          // Turnstile retries on its own; a waiting post hears "no token" now.
          'error-callback': () => {
            value = '';
            settle('');
            return true;
          },
        });
      },
      () => {
        // Couldn't load (offline, blocked): the next start tries again.
        started = null;
        settle('');
      },
    );
    return started;
  }

  /** The token, once the check passed; '' when it failed, can't run or took too long. */
  function token() {
    if (value) return Promise.resolve(value);
    return new Promise((resolve) => {
      let timer = 0;
      const done = (/** @type {string} */ t) => {
        clearInterval(timer);
        resolve(t);
      };
      waiting.push(done);
      const since = Date.now();
      // While Turnstile shows the visitor a click, the clock stops.
      timer = window.setInterval(() => {
        if (!interactive && Date.now() - since > timeout) {
          waiting = waiting.filter((w) => w !== done);
          done('');
        }
      }, 250);
      start();
    });
  }

  return {
    start,
    token,
    reset() {
      value = '';
      if (api && id !== null) api.reset(id);
    },
    remove() {
      value = '';
      if (api && id !== null) api.remove(id);
      id = null;
      delete box.dataset.turnstileShown;
    },
  };
}
