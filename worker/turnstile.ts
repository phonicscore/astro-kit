/**
 * Cloudflare Turnstile's server check, for the kit's Workers (worker/newsletter.ts).
 *
 * The browser renders the widget with the site's public site key; once the
 * visitor passes, the widget puts a one-time token into the form's field
 * `cf-turnstile-response`. The Worker asks siteverify, with the secret key,
 * whether that token passed. A token counts once and for five minutes, so a
 * form whose post failed needs a new one (the form's script resets the
 * widget).
 *
 *   import { verifyTurnstile } from '@phonicscore/astro-kit/worker/turnstile.ts';
 *   if (!(await verifyTurnstile(env.TURNSTILE_SECRET_KEY, token, ip))) // refuse
 *
 * False, never a throw, for: no token, a token longer than Turnstile's 2048
 * characters, a failed check, siteverify unreachable or answering something
 * that isn't its JSON. So a check that can't run refuses (fails closed): a
 * site that turned Turnstile on wants nothing through without it.
 *
 * Cloudflare's test keys work here too, for local runs: site key
 * 1x00000000000000000000AA with secret 1x0000000000000000000000000000000AA
 * always passes, secret 2x0000000000000000000000000000000AA always fails
 * (https://developers.cloudflare.com/turnstile/troubleshooting/testing/).
 */

export const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
/** The form field the widget writes its token into. */
export const TURNSTILE_FIELD = 'cf-turnstile-response';
/** Turnstile's tokens are at most this long. */
export const MAX_TOKEN = 2048;

export async function verifyTurnstile(secret: string, token: string, ip = ''): Promise<boolean> {
  if (!secret || !token || token.length > MAX_TOKEN) return false;
  try {
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
    });
    const data = (await res.json()) as { success?: unknown };
    return data?.success === true;
  } catch (e) {
    console.error('turnstile: siteverify failed:', e instanceof Error ? e.message : String(e));
    return false;
  }
}
