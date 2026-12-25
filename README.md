# @phonicscore/astro-kit

The shared foundation under every PhonicScore website. A site depends on this
package; when the kit changes, every site picks the change up on its next
`npm update` — no copying, no merging.

New site? Don't start here — start from PhonicScore's internal template,
[`phonicscore/astro-starter`](https://github.com/phonicscore/astro-starter), which is
already wired to the kit.

## What's in it

| Part | Import | What it gives a site |
|---|---|---|
| Integration preset | `@phonicscore/astro-kit` | astro-icon, the i18n-aware sitemap, SEO/GEO build checks + `llms.txt`, Tailwind v4, the content transforms, the video rule (the build fails on a `VideoObject` without `name`, `thumbnailUrl` or `uploadDate`), the feed rule (the build fails on a blog post that is in no feed it links), the proxy note (the build warns when the site's Worker carries its own Usermaven proxy) — one line in `astro.config.mjs` |
| Share cards | `ogImages` option of the preset | a 1200×630 link-preview PNG for every page at `/og/<slug>.png`, themed per site; on by default |
| `SeoHead` | `…/components/SeoHead.astro` | title, description, canonical, hreflang, Open Graph + Twitter cards, schema.org graph, favicons; `og:type` article with its times for article pages; `feeds` links the blog's RSS feed |
| Feeds | `…/lib/rss.js` | `rssResponse()` writes a blog's RSS 2.0 feed from an Astro endpoint, newest post first |
| `Analytics` | `…/components/Analytics.astro` | Usermaven, cookieless (no banner), production-only, nothing kept in the browser's storage; a visit counts from the visitor's first real input, or at once with `waitForInput={false}`; `src` and `trackingHost` for a proxy on the site's own domain |
| `track()` | `…/lib/track.js` | Usermaven custom events for goals and funnels (a file opened, a result downloaded), with `{ now: true }` for a click that leaves the page; does nothing without `Analytics` |
| `Breadcrumbs`, `Prose` | `…/components/*.astro` | visible breadcrumb trail (`label` names it for screen readers, in the page's language); the wrapper for rendered Markdown |
| `FromVienna` | `…/components/FromVienna.astro` | the "From Vienna with music" sign-off for the bottom of every page, a link to https://phonicscore.com: `<FromVienna />` on dark grounds, `<FromVienna ink="original" />` on light ones; `class` sizes the link |
| Base styles | `…/styles/base.css` | underlined text links, long words that break, focus rings, the flyout hover bridge, layout for the content transforms |
| Content transforms | `…/lib/rehype-content.mjs` | rebuilds image grids, stat rows, cards, media splits and process steps from flat Markdown (applied by the preset) |
| Helpers | `…/lib/og.js`, `…/lib/i18n.js` | OG-card slugs; UI-string translator and locale-from-path |
| Usermaven proxy | `…/worker/analytics.ts` | `createAnalyticsProxy({ key })`: the site's `/um/` Worker route to Usermaven, for its own workspace only, with an optional rate limit; a site that proxies its statistics uses this one, never a copy |
| Contact Worker | `…/worker/contact.ts` + `schema.sql` | POST handler: honeypot, Turnstile, rate limit, D1 log, Resend delivery; `contactCleanup()` for the hourly cron: IP addresses go after a day, stored submissions after 30 days |
| Family palette | `…/styles/family.css`, `…/styles/themes/<product>.css` | opt-in: the stage every .music site shares, the four product keys, and each product's curtain and light |
| Dark mode | `…/components/ThemeHead.astro`, `ThemeToggle.astro`, `…/lib/score-scheme.js` | opt-in: light or dark before the first paint (the visitor's pick, else the system), the header toggle, OSMD scores in the site's dark tokens |
| Newsletter | `…/components/NewsletterForm.astro`, `…/worker/newsletter.ts` | the footer sign-up for a site's Tarvent audience with double opt-in, the notice that says to confirm (and to look in the spam folder), optionally first as a dialog that waits for its button, one reminder for whoever hasn't confirmed a day later, and the deletion of sign-ups still unconfirmed after 30 days; only the form's script signs anyone up, and optionally only after a Cloudflare Turnstile check |
| Languages | `…/components/LanguageMenu.astro`, `…/worker/language.ts` | opt-in: the header's language menu (a pick is kept in the `lang` cookie) and the Worker that sends each visitor to their language |
| Sticky header | `…/components/StickyHeader.astro`, `…/lib/sticky-header.js` | the header element that stays at the top while the page scrolls, the scroll padding that keeps headings and focus below it, `--sticky-header-h` and `visibleTop()` for the site's other sticky bars and scrolling scripts |

Deliberately **not** in the kit: headers, footers, page templates and copy.
Each site owns its pages; the kit owns the plumbing. The one look that lives
here is the .music family palette, because several sites share it: a change
to it should reach phonicscore.com and the product site together. It reaches
a site only through an explicit import. The dark mode and language parts are
the behaviour and markup of two header controls, and `StickyHeader` is the
behaviour of the header itself; how they look is the site's.

## Using it

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import phonicscore from '@phonicscore/astro-kit';

export default defineConfig({
  site: 'https://example.music',
  trailingSlash: 'always',
  build: { format: 'directory' },
  i18n: { defaultLocale: 'en', locales: ['en', 'de'], routing: { prefixDefaultLocale: false } },
  integrations: [
    phonicscore({
      llms: { title: 'Example', summary: 'One sentence on what the site is.' },
      // Out of the sitemap and llms.txt: the contact form's pages.
      sitemapExclude: (page) => page.includes('/message'),
    }),
  ],
});
```

```css
/* src/styles/global.css */
@import 'tailwindcss';
@import '@phonicscore/astro-kit/styles/base.css';

@theme {
  --color-accent: #f78764; /* the kit's one required token: focus rings */
  /* …the site's own palette and type */
}
```

The preset reads `site` and `i18n` from your config, so the sitemap's language
alternates need no extra setup.

`sitemapExclude` receives each page's full URL
(`https://example.music/message/sent/`). A page it returns true for stays out
of the sitemap and out of `llms.txt`: use it for noindex utility pages such as
a form's "message sent" page. The 404 page is left out of both anyway.

### A .music product site

The family palette is "same stage, own curtain": every product keeps
phonicscore.com's stage (the warm dark ground, Bricolage Grotesque and Fragment
Mono, the same token names) and brings its own curtain (`grad-a` → `grad-b`)
and its own light (`accent`). Gold (`highlight`) is the call to action on every
curtain. One import gives a product site all of it:

```css
/* src/styles/global.css */
@import 'tailwindcss';
@import '@phonicscore/astro-kit/styles/base.css';
@import '@phonicscore/astro-kit/styles/themes/stimmt.css'; /* or spielbar, meistern, uben */
```

| Theme | Curtain | Light |
|---|---|---|
| `spielbar` · Berry | `#5c2149` → `#a94f74` | `#e49ac1` |
| `stimmt` · Petrol | `#15444d` → `#2b8482` | `#61c4c1` |
| `meistern` · Navy | `#1f2f5e` → `#4875a4` | `#91b7ea` |
| `uben` | its own Vienna system (Paper, and Night via `data-theme="night"`) | |

In a site made from the starter, the theme replaces the starter's `@theme`
block and the `color`/`background` lines of its `html` rule. The site still
loads its fonts itself (Fontsource, as phonicscore.com does). phonicscore.com
imports `styles/family.css` on its own: the stage and the four keys, which
its family band uses as `text-spielbar`, `text-uben`, `text-stimmt` and
`text-meistern`.

The rules that keep it one family are at the top of `styles/family.css`.
Every contrast pair was checked when the palette was set (2026-09-30): cream
copy is 7:1 or better on the first quarter of each curtain, and each light is
8.4:1 or better on `panel`.

## Share cards

Every page gets a link-preview card: a 1200×630 PNG at `/og/<slug>.png`, which
is where `SeoHead` points `og:image` (X falls back to it). The kit draws the
cards after the build with [astro-og-canvas](https://github.com/delucis/astro-og-canvas)
(canvaskit in WebAssembly, no browser). It reads every built page, and where
`og:image` points at `/og/…png` it writes that file: the title from
`og:image:alt` (SeoHead sets it to `seoTitle ?? title`, without the site-name
suffix), the meta description below it. So new pages, collection entries and
standalone `.astro` pages all get a card with nothing to list, and a card can
never point at a missing file. A card the site ships itself (`public/og/…`, or
its own route) is kept. In `astro dev` the same cards render on request.

On by default (Thomas, 2026-10-16: "every site gets it"), in a neutral look —
graphite, Inter, the site's name from `llms.title` — until the site themes it:

```js
phonicscore({
  llms: { title: 'OSMD for WordPress', summary: '…' },
  ogImages: {
    background: ['#9b32b8', '#902cab', '#6a1b7f'],
    logo: './src/assets/og-mark.svg',
    siteName: { text: 'OSMD for WordPress', font: './src/assets/fonts/poppins-latin-700.ttf' },
    title: { font: './src/assets/fonts/poppins-latin-700.ttf', color: '#ffffff' },
    text: { font: './src/assets/fonts/inter-latin-400.ttf', color: '#f3e1f8' },
  },
}),
```

| Option | Default | |
|---|---|---|
| `background` | `['#1c1c1f', '#2c2c31']` | one hex colour, or several for a top-to-bottom gradient |
| `accent` | none | hex colour of the 12px bar along the bottom edge |
| `logo` | none | `'./path'` or `{ path, width, height }`. SVG is rasterised by resvg at the exact size it is drawn (96px high by default) and its text is set in the card fonts; PNG/JPEG at its own size or `width` |
| `siteName` | `llms.title` when there is no logo | a string, `false`, or `{ text, font, color, size, weight, tracking }`. Next to a logo only when set; its size then defaults to half the logo's height. `tracking` is letter-spacing in em |
| `title` | Inter Bold, 60px, line height 1.15 | `{ font, color, size, weight, lineHeight }` |
| `text` | Inter Regular, 30px, line height 1.4 | the same |

The default Inter has Latin and Latin Extended letters (Polish ą ę ł since
1.16.0; `scripts/make-card-fonts.py`, `test/card-fonts.test.mjs`). A site's own
card fonts need every letter of its languages too: Fontsource's `latin` files
stop at ÿ, so a Polish card set in them shows empty boxes. See "Adding a
language".
| `padding` | `70` | px around the content |

- Colours left out follow the background: light text on a dark ground, dark
  text on a light one.
- **Fonts must be TTF or OTF**: canvaskit cannot read WOFF or WOFF2. Keep them
  in `src/assets/fonts/` (build time only, never shipped). Fontsource ships web
  fonts only; fontTools turns one into a TTF without changing it
  (`pip install fonttools brotli`, then
  `python3 -c "from fontTools.ttLib import TTFont as T; f=T('in.woff2'); f.flavor=None; f.save('out.ttf')"`).
  The weight defaults to the file's own. A variable font draws its default
  instance unless `weight` says otherwise: phonicscore.com names both weights,
  because Bricolage Grotesque's default instance is ExtraBold.
- `ogImages: false` switches the generator off. Pass `ogImages={false}` to
  `SeoHead` as well, or the pages point at cards nobody draws. The reverse is
  safe: a page whose `SeoHead` has `ogImages={false}` gets no card drawn.

## Article pages

`SeoHead` says `og:type` "website" unless a page asks for "article". Two
optional props, passed on to `@jdevalk/astro-seo-graph` under the same names:

| Prop | Type | Becomes |
|---|---|---|
| `ogType` | `'website' \| 'article'` | `og:type`; "website" when left out |
| `article.publishedTime` | `string \| Date` | `article:published_time` |
| `article.modifiedTime` | `string \| Date` | `article:modified_time` |
| `article.authors` | `string[]` | one `article:author` each; the first also `<meta name="author">` |
| `article.section` | `string` | `article:section` |
| `article.tags` | `string[]` | one `article:tag` each |

`article` counts only with `ogType="article"`; on any other page it is
dropped. Times are ISO 8601 strings; a Date becomes `toISOString()`, a
string goes out as it is. Take the values from the page's schema.org Article
node (`datePublished`, `dateModified`), so share tags and structured data
say the same:

```astro
<SeoHead
  {...rest}
  graph={graph}
  ogType="article"
  article={{ publishedTime: '2026-03-02T00:00:00.000Z', modifiedTime: '2026-11-10T00:00:00.000Z' }}
/>
```

A site that passes neither prop gets the same head as before.

## Videos

**Rule (Thomas, 2026-11-18):** every schema.org `VideoObject` on a kit site
carries the three fields Google's video results require, `name`,
`thumbnailUrl` and `uploadDate`, and `uploadDate` is the day the video was
first published, written in the site's source. Without `uploadDate`, Search
Console's Videos report lists the page under a critical issue and the video
stays out of the video results: it happened to sawti.app's three home pages
on 2026-11-18.

The preset checks every page after each build. It reads the page's JSON-LD,
finds each `VideoObject` (in a `@graph`, at the top or nested, such as an
Article's `video`) and **fails the build** when one

- has no `name`, `thumbnailUrl` or `uploadDate`;
- has an `uploadDate` that is not an ISO 8601 time with a time zone
  (`2023-12-10T00:00:00.000Z` and `2023-12-10T10:14:35+01:00` pass,
  `2023-12-10` does not);
- has an `uploadDate` at or after the moment the build started. That is
  `new Date()` in a page: the build's own time, which changes with every
  build (so the weekly update's JSON-LD comparison flags the page every
  week) and says nothing about the video.

The error names each page and node. A build without any `VideoObject` logs
nothing; one with videos logs how many it checked.

Which date: the upload date where the video was published first. Vimeo's
oEmbed answers it as `upload_date`
(`https://vimeo.com/api/oembed.json?url=https://vimeo.com/<id>/<hash>`), and
YouTube shows it under the video. A video that has no earlier home gets the
day it first went online on the site. Keep the date next to the video's file
name, not in a page, so every page that shows the video says the same:

```ts
// src/lib/video.ts
export const productVideo = {
  file: '/video/preview-de.mp4',
  poster: '/video/preview-de-poster.jpg',
  uploaded: new Date('2023-12-10T00:00:00Z'), // Vimeo upload_date of the German cut
};

// in the page's graph, with @jdevalk/seo-graph-core
buildVideoObject(
  {
    url,
    name,
    description,
    isPartOf: { '@id': ids.webPage(url) },
    thumbnailUrl: new URL(productVideo.poster, site).href,
    contentUrl: new URL(productVideo.file, site).href,
    uploadDate: productVideo.uploaded, // a Date becomes toISOString()
    duration: 'PT21S',
  },
  ids
);
```

Google also recommends `description`, `contentUrl` (the file) or `embedUrl`
(the player) and `duration`; the check leaves those to the site. A player
without a `VideoObject` (a Vimeo or YouTube embed that loads on a click) is
not checked: no structured data, nothing for Google to reject. And valid
markup does not promise a video result: Google shows one mainly where the
video is the page's main content, rarely for a product video on a home page.
The markup still has to be valid, or the Videos report flags it.

## Feeds

**Rule (Thomas, 2026-11-19):** "if there is a blog, add a rss feed". A kit
site with a blog serves an RSS feed for every language that has posts, and
every page of that language links it. Feed readers, Slack's RSS app and the
#marketing task (coco `projects/marketing-feed`) learn about new posts
through it. Found when that task was set up: sawti.app had posts in three
languages and no feed, and phonicscore.com had a feed that no page linked.

The preset checks every page after each build. A page whose schema.org
`BlogPosting` is about the page itself (its `@id`, `url` or
`mainEntityOfPage` is the page; a blog index listing posts is not one) must
link, with `<link rel="alternate" type="application/rss+xml">`, a feed in the
build that lists the page's canonical URL. A feed may stop after its newest
posts (christaprameshuber.ch lists 50 of 131): a post dated on or before the
feed's oldest item passes, by the `datePublished` of its `BlogPosting`. Otherwise the
build **fails**, naming each page and what is missing: no feed link, a feed
that is not in the build, a feed on another site, a feed that lists no posts,
or a feed that skips the page while it lists older ones. A build without
posts logs nothing; one with posts logs how many it checked.

The endpoint, one per language with posts (`src/pages/blog/rss.xml.ts`,
`src/pages/de/blog/rss.xml.ts`, …):

```ts
import { rssResponse } from '@phonicscore/astro-kit/lib/rss.js';
import { getPosts, postPath } from '../../lib/posts';
import { site } from '../../site.config';

export const GET = async () =>
  rssResponse({
    title: 'Sawti blog',
    description: 'Singing, the voice and learning to sing with Sawti.',
    site: site.url,
    link: '/blog/',
    self: '/blog/rss.xml',
    language: 'en',
    items: (await getPosts('en')).map((p) => ({
      title: p.data.title,
      link: postPath(p), // the page's canonical URL, trailing slash included
      pubDate: p.data.date, // the day it was first published
      description: p.data.description,
    })),
  });
```

And the link, in the layout so every page of the language carries it:

```astro
<SeoHead {...rest} feeds={[{ href: '/blog/rss.xml', title: 'Sawti blog' }]} />
```

- `link` is the page's canonical URL as SeoHead writes it, or the check
  reports "does not list".
- `pubDate` is the day the post was first published, from its source. A
  date that changes with every build makes readers show old posts as new.
- One feed per language, with that language's posts. A language without
  posts gets no feed, and its pages link none.
- RSS wants an e-mail address in `author`; leave it out rather than invent one.
- A series that is not a blog (guides, release notes) can have a feed the
  same way; the check only looks at `BlogPosting`.
- Any RSS 2.0 or Atom feed passes the check, `@astrojs/rss` included.

## Analytics

Usermaven's script keeps a retry queue for unsent events in localStorage
(`usermaven_offline_queue_default_data`), and Austrian law (§ 165 (3) TKG 2021)
allows storing on a visitor's device without consent only what is strictly
necessary for what the visitor asked for, which a buffer for statistics is not.
So `Analytics` runs a small guard before the loader (`lib/usermaven-guard.js`,
Thomas, 2026-11-17): every write to a key starting with `usermaven_` is
dropped, the queue stays in memory, and entries from earlier visits are
removed. An event that cannot be sent is lost when the visitor leaves the page.

### A visit counts from the first real input

**Rule (Thomas, 2026-12-25, since 1.25.0):** the statistics count people, not
the programs that open a page and do nothing. The page fetches Usermaven's
script ahead, but runs it, and with it sends the page view, only when the
visitor moves the mouse, touches the screen, turns the wheel, clicks or presses
a key (`lib/first-input.js`, `lib/usermaven-loader.js`). Events a script makes
up don't count, and neither does scrolling alone, which programs do too.

What follows from it:

- **Numbers from before and after don't compare.** They fall on the day a site
  takes 1.25.0, because the programs are gone. Note that day wherever the
  numbers are read.
- A person who opens a page, reads what is on the screen and leaves without
  touching anything is not counted. Every page starts anew: remembering the
  input of the page before would need the browser's storage.
- A program that moves a real mouse in a real browser is still counted.
- **A page people only reach by something they did** counts at once: a form's
  thank-you page, the page after a purchase, the page behind a confirm link.
  Goals are often such a page's own page view, and nobody has to touch it.
  Never use it for a page anyone can simply open.

  ```astro
  <Analytics usermavenKey={key} isProduction={isProduction} waitForInput={false} />
  ```

- **A page that finds out in the browser** that a person just did something,
  such as a form that comes back to its own page with `?sent=1`, calls
  `startCounting()` from `…/lib/track.js`.
- **Events wait too.** `track()` can be called at any time; what it gets before
  the first input is sent after it. `{ now: true }` is for the two kinds that
  can't wait: a click that leaves the page, and an event that proves a person by
  itself, such as a purchase the shop reports. Never for an event any page view
  sends.

  ```js
  track('store_click', { store: 'ios' }, { now: true });
  setTimeout(() => location.assign(href), 250);
  ```

- **In a test browser** send a real input before you expect a page view:
  Playwright's `page.mouse.move()` to two different places, or a key.
  `dispatchEvent()` is not one.

On the site's own domain (`trackingHost="/um"`) events go by
`navigator.sendBeacon`, which outlives the page: the first input is often the
tap on a link that leaves it. Without it, WebKit lost the event of a first tap
on a store button 8 times in 8.

## Usermaven proxy

**Rule (Thomas, 2026-11-24):** a site that sends its statistics through its
own domain uses the kit's proxy, `worker/analytics.ts`, never a copy of its
own. There is one version of it, tested here, so a change reaches every site
on its next update and no site keeps an older one.

With the proxy, the visitor's browser talks to the site only. `Analytics`
loads Usermaven's script from `/um/lib.js` and sends events to `/um/…`, and
the site's Worker passes them on:

| Path | Goes to | Answer |
|---|---|---|
| `GET /um/lib.js` | `t.usermaven.com/lib.js` | the script, kept a day by Cloudflare and the browser |
| `POST /um/api/v1/event` | `events.usermaven.com/api/v1/event` | for a 2xx Usermaven's answer as JSON, for a 4xx its status, for anything else 502; never cached, never a cookie |
| `POST /um/api/v1/s2s/event` | `events.usermaven.com/api/v1/s2s/event` | the same, for the script's fallback path |
| any other `/um/` path | nothing | 404 |

What the proxy does and checks on every event:

- **Privacy.** The visitor's IP goes along in `X-Forwarded-For`, because
  Usermaven's cookieless mode counts visitors by a hash of IP address and
  browser, and the Worker itself writes `ip_policy=strict` (Usermaven shortens
  the IP before processing) and `cookie_policy=strict`, whatever the browser
  asked for. No cookie goes up, no `Set-Cookie` comes down. A browser that
  sends the Global Privacy Control signal (`Sec-GPC: 1`) is not counted: the
  proxy answers 204 and forwards nothing.
- **The site's own workspace only.** Every `token` in the query must be the
  site's key (at least one), and so must an `api_key` there, in whatever case
  the name is written. The query that goes upstream is written by the Worker:
  the key and the two policies, nothing else. The body is parsed as JSON (not
  JSON: 400), so escapes are read as what they say. It has to be one event or
  a flat list of events, nested at most 32 deep (`MAX_DEPTH`, counting the
  list and the event; a page view is 3 deep). Each event carries the site's
  key as its own `api_key`, and every field that names a workspace
  (`api_key`, `apiKey`, `write_key`, `token`), at any depth, holds the site's
  key. Anything else answers 403 and nothing goes upstream. What goes
  upstream is the body as checked, serialized again, so Usermaven reads what
  was checked: a field written twice can't name another workspace.
- **Size.** A body over 64 KB answers 413: by its `Content-Length`, and by what
  is read, whatever the header said. So does a request with more than 20
  events (`MAX_EVENTS`); the script sends up to ten.
- **Rate limit, optional.** With a rate-limit binding `ANALYTICS_LIMIT` in the
  env the site passes (`analytics(request, env)`), event requests count per
  visitor address, an IPv6 address by its /64, and over the limit answer 429
  with nothing upstream. The script and refused queries don't count. Without
  the binding there is no limit.
- **Failures.** A redirect from Usermaven is never followed. When Usermaven
  can't be reached or answers a 3xx or a 5xx, the proxy answers 502 without a
  body; a 4xx comes back as its status, without Usermaven's body. None of
  Usermaven's own pages ever comes back under the site's domain.
- **Headers.** Every answer carries `X-Content-Type-Options: nosniff` and
  `Content-Security-Policy: default-src 'none'; sandbox` (`PROXY_HEADERS`),
  whatever the site's `headers` say: nothing the proxy answers is a page.

An event the script sends passes as it is: a JSON array of events whose
`api_key` is the site's key, posted with the site's `token`, goes upstream
with the same bytes (serializing it again changes nothing).
`test/analytics.test.mjs` holds the proxy to all of this, with a page view
captured from a built page.

In the site:

```ts
// worker/analytics.ts
import { createAnalyticsProxy } from '@phonicscore/astro-kit/worker/analytics.ts';
import { SECURITY_HEADERS } from './headers'; // only if the site ships its own public/_headers

export const { isAnalyticsPath, analytics } = createAnalyticsProxy({
  key: 'UMxxxxxxxx', // the workspace key, the same as usermavenKey for Analytics
  headers: SECURITY_HEADERS,
});
```

```ts
// worker/index.ts, before the site's other routes
import { analytics, isAnalyticsPath } from './analytics';

if (isAnalyticsPath(url.pathname)) return analytics(request, env);
```

```jsonc
// wrangler.jsonc, optional: event requests per visitor address and minute
"ratelimits": [
  { "name": "ANALYTICS_LIMIT", "namespace_id": "…", "simple": { "limit": 60, "period": 60 } }
]
```

```astro
<Analytics usermavenKey={key} isProduction={isProduction} src="/um/lib.js" trackingHost="/um" />
```

- `key` is the workspace key, public (it is in every page). The kit holds no
  key.
- `env` is optional: without it, or without `ANALYTICS_LIMIT` in it, nothing
  is counted. The binding's `namespace_id` is a number no other rate limit in
  the Cloudflare account uses, since Workers that share a namespace share its
  counts. 60 a minute leaves room for many visitors behind one address (a
  school, an office): the script sends one request per batch of up to ten
  events.
- `headers` are set on every answer the proxy builds, because
  `public/_headers` reaches only what the static assets serve. Leave it out
  and the answers carry the kit's baseline security headers, the same as its
  `_headers`; a site with its own `public/_headers` passes the same set.
- The Worker has to see `/um/*` before the static assets do: it is in
  `"run_worker_first"` in `wrangler.jsonc` (`"/*"` covers it).
- `astro dev` runs no Worker. Test with `wrangler dev` on a build, and answer
  `/um/api/**` in the test browser, so no test visit reaches Usermaven.

**The workspace setting that hides every proxied event.** Behind the Worker
every event reaches Usermaven from a Cloudflare address, so Usermaven's
Settings → Exclude Traffic → "Exclude proxy traffic from all stats" counts it
as datacenter or proxy traffic and hides it, while the proxy still gets
`200 {"status":"Ok"}`. In a workspace whose site uses the proxy, only "Search
Engine Robots" may be ticked there; VPN, TOR, Datacenter, Public Proxies and
Web Proxies stay unticked. It has hidden every page view of two kit sites
after their move to the proxy. The setting only hides events: unticking
brings the history back. Check it on the day a site goes onto `/um/`, with a
test visit that shows up in Usermaven itself (move the mouse or touch the page:
an untouched page sends nothing).

**The build note.** After every build the preset looks through the site's
`worker/` folder. A file that names `events.usermaven.com` and does not import
`@phonicscore/astro-kit/worker/analytics.ts` gets one warning, naming the
file and this section. The build goes on: sites still carrying their own
module keep building while they move. **In a later release the warning
becomes a build failure**, once the sites use the kit's proxy.

## Contact form cleanup

`createContactWorker` keeps every submission in D1, with the visitor's IP
address and browser, for the rate limit and so that nothing is lost when the
mail fails. `contactCleanup()` keeps that short (Thomas, 2026-11-26, as
sawti.app keeps its messages): once an hour the IP address leaves submissions
older than a day, and submissions older than 30 days are deleted. The mail in
the site's mailbox is not touched.

```ts
// worker/index.ts: the site's own default export around the contact Worker
import { contactCleanup, createContactWorker } from '@phonicscore/astro-kit/worker/contact.ts';

const contact = createContactWorker({ paths: ..., defaultTo: ..., defaultFrom: ... });

export default {
  fetch: (request, env) => contact.fetch(request, env),
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(contactCleanup(env)); // or contactCleanup(env, { ipAfterHours, deleteAfterDays })
  },
};
```

```jsonc
// wrangler.jsonc: hourly, at any minute
"triggers": { "crons": ["23 * * * *"] }
```

Each run writes one `contact-cleanup:` line to Workers Logs with the counts
(never an address or a message), each step runs even if the other fails, and
nothing throws. `0` for `ipAfterHours` or `deleteAfterDays` switches that step
off. The site's privacy page says it in its own words: the IP address for a
day, the stored message for 30 days.

## Newsletter

**Every site's newsletter runs on these two parts** (Thomas, 2026-11-26), the
way opensheetmusiceducation.org built it first (2026-11-17): a form in the
footer, the site's own Worker, Tarvent's double opt-in, one reminder for
whoever doesn't confirm, and after 30 days the deletion of a sign-up that was
never confirmed (Thomas, 2026-11-26).

| Part | Import | What it does |
|---|---|---|
| `NewsletterForm` | `…/components/NewsletterForm.astro` | one email field and a button; after the sign-up a notice in its place: confirm with the link in the mail, look in the spam folder; with `texts.dialogButton` the notice comes first as a dialog over the page, with the typed address, until its button is pressed |
| `createNewsletter` | `…/worker/newsletter.ts` | `POST /api/newsletter` puts the address into the site's Tarvent audience; `newsletterCron()` is the hourly reminder and cleanup |
| `verifyTurnstile`, `turnstileWidget` | `…/worker/turnstile.ts`, `…/lib/turnstile.js` | Turnstile's server check and the widget that loads only when a visitor touches the form; the newsletter uses both, a site's own forms can too |

What happens:

1. The visitor types an address. The form posts it with the page's language
   and a field people don't see (`website`, the honeypot).
2. The Worker checks it: POST only, from the site itself, at most 16 KB, an
   address, the honeypot, sent by the form's script (it asks for JSON), a
   passed Turnstile check if the site turned Turnstile on, and the rate limit
   if the site binds one. Then it calls Tarvent's
   `createContact` in the site's audience with the language and the
   visitor's IPv4 address.
3. The audience requires double opt-in, so Tarvent mails the confirm link.
   The mail's text and sender, and the page its link opens, are set in
   Tarvent.
4. The form puts the notice where the field was and moves the focus to it,
   so a screen reader reads it at once. The notice says to click the link in
   the mail and to look in the spam folder, and names the sender (Thomas,
   2026-11-26: that message has to stand out). With `texts.dialogButton` the
   same words come first in a dialog over the page, with the address that
   was typed, and stay until its button ("OK, I'll check my inbox and spam
   folder") or Escape closes it; then the notice in the page gets the focus
   (Thomas, 2026-12-08: people don't read the hint). Usermaven gets
   `newsletter_signup_sent` with the page's language.
5. Once an hour `newsletterCron()` runs two steps. `doiReminder()` looks for
   the sign-ups of one hour, 24 to 25 hours ago, that are still unconfirmed,
   and has Tarvent send them the same confirm mail again (`resendDoiEmail`).
   Every sign-up falls into exactly one hourly window, so nobody gets a
   second reminder. When all of them got it, they get the tag `confirm
   reminder sent` in Tarvent. Then `deleteUnconfirmed()` deletes the
   sign-ups that are still unconfirmed 30 days later (`deleteContact`, one
   id per call, at most 25 a run; the next hour goes on). Tarvent picks them
   by status and age, and each one is checked again before it goes, so a
   filter Tarvent ever ignored couldn't delete a subscriber. Each step writes
   one line to Workers Logs per run: `doi-reminder:` with the window and the
   contact ids with sent and failed counts, or "none unconfirmed", and
   `doi-cleanup:` with the ids it deleted, or "none".

The answers are JSON for the form's script: `{"ok":true}`, or `{"ok":false}`
with an `error` (`invalid`, `rate`, `challenge`, `failed`, `origin`,
`method`). An address
that is already in the audience gets the same `{"ok":true}` as a new one, so
the form never tells whether someone is subscribed, and so does a filled
honeypot, which sends nothing. So does a post that doesn't ask for JSON: only
the form's script does (`fromFormScript`), and each such post writes one
`newsletter: dropped` line. No log line holds an address.

**Why the script check** (2026-12-08): bots signed strangers' addresses up on
several sites at once, the same address on sawti.app, practicebird.com and
opensheetmusicdisplay.org within days, mostly in bursts of 50 a day. Of 142
posts to opensheetmusicdisplay.org's endpoint from 3 to 8 December, one came
from the form's script (our own test); the rest were the form posted without
it and scripts of their own, from hosting networks. Those strangers got
confirm mails and the reminder they never asked for, and mail filters that
open every link in a mail "confirmed" a few of them, seconds after a mail
went out.

**Why Turnstile** (2026-12-09): the script check held for a few hours. From
8 December a bot drove a real browser, which runs the script: 25 strangers
signed up on practicebird.com and 22 on osmd-wp.com within a day, 21 of them
on both, and practicebird.com's contact form got 26 "Test User" messages
with strangers' addresses. A site that sees this turns Turnstile on:

- the form's `turnstileSiteKey`: the site's public Turnstile site key
  (Cloudflare dashboard → Turnstile, one widget per site, its domain and the
  workers.dev preview as host names, mode "Managed"), and
- the Worker secret `TURNSTILE_SECRET_KEY` of the same widget
  (`npx wrangler secret put TURNSTILE_SECRET_KEY`).

Then a sign-up needs a token that siteverify passed; without one the answer
is `{"ok":false,"error":"challenge"}`, nothing reaches Tarvent, and one
`newsletter: refused` line is written. It fails closed: when siteverify
can't be asked, nobody signs up. The secret without the site key would
refuse everyone, so put the secret in after the form with the site key is
live. In the browser, Turnstile's script loads from challenges.cloudflare.com
only once the visitor touches the form, the widget stays out of sight unless
Turnstile asks for a click (`interaction-only`), a press of the button waits
for the check, and a failed one reads `texts.challenge`. The privacy page
has to name it (Cloudflare checks that a person is sending the form, and our
server passes the visitor's IP address to Cloudflare for it). Locally, use
Cloudflare's test keys: site key `1x00000000000000000000AA` with secret
`1x0000000000000000000000000000000AA` (passes) or
`2x0000000000000000000000000000000AA` (fails); site key
`3x00000000000000000000FF` always asks for the click.

In the site:

```ts
// worker/newsletter.ts
import { createNewsletter } from '@phonicscore/astro-kit/worker/newsletter.ts';
import { locales } from '../src/i18n/locales';

export const { isNewsletterPath, newsletter, newsletterCron } = createNewsletter({ locales });
```

```ts
// worker/index.ts
if (isNewsletterPath(url.pathname)) return newsletter(request, env);

// and in the Worker's scheduled handler:
ctx.waitUntil(newsletterCron(controller.scheduledTime, env));
```

```jsonc
// wrangler.jsonc
"vars": { "TARVENT_ACCOUNT_ID": "…", "TARVENT_AUDIENCE_ID": "…" },
// Hourly, at any minute: a run stands for its full hour.
"triggers": { "crons": ["5 * * * *"] },
// The cron's two lines per run, without a line per request.
"observability": { "enabled": true, "logs": { "invocation_logs": false } },
// Optional: sign-ups per visitor address (IPv4, or the /64 of IPv6).
"ratelimits": [{ "name": "NEWSLETTER_LIMIT", "namespace_id": "…", "simple": { "limit": 5, "period": 60 } }]
```

```astro
---
import NewsletterForm from '@phonicscore/astro-kit/components/NewsletterForm.astro';
---
<NewsletterForm
  lang={locale}
  texts={{
    label: 'Email address',
    button: 'Subscribe',
    sentTitle: 'Almost done: confirm your address',
    sentText: "We've sent you an email with a link. Click it to confirm. Not in your inbox in a few minutes? Look in your spam folder: it comes from newsletter@email.example.com.",
    failed: "That didn't work. Please try again in a moment.",
    invalid: 'Please check the email address.',
    dialogButton: "OK, I'll check my inbox and spam folder",
    // Only with turnstileSiteKey:
    challenge: "The spam check didn't go through. Please try again.",
  }}
  turnstileSiteKey="0x4AAAA…"
  classes={{
    row: '…', input: '…', button: '…', status: '…', sent: '…', icon: '…', sentTitle: '…', sentText: '…',
    dialog: 'rounded-2xl bg-white text-navy backdrop:bg-navy/80', dialogButton: '…',
  }}
>
  <p>You'll get a link to confirm, and you can unsubscribe any time. <a href="/privacy/">Privacy</a></p>
</NewsletterForm>
```

- **The key.** `TARVENT_API_KEY` is a Worker secret (`npx wrangler secret put
  TARVENT_API_KEY`; locally `.dev.vars`). Each site's Worker gets its own key,
  made in the Tarvent app, because keys can't be made over the API and a
  key's rights never change: that audience only, with Audiences → View,
  Contacts → Create, View, Update and Delete, and Tags → Create and View
  (the reminder's tag). A new key starts with every right switched on:
  switch all of them off first. Without the secret or the ids the form
  answers "failed" and the cron logs a line; nothing is sent or deleted.
- **The audience.** Double opt-in on, the confirm action "redirect to URL"
  with the site's confirmed page in English (`/newsletter/confirmed/`): the
  site's language Worker sends each visitor to their language. The confirmed
  page is the site's own, like every page: noindex, and out of the sitemap.
- **The whole audience.** Tarvent's `resendDoiEmail`, `addContactTag` and
  `bulkDeleteContact` without contact ids act on every contact of the
  audience. The kit calls the first two only with the ids it found, never
  with an empty list, and deletes with `deleteContact`, one id per call
  (`test/newsletter.test.mjs` holds it to that).
- **Deleting.** `deleteUnconfirmedAfterDays` (default 30) sets when a
  sign-up that was never confirmed goes; 0 keeps them. It has to come after
  the reminder.
- **Without JavaScript** the form posts as a plain form, and the Worker
  answers `{"ok":true}` without signing anyone up (see "Why the script
  check"). In December 2026 only bots posted that way.
- **The dialog.** It shows only when the site passes `texts.dialogButton`.
  Its icon, title and text take the notice's classes (`icon`, `sentTitle`,
  `sentText`); the address takes `dialogEmail` (bold by default) and the
  button `dialogButton` (default: the form's `button`). `classes.dialog` gives
  the box its colours, corners and padding, and `backdrop:…` the page behind
  it. The kit stacks the parts in a column, centres the box (Tailwind's reset
  takes the browser's `margin: auto` away), keeps it at most 32rem wide and
  2rem narrower than the screen, and keeps it hidden until it opens, whatever
  display class it gets. It is a modal `<dialog>` with
  `role="alertdialog"`, named by its title and described by the address and
  the text; the button is its only control, so it gets the focus. Clicking
  the page behind it does nothing. In a right-to-left page the address stays
  left to right (`<bdi>`). A dialog inside a dark footer usually needs its own
  focus ring colour, such as `[&_:focus-visible]:outline-…`.
- **The privacy page** says it in the site's words: Tarvent Inc. keeps the
  address for us, double opt-in, the one reminder, the deletion after 30
  days, what each newsletter counts.
- **Trying the cron.** `DOI_REMINDER_DRY_RUN=1` in `.dev.vars` makes it log
  the contact ids instead of sending or deleting; run `npx wrangler dev
  --test-scheduled` and open `/__scheduled?cron=5+*+*+*+*`. Wrangler ignores
  a `time=` there, so for a chosen hour call `newsletterCron(time, env)` from
  a small script with `node --experimental-strip-types`.

## Dark mode and languages

Every new PhonicScore site gets the dark mode and the language menu of
musicxml.tools (Thomas, 2026-11-02), so these live here once: one
implementation and one Safari fix for musicxml.tools, opensheetmusicdisplay.org
and opensheetmusiceducation.org. All parts are opt-in, by import. The kit owns
what makes them work; the site passes everything that varies: the labels in
the page's language, its languages and the link to each, the paper colour per
mode, its tokens and the look of the two controls.

### Dark mode

The mode is `data-theme` on `<html>`: the visitor's pick from the toggle,
kept in localStorage `theme` only while it differs from the system, else the
system setting. `ThemeHead` sets it before the first paint, so put it in
`<head>` right after the viewport meta:

```astro
---
import ThemeHead from '@phonicscore/astro-kit/components/ThemeHead.astro';
---
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<ThemeHead themeColor={{ light: '#fbf9f6', dark: '#181614' }} />
```

`themeColor` is the page's ground in each mode, for the browser's own bars
(`theme-color`). The site's global.css holds both modes on the same attribute,
plus a `dark:` variant that follows it:

```css
@custom-variant dark (&:where([data-theme='dark'], [data-theme='dark'] *));

@layer base {
  :root[data-theme='dark'] {
    color-scheme: dark;
    --color-paper: #181614;
    --color-ink: #efe9e0;
    --color-score: #211e1b; /* the ground under scores on screen */
  }
}
```

The toggle goes in the header, in the site's look:

```astro
---
import ThemeToggle from '@phonicscore/astro-kit/components/ThemeToggle.astro';
---
<ThemeToggle label={t('theme.label')} classes={{ button: 'pill w-[2.2rem] justify-center p-0', icon: 'size-[1.1rem]' }} />
```

| Prop | | |
|---|---|---|
| `label` | required | "Dark mode" in the page's language. The button is a switch: pressed in dark mode |
| `classes.button` | none | the button's look |
| `classes.icon` | 1.1rem | the size of the moon and the sun. Which one shows is the kit's |

Scores on screen follow with `lib/score-scheme.js`: in dark mode OSMD draws
in the site's `--color-ink` on its `--color-score` (other token names as
`scoreScheme({ ink, ground })`), and `onSchemeChange` calls back when the mode
changes, so an open score can draw again. Scores for paper (print previews,
downloads) leave it out. A score on a page that scrolls has two more rules:
see [OSMD on a kit site](#osmd-on-a-kit-site).

```ts
import { scoreScheme, onSchemeChange } from '@phonicscore/astro-kit/lib/score-scheme.js';

const osmd = new OpenSheetMusicDisplay(container, { ...options, ...scoreScheme() });
onSchemeChange(() => {
  osmd.setOptions(scoreScheme());
  osmd.render();
});
```

### Language menu

English (or the site's default language) at the root, every other language
under its own prefix with the same paths: `/viewer/` in German is
`/de/viewer/`. The site knows its paths, so it passes each language with the
link to the same page in it, or to that language's home page where the page
doesn't exist (a blog in English only):

```astro
---
import LanguageMenu from '@phonicscore/astro-kit/components/LanguageMenu.astro';

const languages = locales.map((l) => ({
  code: l, // the path prefix and the `lang` cookie's value: "de"
  name: localeInfo[l].name, // in itself: "Deutsch"
  lang: localeInfo[l].htmlLang, // "de", "zh-Hans"
  hreflang: localeInfo[l].hreflang,
  href: localizePath(pageLanguages.includes(l) ? basePath(Astro.url.pathname) : '/', l),
}));
---
<LanguageMenu
  languages={languages}
  current={locale}
  label={t('lang.label')}
  classes={{
    summary: 'pill gap-1.5 max-sm:w-[2.2rem] max-sm:justify-center max-sm:p-0',
    icon: 'size-[1.05rem] shrink-0',
    name: 'max-sm:sr-only',
    list: 'mt-2 min-w-[10.5rem] rounded-xl border border-line-strong bg-surface p-1.5 shadow-lg',
    link: 'rounded-lg px-3 py-2 text-[0.85rem] text-ink hover:bg-surface-deep aria-[current]:font-semibold',
  }}
/>
```

| Prop | | |
|---|---|---|
| `languages` | required | `{ code, name, lang, hreflang, href }` per language, in the menu's order |
| `current` | required | the page's language: its name shows in the summary, its link is `aria-current` |
| `label` | required | "Language" in the page's language, read out before the current one |
| `classes` | none | `menu`, `summary`, `icon` (1.05rem without it), `name` (the current language's name; `max-sm:sr-only` leaves only the globe on phones), `list`, `link` |

The kit's own rules only make it a menu: the list drops down at the right
edge over the page, the summary has no disclosure triangle, the links are
blocks without an underline. They sit in the components layer and have no
specificity, so any class the site passes wins.

A pick goes into the `lang` cookie for a year, and the link keeps the page's
query and hash. Escape, a click elsewhere and tabbing out close the menu.
**Safari never focuses a link on a click or tap**: pressing one moves focus to
nothing (`focusout` with `relatedTarget` null). So the menu closes only when
focus moves to an element outside it; closing on "focus left" hid the link
before the click landed, and the menu was dead in Safari from 2026-10-29 to
2026-10-31 on musicxml.tools. Chrome focuses the link, so check click and tap
changes in Playwright's WebKit too, not only in Chrome.

### Language Worker

`worker/language.ts` sends each visitor to their language before any HTML
goes out: the `lang` cookie always wins; without one, a page in the default
language redirects to the first language of the browser's Accept-Language
that the site has; a page under a prefix is never redirected by the browser's
languages. Clicks within the site (Sec-Fetch-Site same-origin, else the
Referer), crawlers and link previews are never redirected, and neither is a
page that doesn't exist in the target language (it asks ASSETS first). The
redirect is a 302 that no cache keeps.

The redirect never leaves the site. Its new address is the old one with
another language prefix, and what follows the prefix comes from the visitor:
`/de//example.com/` without its `/de` is `//example.com/`, which a browser
reads as another host. So an address with an empty segment (`//`) or a
backslash is never redirected and goes on to ASSETS as it is, a redirect only
names a path that starts with one slash, and the question to ASSETS is put to
the site's own origin. `test/language.test.mjs` holds the redirect to that
(see "Tests").

```ts
// worker/index.ts
import { createLanguageRedirect } from '@phonicscore/astro-kit/worker/language.ts';
import { locales, defaultLocale } from '../src/i18n/locales';

const languageRedirect = createLanguageRedirect({ locales, defaultLocale });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // …the site's own routes first
    return (await languageRedirect(request, env)) ?? env.ASSETS.fetch(request);
  },
};
```

`locales` is every language with the default one; `defaultLocale` (served at
the root) defaults to the first. The Worker has to see pages before the static
assets do: `"run_worker_first": ["/*", "!/_astro/*", …]` in `wrangler.jsonc`,
leaving out the folders that hold only files. `astro dev` runs no Worker:
test the redirect with `wrangler dev` on a build. Headless Chrome's user agent
says "HeadlessChrome" and counts as a bot, so give it a normal one when
testing redirects.

The site's privacy policy names both: `theme` in localStorage (only while the
pick differs from the system) and the `lang` cookie (a year, set only by a
pick in the menu). musicxml.tools has wording Thomas approved (2026-10-29).

### Adding a language

The kit holds no list of languages: each site keeps its own (`locales.ts`,
which its Worker, language menu and sitemap read). Polish, the tenth
language of musicxml.tools, opensheetmusiceducation.org and
opensheetmusicdisplay.org (2026-11-18), showed what a new one needs beyond
its strings:

- **Its code everywhere the site lists languages**: `locales.ts`,
  `i18n.locales` in `astro.config.mjs`, and any script or test with its own
  list (grep for the last language added).
- **Fonts with its letters.** Fontsource's `latin` subset ends at U+00FF, so
  it has no ą ć ę ł ń ś ź ż (nor ő, č, ğ ...). Web fonts: import the
  `latin-ext` CSS too, or add an `@font-face` with Fontsource's latin-ext
  `unicode-range`; a page loads that file only when it has such a letter.
  Share-card fonts take one file per role: merge the `latin-ext` subset into
  the Latin one with fontTools, without its layout tables, so English cards
  keep their pixels (as `scripts/make-card-fonts.py` does here).
- **Its plural forms.** `Intl.PluralRules('pl')` answers `one`, `few` (2 to
  4), `many` (0, 5 to 21) and `other` (fractions): a `{ one, other }` pair
  can't say "5 stron". Give the strings room for the forms the language has,
  or write them so no word depends on a number ("Strony: {n}").
- **PDFs.** jsPDF's built-in fonts know Latin-1 only, and Polish, Czech or
  Turkish letters are outside it: a site that writes PDFs with text has to
  fall back (an image page, or an English line) or embed a font.

## Sticky header

**Rule (Thomas, 2026-11-17):** on every site the header with the main
navigation stays at the top of the window while the page scrolls. Build the
header with `StickyHeader` instead of a plain `<header>`:

```astro
---
import StickyHeader from '@phonicscore/astro-kit/components/StickyHeader.astro';
---
<StickyHeader class="border-b border-line bg-paper">
  <!-- logo, navigation, language menu, toggle: the site's own -->
</StickyHeader>
```

It renders the `<header>` and passes on every attribute (`class`, `id`,
`aria-*`). The kit's rules, in the components layer with no specificity, so
any class of the site's wins:

- **It sticks on screens at least 32rem (512 px) high**, above the page
  (`z-index: 40`). On a phone held sideways (320 to 430 px high) a header takes
  a third of the screen, so there it goes with the page.
- **Scroll padding** on `<html>`: the header's height plus 0.75rem, so a link
  to a heading and keyboard focus land below the header (WCAG 2.4.11, focus
  not obscured), whatever its height in each language and width.
- **An open `LanguageMenu` inside it ends above the screen's bottom edge** and
  scrolls itself: the list moves with the header, so scrolling the page never
  brings its last links into view.

The header needs a ground of its own (`bg-paper`, or a translucent one with
`backdrop-blur`), since the page passes under it.

`lib/sticky-header.js` keeps **`--sticky-header-h`** on `<html>` at the
header's height while it sticks and at `0px` while it doesn't, measured again
when the header or the window changes size. Use it for the site's own sticky
bars, so they stop below the header instead of under it:
`top-[var(--sticky-header-h,0px)]` (with the fallback: a page without the
header, such as an embed, has no value). A sticky bar inside its own scrolling
box (a table head in an `overflow-auto` frame) keeps `top-0`.

A script that scrolls something into view with `window.scrollBy` (scroll
padding doesn't reach it) takes the top of the free window from
**`visibleTop()`**: the header's bottom edge while any of it shows, else 0.

```ts
import { visibleTop } from '@phonicscore/astro-kit/lib/sticky-header.js';

const line = cursor.getBoundingClientRect();
if (line.top < visibleTop()) window.scrollBy({ top: line.top - visibleTop() - 120, behavior: 'smooth' });
```

**A header too tall for phones** lets go there with a class of its own:
below 640 px wide, opensheetmusiceducation.org's header is 167 to 293 px high
(five menu links on two to four rows) and musicxml.tools' 189 to 242 px (the
pills on two or three rows), a quarter of a phone's screen or more, so both
add `max-sm:static`; `--sticky-header-h` then turns 0 there by itself.
osmd-wp.com shows the other way: a one-row menu that scrolls sideways on
phones keeps its header 107 px high there, so it sticks at every width.

## OSMD on a kit site

The kit draws no scores, but several sites put
[OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay)
on a page that scrolls. Two of its options assume a page that stays put. On a
phone, the first makes scrolling stutter at the score, and the second keeps the
reader from scrolling away during playback. Both were found on an iPhone 14 in
November 2026. Both behave the same in OSMD 2.3.1 and OSMD Extended 2.2.1.

### Redraw for a new width only

`autoResize: true` redraws the whole score on every window `resize`, without
looking at the width, then calls `window.scrollTo` to keep the page at the
same share of its height. Phones
fire `resize` each time the browser's toolbar or address bar slides in or out,
and that happens while the reader scrolls. So the page stutters and gets pulled
back as the score goes by.

**Rule:** `autoResize: false`, and redraw when the score's own width changes:

```ts
const osmd = new OpenSheetMusicDisplay(container, { ...options, autoResize: false });
let width = container.clientWidth;
let timer: number | undefined;
new ResizeObserver(() => {
  // The toolbar changes the height only; rotation and a resized window change the width.
  if (container.clientWidth === width) return;
  width = container.clientWidth;
  clearTimeout(timer);
  timer = setTimeout(() => {
    osmd.zoom = zoomFor(width); // the site's zoom for that width, before drawing
    osmd.render();
  }, 200);
}).observe(container);
```

Skip the redraw while no score is loaded yet.

### Follow the cursor without taking the page

OSMD's `followCursor` option (`osmd.FollowCursor`) calls `scrollIntoView` on the
cursor at every note, centring it. While a score plays, each note undoes the
reader's scrolling, so on a phone they can't get back to Pause. Inside an
iframe it can move the page around the frame as well.

**Rule:** keep `followCursor: false`. Scroll from the PlaybackManager
listener's `cursorPositionChanged` instead, with a follower that:

- scrolls only when the cursor reaches a line that is out of view, once and
  smoothly, putting the line about 120 px below the top so the next lines show;
- scrolls only while the reader watches: the cursor's previous position was on
  screen. A reader who scrolled up to the buttons or down to the text is left
  alone, and following starts again once they scroll back to the score;
- holds off for 1.5 s after the reader's own scrolling: `touchmove`, `wheel`,
  scroll keys outside buttons and form fields, and the scroll events right
  after them (the fling after the finger lifts);
- counts as on screen only the part of the window that sticky controls leave
  free, at the top (the sticky header, `visibleTop()`, and musicxml.tools'
  player bar) or the bottom (the rhythm trainer's tap pad), so a line under
  them gets scrolled into view;
- uses `window.scrollBy`, never `scrollIntoView`, so an embed scrolls only its
  own frame;
- measures in `requestAnimationFrame`, so OSMD has already moved the cursor;
- may bring the score into view once when Play is pressed.

opensheetmusiceducation.org's `src/scripts/follow-cursor.ts` does this for the
generator, the choir generator, the rhythm trainer and their embeds.

### Checking it

Test both in WebKit at phone size: Playwright's `webkit` with
`devices['iPhone 14']`. The browser pane in the Claude desktop app gives no
answer while it is hidden: it sends no real `resize` events, runs no
`ResizeObserver` callbacks and draws no animation frames.

- **Toolbar:** change only the height with `setViewportSize` (±80 px) a few
  times. Count new `<svg>` elements in the score container (a
  `MutationObserver`) and calls to `window.scrollTo`: both stay at 0. A width
  change redraws once.
- **Playback:** play a long score (64 measures at 240 bpm) and act as a reader
  scrolling up to the buttons: dispatch `touchmove`, then
  `scrollTo({ behavior: 'instant' })`. Sample `scrollY` every 250 ms: it stays
  where the reader put it, and Pause can be tapped there.

## How changes reach the sites

1. Change the kit, run `npm test`, add a line to `CHANGELOG.md`, bump `version` in `package.json`.
2. Commit, then tag: `git tag v1.2.0 && git push --follow-tags`.
3. In each site: `npm update @phonicscore/astro-kit`, build, commit the lockfile.

Sites depend on a **semver range of tags**, so step 3 takes fixes and features
automatically but never jumps a breaking release:

```json
"@phonicscore/astro-kit": "github:phonicscore/astro-kit#semver:^1.0.0"
```

Step 3 also happens on its own: the weekly dependency update below takes new
kit tags along with everything else.

Versioning rule (semver): **patch** for fixes; **minor** for features — a new
integration, a new component, a safe new default; **major** when any site has
to edit its own code to keep working. Write the migration step for a major
into the changelog. We started at 1.0.0 on purpose: on 0.x, npm reads `^0.1.0`
as "0.1.x only", so a site would never receive 0.2.0.

## Weekly dependency update

Every Monday at 05:00 UTC each site runs `npm update`, which takes every patch
and minor release its ranges allow (Astro, Tailwind, Wrangler, this kit, and
everything they depend on), never a major. The steps live in
`.github/workflows/dependency-update.yml`; a site calls them with a short
workflow of its own (the starter ships it):

```yaml
on:
  schedule:
    - cron: '0 5 * * 1'
  workflow_dispatch:
permissions:
  contents: write
  issues: write
jobs:
  update:
    uses: phonicscore/astro-kit/.github/workflows/dependency-update.yml@main
```

The run installs the site before and after the update with `npm ci`, the way
the hosts do, and builds both. `npm install` only warns about a peer conflict
that makes `npm ci` fail, so a lockfile has to pass `npm ci` here before it
can ship. Then `ci/visual-diff.mjs` compares the two builds:

- every page as a full-page screenshot at 1280 px and 390 px, pixel by pixel,
  rendered offline with motion reduced, animated images (GIF, WebP, PNG,
  AVIF) on their first frame and random numbers that repeat, so a page that
  plays or draws something on load compares as the same;
- every page's metadata (title, meta tags, canonical and alternate links,
  JSON-LD);
- console errors and exceptions that only the new build throws;
- every other file outside `_astro/` (sitemaps, robots.txt, llms.txt,
  `_headers`, share cards), byte for byte; iCalendar files without their
  `DTSTAMP` line, which is the time of the build.

If nothing differs, the update is committed to `main`, which deploys the site.
If anything differs, or the new lockfile does not install or build, the
update waits on a branch `deps/<date>` and an issue, "Dependency update needs
a look", is assigned to `bukaznik` with the report; the before, after and
diff screenshots are the run's artifact. Merge the branch to ship it, or delete it to skip the week.

The run happens on GitHub's servers; no machine of ours needs to be on.

**Majors never ship on their own.** Most of what a major breaks (type checks,
the contact Worker, the deploy) does not show in a screenshot, and an Astro
major has to reach the kit's `peerDependencies` first. So the same run tries
each major the ranges hold back, alone on top of `main`, compares it the same
way, and leaves it on a branch `deps/major-<package>-<line>` with an issue,
"Major update: astro 7 → 8", holding the comparison and the release notes
link. Each major is asked about once: closing its issue skips it.

A major that another package's peer range rules out waits without an issue:
TypeScript 7 next to `@astrojs/check` 0.9, which accepts TypeScript 5 and 6
only, would not even install on the hosts, and there is nothing to decide
until `@astrojs/check` moves. The run tries again each week and asks once it
installs. If the kit's own peer range is what rules a major out, it asks
right away, because the kit has to move first.
To take one, read the release notes (for Astro: the upgrade guide, then
`npx @astrojs/upgrade`), then merge the branch or redo it by hand.

A run takes 2 to 5 minutes per site.

To try the comparison locally, with both checkouts installed:

```sh
ci/compare.sh <site>/before <site>/after out
```

## Tests

`npm test` runs the tests in `test/` with Node alone, which reads the Workers'
TypeScript as it is (Node 22.18 or newer): nothing has to be installed. They
run on every pull request and on `main` (`.github/workflows/test.yml`).

They cover the language redirect (every redirect the sites rely on, and that
no address leads off the site), the default share-card fonts (every letter
of the sites' Latin-script languages), the Usermaven storage guard, run as the
text the page gets, with a stand-in Storage, the rule for the first real input
and the loader that waits for it, run the same way, and the video rule's check over
small pages and a temporary build folder, and the feed writer and the feed
rule's check the same way, the Usermaven proxy with `fetch` replaced (nothing
reaches Usermaven), the proxy note over temporary site folders, and the newsletter sign-up and its
reminder with `fetch` replaced (nothing reaches Tarvent), and the contact form's cleanup over Node's own SQLite with the kit's `schema.sql`. The weekly update compares a
site's pages, not what its Worker answers, so a Worker's behaviour is checked
only here.
`test/` is not part of the package a site installs.

## Rules for this repo

- **Nothing reaches a site unasked.** A URL, a brand colour or a product name
  in the preset or `base.css` would ship to every site; take it as an option
  instead. The family palette is the exception, and it only applies where a
  site imports it. The share cards are the other exception, by Thomas's
  decision (2026-10-16): the generator runs in every site unless it opts out,
  in a neutral look until the site themes it. It only writes the cards a
  page's `og:image` names, and never replaces a file the site ships.
  Accessibility defaults reach every site too (1.7.0: underlined text links,
  long words that break), as long as each one only changes what fails WCAG.
  The "From Vienna with music" sign-off links to https://phonicscore.com on
  every site, by Thomas's decision (2026-10-31), and so does "PhonicScore
  GmbH" in each site's own footer. Privacy defaults reach every site too
  (1.12.0, Thomas's decision of 2026-11-17): Usermaven's script stores
  nothing in the visitor's browser (see "Analytics"). So does the way visits
  are counted (1.25.0, Thomas's decision of 2026-12-25): from the visitor's
  first real input, so programs that only open pages are not counted (see "A
  visit counts from the first real input"). The video check runs on
  every site too (1.15.0, Thomas's rule of 2026-11-18): it changes no output,
  and fails a build only on a `VideoObject` that Google would reject (see
  "Videos"). So does the feed check (1.17.0, Thomas's rule of 2026-11-19): it
  changes no output, and fails a build only on a blog post that no feed it
  links lists (see "Feeds"). So does the proxy note (1.18.0, Thomas's rule of
  2026-11-24): it changes no output and only warns, naming a Worker file that
  carries its own Usermaven proxy (see "Usermaven proxy").
- **No Tailwind Plus code — ever.** This repository is public. The Tailwind Plus
  licence covers using its components in our own projects, not redistributing
  them — and a public package is redistribution. Components built from a
  Tailwind Plus block live in the (private) site repos; the raw export stays on
  the developer's machine and is gitignored here as a second line of defence.
- **Keep the preset's defaults safe to receive unattended.** Anything that could
  change a site's output in a surprising way should be opt-in.
- **Words in `components/` are Tailwind classes for every site.** `base.css`
  scans `../components` so the kit's own utilities get generated, and the
  scanner reads every word there, comments and CSS included: "flex-shrink" in
  a style block or "inline" in a comment adds a rule to every site's CSS,
  whether it uses the component or not. A component's own CSS goes in its
  `<style is:global>`, in the components layer with `:where()`, so only pages
  that render it get it and any site class beats it. Before a release, list
  what the change adds: Tailwind's `Scanner` (`@tailwindcss/oxide`) over the
  old and new `components/`, then the new candidates through each site's
  design system (`__unstable__loadDesignSystem` from `@tailwindcss/node` with
  its global.css, `candidatesToCss`). 1.11.0 adds only `sr-only`, which every
  site uses already.
