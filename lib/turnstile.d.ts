/** Types for lib/turnstile.js: Cloudflare Turnstile's widget, loaded only on the first start(). */
export interface TurnstileWidget {
  /** Loads Turnstile's script (once per page) and renders the widget; safe to call again. */
  start(): Promise<void>;
  /** The token once the check passed; '' when it failed, can't run or took too long. */
  token(): Promise<string>;
  /** A new check: a token counts once. */
  reset(): void;
  /** Takes the widget away. */
  remove(): void;
}

export function turnstileWidget(
  box: HTMLElement,
  options: {
    /** The site's public Turnstile site key. */
    siteKey: string;
    /** The page's language; zh and pt become Turnstile's zh-cn and pt-br. */
    lang?: string;
    /** Turnstile's action name, which siteverify reports back. */
    action?: string;
    /** Milliseconds token() waits, not counting the time Turnstile shows a click. Default 30000. */
    timeout?: number;
  },
): TurnstileWidget;
