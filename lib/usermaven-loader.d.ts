/** The inline script that loads Usermaven, for `set:html`: at the first real input of a person, or at once with `waitForInput: false`. */
export function usermavenLoader(options: {
  key: string;
  src: string;
  /** Usermaven's host, or the site's own proxy path ("/um"): then events go by sendBeacon. */
  trackingHost: string;
  waitForInput?: boolean;
}): string;
