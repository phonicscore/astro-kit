/**
 * What the kit's Worker parts count a visitor's requests by, for a Cloudflare
 * rate-limit binding (wrangler.jsonc `ratelimits`): the newsletter sign-up
 * (NEWSLETTER_LIMIT, worker/newsletter.ts) and the Usermaven proxy
 * (ANALYTICS_LIMIT, worker/analytics.ts).
 *
 * An IPv4 address counts as it is. An IPv6 address counts by its first 64
 * bits, since one caller usually holds the whole /64: counting single
 * addresses would give it a fresh count with every request. An IPv4 address
 * written as IPv6 (::ffff:198.51.100.4) counts as the IPv4 address.
 *
 * Types are kept light so sites build without @cloudflare/workers-types.
 */

/** A Cloudflare rate-limit binding (wrangler.jsonc `ratelimits`). */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** The key a visitor's requests count against: the IPv4 address, or the /64 of an IPv6 one. */
export function limitKey(ip: string | null | undefined): string {
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  // An embedded IPv4 part sits in the last 32 bits, never in the first 64.
  return groups.slice(0, 4).map((g) => (g.includes('.') ? g : (parseInt(g, 16) || 0).toString(16))).join(':') + '::/64';
}
