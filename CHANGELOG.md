# Changelog

Versions are git tags, and follow semver: patch = fixes, minor = features
(new integrations and safe defaults included), major = a site has to change its
own code. Sites depend on `#semver:^1.0.0`, so every patch and minor reaches
them on `npm update` and no major ever does by surprise.

## 1.25.0 — 2026-12-25

- **A visit counts from the first real input** (`components/Analytics.astro`,
  `lib/usermaven-loader.js`, `lib/first-input.js`; Thomas, 2026-12-25).
  Programs that open a page and do nothing were counted as visitors. Now the
  page fetches Usermaven's script ahead, but runs it and sends the page view
  only when the visitor moves the mouse, touches, turns the wheel, clicks or
  presses a key. **The numbers fall on the day a site takes this version and
  don't compare with those before.** README, "A visit counts from the first
  real input".
- **Check your thank-you pages.** A page people only reach by something they
  did (a form's thank-you page, the page after a purchase or a confirm link)
  should count at once: `<Analytics waitForInput={false}>`, or
  `startCounting()` from `lib/track.js` when only the browser knows. Without
  it such a page keeps working, but a visitor who closes it untouched is
  missing from its goal.
- **`track(event, properties, { now: true })`** for a click that leaves the
  page and for an event that proves a person by itself (a purchase): sent at
  once, without waiting for an input or for the next batch.
- **Events go by `navigator.sendBeacon`** when `trackingHost` is a path on the
  site's own domain, so what a leaving click reports arrives in Safari too. A
  site that set `data-use-beacon-api` itself can drop that code.

## 1.24.0 — 2026-12-09

- **Turnstile for the newsletter, opt-in** (`worker/newsletter.ts`,
  `components/NewsletterForm.astro`, `lib/newsletter-form.js`). The script
  check of 1.23.0 held for a few hours: from 8 December a bot drove a real
  browser, which runs the script, and signed 25 strangers up on
  practicebird.com and 22 on osmd-wp.com within a day, 21 of them on both
  (and filled practicebird.com's contact form 26 times with "Test User").
  A site turns Turnstile on with two things: the form's new
  `turnstileSiteKey` (its public site key) and the Worker secret
  `TURNSTILE_SECRET_KEY`. Then a sign-up needs a token siteverify passed;
  without one the answer is `{"ok":false,"error":"challenge"}`, nothing
  reaches Tarvent, and one `newsletter: refused` line is written. The check
  fails closed: siteverify unreachable refuses too. The form loads
  Turnstile's script only when the visitor first touches it, keeps the
  widget out of sight unless Turnstile asks for a click, and waits for the
  check when the button is pressed early. New: `texts.challenge` (default:
  `texts.failed`) and `classes.turnstile`. A site that passes neither key
  changes nothing.
- **`worker/turnstile.ts`** (`verifyTurnstile`, `TURNSTILE_FIELD`) and
  **`lib/turnstile.js`** (`turnstileWidget`): the server check and the lazy
  widget, for a site's own forms too.

## 1.23.0 — 2026-12-08

- **Only the form's script signs anyone up** (`worker/newsletter.ts`,
  `fromFormScript`). The script asks for JSON (`Accept: application/json`);
  a post that doesn't gets the same quiet `{"ok":true}` as a filled honeypot,
  reaches nothing, and writes one `newsletter: dropped` line. Bots had been
  signing strangers' addresses up on several sites at once: of 142 posts to
  opensheetmusicdisplay.org's endpoint from 3 to 8 December, one came from
  the script, and it was ours. Nothing changes for a site's code; a visitor
  without JavaScript can no longer sign up (README, "Why the script check").
- **The notice as a dialog** (`components/NewsletterForm.astro`,
  `lib/newsletter-form.js`; Thomas, 2026-12-08: people don't read the hint
  about the spam folder). With the new `texts.dialogButton` ("OK, I'll check
  my inbox and spam folder"), the sign-up opens a modal dialog with the
  notice's title and text and the address that was typed, and it stays until
  that button or Escape closes it; then the notice in the page gets the focus,
  as before. New classes `dialog`, `dialogEmail` and `dialogButton`. A site
  that doesn't pass `dialogButton` renders no dialog; only the kit's
  stylesheet gains the dialog's rules.

## 1.22.0 — 2026-12-07

- **The Usermaven proxy checks what opensheetmusicdisplay.org's own copy
  checks** (`worker/analytics.ts`; Thomas, 2026-12-07: harden the kit first,
  so every site gets it on its next update, then move that site onto it).
  Events the script sends pass as before, with the same bytes; what changes
  is what else gets through:
  - The body is one event or a flat list of at most 20 (`MAX_EVENTS`, more:
    413). Each event carries the site's key as its own `api_key`, and every
    field that names a workspace (`api_key`, `apiKey`, `write_key`, `token`)
    holds the site's key, at any depth; anything else answers 403. A `token`
    or `api_key` in the query counts in whatever case its name is written.
    A site whose own events (`track()`) use one of those four names as a
    property would lose them: rename the property.
  - A body nested more than 32 deep (`MAX_DEPTH`; a page view is 3) answers
    403. A fix as well: the check walks the body, and a very deep one ran it
    out of stack, so the Worker failed instead of refusing it.
  - What goes upstream is the checked body, serialized again, so Usermaven
    reads what was checked.
  - Usermaven's redirects are never followed. A 2xx comes back as JSON with
    `Cache-Control: no-store`, a 4xx as its status without Usermaven's body,
    a 3xx or 5xx as 502. The script comes back only from a 200: Usermaven's
    404 stays a 404, anything else is 502.
  - Every answer carries `X-Content-Type-Options: nosniff` and
    `Content-Security-Policy: default-src 'none'; sandbox` (`PROXY_HEADERS`),
    whatever the site's `headers` say.
  - **An optional rate limit:** `analytics(request, env)` with a rate-limit
    binding `ANALYTICS_LIMIT` counts event requests per visitor address (an
    IPv6 address by its /64) and answers 429 over the limit, with nothing
    upstream. A site that keeps calling `analytics(request)` counts nothing.
- **`worker/rate-limit.ts`:** `limitKey()` and the `RateLimit` type, shared by
  the newsletter and the proxy; `worker/newsletter.ts` still exports both. One
  fix on the way: an IPv4 address written as IPv6 (`::ffff:198.51.100.4`)
  counts as that IPv4 address, where before all such addresses shared one
  count.

## 1.21.0 — 2026-12-02

- **`components/Breadcrumbs.astro`: a `label` prop.** The trail's name for
  screen readers (the nav's `aria-label`) was fixed to "Breadcrumb", so a
  page in another language announced an English word. A site now passes the
  word in the page's language: `<Breadcrumbs crumbs={…} label="Brotkrumen" />`.
  Default "Breadcrumb": nothing changes for a site that passes nothing.

## 1.20.0 — 2026-11-26

- **The contact form's cleanup** (`contactCleanup` in `worker/contact.ts`,
  Thomas, 2026-11-26: keep submissions as briefly as sawti.app does). For
  the site's hourly Cron Trigger: the IP address leaves stored submissions
  older than a day, and submissions older than 30 days are deleted
  (`contactCleanup(env, { ipAfterHours?, deleteAfterDays? })`, defaults 24
  and 30, `0` switches a step off). One `contact-cleanup:` line per run with
  counts, never content; each step runs even if the other fails; never
  throws. A site calls it from its `scheduled` handler; nothing changes for a
  site that doesn't. Tests run its SQL on Node's own SQLite with `schema.sql`.

## 1.19.0 — 2026-11-26

- **The newsletter sign-up** (`worker/newsletter.ts`,
  `components/NewsletterForm.astro`), as opensheetmusiceducation.org built
  it (Thomas, 2026-11-26: every site's newsletter the same way).
  `createNewsletter({ locales, endpoint?, remindAfterHours?, deleteUnconfirmedAfterDays?, reminderTag?, headers? })`
  gives the site's Worker:
  - `isNewsletterPath()` and `newsletter()` for `POST /api/newsletter`: the
    address goes into the site's Tarvent audience (`createContact`) with the
    page's language and the visitor's IPv4 address; Tarvent's double opt-in
    mails the confirm link. JSON answers: `{"ok":true}`, also for an address
    that is already there and for a filled honeypot (which sends nothing),
    or `{"ok":false}` with `invalid`, `rate`, `failed`, `origin` or
    `method`. POST only, same origin only, bodies over 16 KB refused, an
    optional rate-limit binding `NEWSLETTER_LIMIT` per IPv4 address or IPv6
    /64. A refused language code signs the address up without it.
  - `newsletterCron(scheduledTime, env)` for an hourly Cron Trigger, two
    steps. `doiReminder()`: the unconfirmed sign-ups of one hour, 24 to 25
    hours ago, get Tarvent's confirm mail once more (`resendDoiEmail` with
    their ids, never without), then the tag `confirm reminder sent`
    (`addContactTag`, only when every mail went out). `deleteUnconfirmed()`
    (Thomas, 2026-11-26): sign-ups still unconfirmed after 30 days are
    deleted, one `deleteContact` per id, at most 25 a run; Tarvent filters
    by status and age and every contact is checked again before it goes.
    One `doi-reminder:` and one `doi-cleanup:` line per run in Workers Logs.
    Neither throws, and `DOI_REMINDER_DRY_RUN=1` only logs.
  No log line holds an email address.
- `NewsletterForm`: one email field and a button, the honeypot, and after the
  sign-up a notice in the field's place that gets the focus: confirm with the
  link in the mail, look in the spam folder (Thomas, 2026-11-26: that
  message has to stand out), with a mail icon. It sends the Usermaven event
  `newsletter_signup_sent` with the page's language. Words through `texts`,
  look through `classes`, the note under the form (privacy link) in the slot.
  Of its words, only `hidden` becomes CSS in a site (Tailwind's scanner over
  the old and new `components/`, through each site's design system), and all
  six kit sites have it already.
- README "Newsletter": what happens, the lines a site needs (the Worker,
  `wrangler.jsonc`, the form), the key and the audience settings.
  `test/newsletter.test.mjs` (39 tests, `fetch` replaced, so nothing reaches
  Tarvent).

Moving a site with its own copy (opensheetmusiceducation.org): replace
`worker/newsletter.ts` and `worker/doi-reminder.ts` with
`export const { isNewsletterPath, newsletter, newsletterCron } = createNewsletter({ locales })`
(its key needs the delete and tag rights, so a new key), and its form with
`NewsletterForm`. `npm test` passes (157, 39 new).

## 1.18.0 — 2026-11-24

- **The Usermaven proxy** (`worker/analytics.ts`). Thomas's rule: a site
  that sends its statistics through its own domain uses the kit's proxy,
  never a copy of its own. `createAnalyticsProxy({ key, headers? })` gives
  the site's Worker `isAnalyticsPath()` and `analytics()` for `/um/`:
  - `GET /um/lib.js`: Usermaven's script, kept a day;
  - `POST /um/api/v1/event` and `/um/api/v1/s2s/event`: forwarded with the
    visitor's IP in `X-Forwarded-For`, no cookies either way, the answer
    never cached; `Sec-GPC: 1` answers 204 and forwards nothing;
  - only the site's own workspace: every `token` and every `api_key` in the
    query is the site's key; the upstream query is written by the Worker (the
    key, `cookie_policy=strict`, `ip_policy=strict`, nothing else); the body
    is parsed as JSON (otherwise 400) and every `api_key` in it, at any
    depth, is the site's key (otherwise 403, nothing forwarded);
  - a body over 64 KB answers 413, by its `Content-Length` and by what is
    read; upstream failures answer 502 without a body; any other `/um/` path
    404.
  Every answer carries the kit's baseline security headers, or the set the
  site passes as `headers`. An event the script sends goes upstream byte for
  byte, as before. The kit holds no key.
- **The proxy note** (`lib/analytics-check.js`, run by the preset after
  every build). A file in the site's `worker/` folder that names
  `events.usermaven.com` and does not import the kit's proxy gets one
  warning, naming the file and the README section. **A warning, not a
  failure:** sites still carrying their own module build as before. A later
  release turns it into a build failure, once the sites have moved.
- README "Usermaven proxy": what the proxy does, the lines a site needs, and
  the Usermaven workspace setting that hides every proxied event ("Exclude
  proxy traffic": only "Search Engine Robots" may be ticked).
  `test/analytics.test.mjs` (38 tests, `fetch` replaced, so nothing reaches
  Usermaven; a captured page view with a neutral key) and
  `test/analytics-check.test.mjs` (5).

Moving a site: replace its own `worker/analytics.ts` with
`export const { isAnalyticsPath, analytics } = createAnalyticsProxy({ key })`
(plus `headers` if it ships its own `public/_headers`); `worker/index.ts`
stays as it is. `npm test` passes (118, 43 new).

## 1.17.0 — 2026-11-19

- **The feed rule** (`lib/feed-check.js`, run by the preset after every
  build). Thomas's rule: "if there is a blog, add a rss feed". A page whose
  schema.org `BlogPosting` is about the page itself has to link, with
  `<link rel="alternate" type="application/rss+xml">`, a feed in the build
  that lists its canonical URL, or the build fails and names the page. A
  feed may stop after its newest posts; it may not skip a newer one.
  Sites without posts see no change. Of the kit sites, phonicscore.com
  (a feed no page linked) and sawti.app (no feed) need their own change
  before they take this version; musicxml.tools and christaprameshuber.ch
  pass as they are.
- **`lib/rss.js`**: `rss()` and `rssResponse()` write an RSS 2.0 feed for an
  Astro endpoint, newest item first, links made absolute, text escaped. No
  dependency.
- **`SeoHead` takes `feeds`** (`{ href, title }[]`), one
  `<link rel="alternate" type="application/rss+xml">` each. A page that
  passes none gets the same head as before.
- README "Feeds"; `test/feeds.test.mjs`.

## 1.16.0 — 2026-11-18

- **Polish on the share cards.** The default card fonts
  (`assets/fonts/inter-latin-400.ttf`, `inter-latin-700.ttf`) were
  Fontsource's Latin subset, which ends at ÿ: a Polish title came out with
  empty boxes for ą ć ę ł ń ś ź ż (French Ÿ was missing too). Each now has
  Fontsource's Latin Extended letters added (`@fontsource/inter` 5.3.0),
  for Polish, Czech, Hungarian, Turkish and the rest. The Latin glyphs,
  metrics and kerning stay as they were, and the added letters come without
  their layout tables, so an English or German card draws exactly the same
  pixels as before (checked: two cards, 0 of 1,008,000 pixels differ; with
  the merged kerning "in your" moved by two pixels). `scripts/make-card-fonts.py`
  makes them; `test/card-fonts.test.mjs` checks every letter of the sites'
  Latin-script languages in both files (it fails on 1.15.0).
- **README, "Adding a language"**: what a site needs for a new language
  beyond its strings (its code in every list, fonts with its letters, its
  plural forms, PDFs), from adding Polish to musicxml.tools,
  opensheetmusiceducation.org and opensheetmusicdisplay.org.

## 1.15.0 — 2026-11-18

- **The video rule** (`lib/video-check.js`, run by the preset after every
  build). Thomas's rule for every site: a schema.org `VideoObject` carries
  `name`, `thumbnailUrl` and `uploadDate`, the day the video was first
  published, set in the site's source. The build fails, naming each page and
  node, when one lacks a field, has an `uploadDate` without a time zone, or
  one at or after the build's start (`new Date()` in a page). Found on
  sawti.app the same day: Search Console listed its three home pages under
  "Missing field 'uploadDate'", a critical issue in the Videos report.
  The check changes no output; a site without `VideoObject` sees nothing.

Checked with sawti.app's build on this version: as it is now (with upload
dates) it passes and logs three videos; without `uploadDate`, and with
`uploadDate: new Date()`, the build fails and names the three home pages.
Of the eleven kit sites only sawti.app carries a `VideoObject` today
(christaprameshuber.ch and communicartists embed players without one), so
the release fails no site's build. `npm test` passes (64, 10 new).

## 1.14.0 — 2026-11-17

- **The header stays at the top** (`components/StickyHeader.astro`,
  `lib/sticky-header.js`). Thomas's rule for every site: the header with the
  main navigation stays in reach while the page scrolls. `StickyHeader` is the
  `<header>` element with that behaviour; it passes on every attribute and has
  no look of its own. Opt-in, by using it:
  - sticks on screens at least 32rem high (not on a phone held sideways);
  - scroll padding on `<html>` of the header's height plus 0.75rem, so links to
    headings and keyboard focus land below it (WCAG 2.4.11);
  - an open `LanguageMenu` inside it ends above the screen's bottom edge and
    scrolls itself;
  - `--sticky-header-h` on `<html>`: the height while it sticks, else 0px, for
    the site's other sticky bars;
  - `visibleTop()` for scripts that scroll with `window.scrollBy`.

Checked in Playwright (Chromium 1280×800 and 768×1024, WebKit iPhone 14) on
opensheetmusiceducation.org, musicxml.tools and osmd-wp.com with this
version: links to headings and keyboard focus land below the header, the
sites' own sticky bars stop right below it, the last language in an open
menu is reachable, the header goes with the page at 1280×450. `npm test`
passes (54); the change adds 48 Tailwind candidates, none of which makes CSS
in the design systems of those three sites or the starter.

## 1.13.0 — 2026-11-17

- **Article pages can say so** (`components/SeoHead.astro`). Every page said
  `og:type` "website", also guides and posts whose schema.org graph holds an
  Article. Two optional props, passed on to `@jdevalk/astro-seo-graph`'s
  `Seo` under its own names:
  - `ogType?: 'website' | 'article'`, "website" when left out, as before;
  - `article?: { publishedTime?, modifiedTime?, authors?, section?, tags? }`,
    only with `ogType="article"`: the `article:published_time`,
    `article:modified_time`, `article:author`, `article:section` and
    `article:tag` tags. Times are ISO 8601 strings or Date objects (a Date
    becomes `toISOString()`). The first author also becomes
    `<meta name="author">`, which is how the underlying component works.

  The underlying component's other options (`profile` and `book` types,
  `expirationTime`, `articlePublisher`) stay out until a site needs them.

Checked on a local build of sawti.app: with kit 1.12.0 and with this
version, the site's code unchanged, all 406 files of the build (64 pages) are
byte for byte the same. With the site passing the props, its 32 guides and
posts say "article" with the times of their Article node, and nothing else
in the build changes. `npm test` passes (47); the change adds 17 Tailwind
candidates, none of which makes CSS in sawti.app's design system.

What a site sees on update: nothing. A site that wants the type passes the
two props from its Article data (see "Article pages" in the README).

## 1.12.0 — 2026-11-17

- **Usermaven stores nothing in the browser** (`lib/usermaven-guard.js`,
  `components/Analytics.astro`). Usermaven's script keeps a retry queue in
  localStorage, `usermaven_offline_queue_default_data`: every event is written
  there on its way out, and events it could not send stay there for the next
  page. § 165 (3) TKG 2021 allows storing on a visitor's device without consent
  only what is strictly necessary for what the visitor asked for, and a buffer
  for statistics is not, so Thomas decided on 2026-11-17 that the queue stays
  in memory on every kit site. `Analytics` now runs a guard in the same inline
  script, before the loader:
  - a write through `Storage.prototype.setItem` to a key starting with
    `usermaven_` does nothing; every other key (`theme`, `um_exclusion`, a
    site's own) is stored as before. It never assigns to `localStorage`
    itself, which would store an item;
  - every `usermaven_offline_queue_*` entry from earlier visits is removed once;
  - it never throws (no storage, blocked site data, private mode) and runs
    once per page however often `Analytics` renders.

  The script's own switch, `disableEventPersistence`, reaches only its main
  store, not the queue, and its script tag has no data attribute for it (the
  list it reads is fixed), so the guard covers both. The script is built for a
  failing storage: the queue lives in memory and the storage only mirrors it.
  What changes for a visitor: an event that cannot be sent (offline, a blocked
  request) is sent when the page is back online, and lost when the visitor
  leaves the page first; before, the next page sent it. The guard is a string,
  so the site's bundler cannot rewrite it and the page gets exactly the code
  the tests run. No prop turns it off: the decision covers every site.
- **Tests** (`test/usermaven-guard.test.mjs`): the guard as the page's text,
  with a stand-in Storage. A `usermaven_` write is dropped, other keys are
  stored, old queue entries are removed and nothing else is, missing or
  throwing storage does not throw, a second run does not wrap twice.

Checked on a local build of sawti.app (`wrangler dev`, Playwright, every event
request answered in the browser): after a page load and a store click no key
starting with `usermaven_` is left, against one on 1.11.2; a planted queue
entry is removed and its event not sent, where 1.11.2 sent it; `theme` and the
`lang` cookie work as before; no new console messages.

What a site sees on update: nothing in its code. The production build gets
one more statement in the inline script of every page; the weekly update
builds without the production setting, so it has no loader to compare and
takes 1.12.0 as "no visible change", and the deploy that follows brings the
guard. A privacy page that names `usermaven_offline_queue_...` should drop
that passage when the site takes 1.12.0.

## 1.11.2 — 2026-11-17

- **The language redirect never leaves the site** (`worker/language.ts`). It
  was an open redirect: for a visitor whose `lang` cookie held the default
  language, `/de//example.com/` answered 302 with `Location: //example.com/`,
  which a browser reads as the host example.com. The redirect takes the
  language prefix off and keeps the rest, here `//example.com/`. Its question
  to ASSETS, whether that page exists, resolved the rest against the request's
  URL and so named another host; ASSETS answers by the path alone, `/` exists,
  and the redirect went out. A cookie for another language, or none, never
  left the site: those redirects put a prefix in front. Found in the review of
  the sawti.app Worker (2026-11-16). Now:
  - an address with an empty segment (`//`) or a backslash is never
    redirected. It goes on to ASSETS as it is, which sends it to the address
    with single slashes (307, same site) or shows the 404 page;
  - a redirect only goes out if its path starts with exactly one slash and
    holds no backslash;
  - the question to ASSETS takes the site's origin and sets the new path on
    it, which cannot change the host.

  No page's redirect changes.
- **Tests, the kit's first** (`test/language.test.mjs`, `npm test`): Node runs
  them alone and reads the Worker's TypeScript as it is (22.18 or newer), so
  nothing has to be installed. `.github/workflows/test.yml` runs them on every
  pull request and on `main`. 168 addresses of the kind above, each for nine
  kinds of visitor, with an ASSETS that answers as Workers static assets do
  and one that says yes to anything: no answer leads off the site. And the
  redirects the sites rely on, one by one. Against 1.11.1 the four tests about
  leaving the site fail and the other 35 pass.

What a site sees on update: nothing in its build, because the Worker is not
part of `dist`. The weekly update takes 1.11.2 as "no visible change", and the
deploy that follows brings the fix. A site that uses `createLanguageRedirect`
should not wait for Monday: run its "Dependency update" workflow by hand, or
`npm update @phonicscore/astro-kit` and deploy.

Verified in the Workers runtime too (wrangler 4.158.0, a small site with the
sites' `assets` settings, 16 addresses for 4 kinds of visitor, sent with
`curl --path-as-is`): on 1.11.1 five of the 64 answers led to example.com, on
1.11.2 none, and the other 59 answers are the same on both.

## 1.11.1 — 2026-11-13

- **Focus ring on `summary`** (`styles/base.css`): the base ring covered `a`,
  `button`, `input`, `textarea`, `select` and `[tabindex]`, not `summary`. So
  the LanguageMenu's button, and any other `<details>` toggle, showed the
  browser's thin default ring on every kit site instead of the site's 3 px
  accent ring. Found in the opensheetmusiceducation.org pre-switch check
  (2026-11-13). The default ring was visible, so axe passed either way; now it
  matches every other control. Same layer and zero specificity as before, so a
  site's own focus classes still win; no site gains a utility.
  opensheetmusiceducation.org carries the same rule in its `global.css` until
  it takes 1.11.1 (site PR #15), then drops it.

## 1.11.0 — 2026-11-02

Dark mode and the language menu of musicxml.tools, as opt-in parts. Thomas
decided on 2026-11-02 that every new PhonicScore site gets both (OSME
relaunch plan, decision 9). musicxml.tools, the opensheetmusicdisplay.org
relaunch and opensheetmusiceducation.org each carried a copy; now they share
one implementation and one Safari fix. What varies per site is a parameter:
the labels, the languages and their links, the paper colour per mode, the
tokens and the look. README, "Dark mode and languages".

- **`components/ThemeHead.astro`**: light or dark before the first paint. Its
  script in the head sets `data-theme` on `<html>` from the visitor's pick
  (localStorage `theme`), else the system setting, and points the
  `color-scheme` and `theme-color` metas at that mode. `themeColor` takes the
  page's ground in each mode; the meta keeps both values, so the toggle needs
  no second copy of them.
- **`components/ThemeToggle.astro`** with **`lib/theme.js`**: the header's
  moon and sun. The pick is kept only while it differs from the system;
  toggling back follows the system again, and other open tabs follow.
  `label` is "Dark mode" in the page's language; `classes` the look. The kit
  shows the right icon by `data-theme`, so a site needs no dark variant for it.
- **`lib/score-scheme.js`**: `scoreScheme()` gives OSMD its dark mode in the
  site's `--color-ink` on its `--color-score` (other names as options),
  `onSchemeChange()` calls back when the mode changes.
- **`components/LanguageMenu.astro`** with **`lib/language-menu.js`**: the
  header's language menu, a disclosure with one link per language, each named
  in itself. The site passes the languages with their links, the current one
  and the label. A pick goes into the `lang` cookie for a year, query and hash
  stay. With the Safari fix from musicxml.tools (4f7b349, 2026-10-31): Safari
  never focuses a link on a click or tap, so the menu closes only when focus
  moves to an element outside it, and on `pagehide`.
- **`worker/language.ts`**: `createLanguageRedirect({ locales, defaultLocale })`,
  the redirect to the visitor's language before any HTML goes out. The `lang`
  cookie wins, else the browser's first language the site has, on pages in the
  default language only; never for clicks within the site, crawlers, link
  previews or a page missing in that language. The cookie may now hold any of
  the site's codes, not only two letters, for a later `zh-hant`.
- The components carry their own few rules (`<style is:global>`, components
  layer, `:where()`), so only pages that render them get them, and every site
  class wins over them.

What a site sees on update: nothing until it imports a part. No site gains a
CSS rule either: Tailwind scans the kit's `components/` for every site, and
the only utility the new files name is `sr-only`, which all seven sites use
already (checked with Tailwind's scanner against each site's own theme).
musicxml.tools, unchanged, builds byte for byte the same on 1.11.0 as on
1.10.0 (699 files).

Verified with musicxml.tools switched to the parts (its branch
`kit-dark-mode-and-languages`), against its main on 1.10.0:

- all 312 pages as full-page screenshots at 1280 and 390 px, in light and in
  dark: no difference (`ci/visual-diff.mjs`, which also compares metadata,
  console errors and the 350 other files);
- the header in 200 states (menu closed and open, hover, keyboard focus;
  Chromium and WebKit, desktop and phone, light and dark): the same pixels and
  every computed style of every element the same;
- 56 checks of the menu and the toggle in WebKit and Chrome, desktop by mouse
  and phone by touch, the same on both: all nine picks with query and hash,
  the English-only blog, a press elsewhere, Escape, Tab through and out, Enter
  on a link, Back, the toggle and its storage, the system switch, a second tab;
- the viewer's and the player's score in dark, toggled to light and back:
  the same pixels;
- the language Worker in `wrangler dev`: 46 requests, the same status,
  Location, Cache-Control and Vary;
- the HTML of all 312 pages differs in 8 kinds of change, all in the two
  controls and the theme head; `astro check` 0 errors, build clean.

## 1.10.0 — 2026-10-31

- **`FromVienna` links to https://phonicscore.com** on every site (Thomas,
  2026-10-31). `class` now goes on the link instead of the image: a site sizes
  it as before (`w-24`) and the artwork fills it, and a light/dark switch
  (uben.music shows both inks) hides the link itself, so no invisible link
  takes keyboard focus. The rules have no specificity, so a site's classes
  win; without a class the link is `width` px wide. The alt text names the
  company: "PhonicScore: From Vienna with music". Each site links "PhonicScore
  GmbH" in its own footer to the same address.

## 1.9.0 — 2026-10-29

- **`track()` sends custom events to Usermaven** (`lib/track.js`), for goals
  and funnels: a file opened, a result downloaded. It calls the
  `window.usermaven` queue that `Analytics` sets up, so events take the page
  views' way (a site's own-domain proxy included), and it does nothing in the
  dev server, previews and local builds. Properties stay values from a short,
  fixed list, never personal data. musicxml.tools counts six steps in its
  tools with it.

## 1.8.0 — 2026-10-26

- **`Analytics` works with Usermaven's current script.** The script now reads
  its settings from data attributes on its own tag and starts itself; the kit's
  `usermaven("init", …)` call went nowhere, so no site could have counted a
  visit (none had a key set yet). The loader sets `data-key`,
  `data-tracking-host`, `data-autocapture`, cookieless
  `data-privacy-policy="strict"` and `data-ip-policy="strict"` (Usermaven
  drops the last part of the IP address before processing).
- **`Analytics` takes `src` and `trackingHost`** for a proxy on the site's own
  domain, so the browser makes no third-party request: musicxml.tools serves
  `/um/lib.js` and `/um/api/…` from its Worker. Defaults are Usermaven's hosts.

## 1.7.0 — 2026-10-26

Accessibility defaults. axe-core (WCAG 2.2 AA and best practice) on every
page of musicxml.tools, uben.music, phonicscore.com and osmd-wp.com found the
same problems on each site, and they came from the kit or from the Tailwind
reset the kit sets up. These are safe defaults rather than options because
each one only changes what fails WCAG today.

- **`styles/base.css`: links in running text are underlined.** Tailwind's
  preflight sets `text-decoration: inherit` on every link, so a link inside a
  paragraph stood out by its color alone, at 1.07:1 to 2.9:1 against the text
  around it where WCAG asks for 3:1 or a second cue (axe:
  `link-in-text-block`, 34 links on uben.music, 23 on osmd-wp.com). The new
  rule underlines links without a class attribute,
  `a:where([href]:not([class]))`: Markdown writes text links that way, while
  buttons, menus and cards carry classes. It has the preflight rule's
  specificity and comes after it, so a site's own `a` rules still win.
- **`styles/base.css`: long words break.** `html { overflow-wrap: break-word }`:
  a word wider than its line, such as an email address or a German compound
  at heading size on a phone, breaks instead of pushing the page sideways
  (WCAG reflow: no horizontal scrolling at 320px). Only a word that cannot
  fit a line on its own is broken.
- **`styles/base.css`: the media split holds its phone column to the page.**
  Below 768px `.prose .media-split` had no column template, and the implicit
  column grew to the longest word in it: "OpenSheetMusicDisplay" in a heading
  pushed phonicscore.com's /solutions/ 14px past a 320px screen. It now has
  `grid-template-columns: minmax(0, 1fr)`; where nothing overflowed, nothing
  moves.
- **`components/Breadcrumbs.astro`: links at full contrast by default.** The
  default dimmed the site's link color with `opacity-70`: osmd-wp.com's purple
  came out at 3.63:1 and musicxml.tools' blue at 2.77:1, where text needs
  4.5:1. Ancestors now keep the site's link color at full strength and
  underline on hover (`no-underline hover:underline`). A site that passes
  `classes` sees no change.

What a site sees on update:
- uben.music: underlines under the text links of its legal pages and its 404
  page. Its breadcrumbs: none on the site.
- osmd-wp.com: underlines under its text links (legal pages, account, pricing,
  welcome, the demo's credits), and the breadcrumbs on imprint, privacy and
  terms in the full purple (#902cab, 6.7:1) instead of 70% of it.
- phonicscore.com: its prose links were underlined already; the link on the
  404 page gets one. Its breadcrumbs pass their own classes and stay. On
  /solutions/ and /de/produkte/ at 320px, the media split stops overflowing.
- musicxml.tools: no visible change. It underlines every link itself and
  passes its own breadcrumb classes.
- The starter: underlines under classless links in text, breadcrumbs in the
  full link color.
- Long words break only where they overflowed before.

Verified with axe-core 4.14 on production builds, each site on this version
plus its own fixes (branch `accessibility-pass` in each repo): 0 violations on
all 27 pages of uben.music (Paper and Night, 1280 and 375px) and on all 9 of
osmd-wp.com (1280, 800 and 375px, the score demo loaded as well). On
phonicscore.com's 64 pages the one rule left is heading order on six service
pages, which needs a design call. No page of the three scrolls sideways at
the widths checked, from 320 to 1280px.

The uben theme puts labels on green in white, on a darker green, as the UBEN
Design System does since its version 13 and the iOS app since its Vienna step 1
(Thomas: "dunkleres grün mit weißer schrift passt", and for the site's
primary button "grün sieht bei beiden super aus").

- **`styles/themes/uben.css`**: new `--color-brand-deep` (`#5c694c`) for green
  fills that carry a label, so `bg-brand-deep` and its kin exist.
  `--color-on-brand` turns from black to white: 5.9:1 on `brand-deep`, the
  same in Paper and Night. `--color-brand` (`#6c7c59`, RAL 6011) stays for
  patterns, the grid and states; black (4.7:1) and white (4.5:1) only just
  pass on it, so nothing small sits there.

What a site sees on update: only sites that import `themes/uben.css`, which
today is uben.music alone. Nothing on its pages used `on-brand`, so nothing
moves until a rule asks for the new tokens; its primary button does, in its
own global.css.

## 1.5.1 — 2026-10-16

llms.txt now leaves out the pages a site keeps out of its sitemap. Its filter
dropped only the 404 page, so `sitemapExclude` stopped at the sitemap and
noindex utility pages were still listed for generative engines: osmd-wp.com's
/welcome/ (after the Freemius checkout) and /update-payment/ (failed-payment
recovery).

- **`index.js`**: the llms.txt filter drops the 404 page and every URL
  `sitemapExclude` returns true for. It hands `sitemapExclude` the URL in the
  form the sitemap filter gets (`new URL(…).href`, which percent-encodes a
  path such as `/de/über/`), so one rule matches a page in both places.
- README, `index.d.ts` and the JSDoc: `sitemapExclude` covers llms.txt too.

What a site sees on update: llms.txt loses the pages its sitemap already
leaves out. osmd-wp.com: /welcome/ and /update-payment/. phonicscore.com: the
four contact-form pages (/message/, /message/sent/, /de/message/,
/de/message/gesendet/). uben.music: nothing, because its own `seo.llmsTxt`
replaces the kit's; with 1.5.1 its `sitemapExclude` alone drops the same
pages, so that override can go. The starter: nothing, it has no /message pages.

Verified: osmd-wp.com built with this version lists 6 pages in llms.txt
instead of 8, without /welcome/ and /update-payment/: the same six as its
sitemap. Sitemap and built files unchanged, `astro check` clean. On
uben.music's 20 built pages, the kit's filter with its `sitemapExclude` keeps
exactly the 16 its override keeps.

## 1.5.0 — 2026-10-16

The sign-off now reads "From Vienna with music" (Thomas: "change the footer
claim from From Vienna with Love to FROM VIENNA WITH MUSIC … on all sites").

- **`assets/from-vienna-with-music.svg`** and **`-dim.svg`** replace the
  "with love" files. The cathedral is untouched. The caption is outlined again
  from DIN Condensed Bold with the font's kerning; that setting reproduces
  the old caption to within 0.005 units. "WITH MUSIC" is one letter longer, so
  the line is set at 12.31 instead of 13 units to keep the old width, edges and
  baseline. The artwork stays 100 × 83, so no site's layout moves.
- **`components/FromVienna.astro`**: new files, alt text "From Vienna with
  music". Every site that places `<FromVienna />` shows the new caption after
  `npm update`.

## 1.4.0 — 2026-10-16

Share cards for every site, on by default. Thomas: "move the card generator
into the kit … I even prefer to add it as default, so every site gets it".

- **`lib/og-cards.js`**: after the build the kit reads every page, and where
  `og:image` points at `/og/<slug>.png`, as `SeoHead`'s does, it writes that
  card: 1200×630, drawn by astro-og-canvas (canvaskit, no browser), the title
  from `og:image:alt` (the page title without the site-name suffix) and the
  meta description below it. Ported from phonicscore.com's own route
  (`src/pages/og/[...route].png.ts`): same renderer, same layout and sizes.
  What changed is how pages are found: from the built HTML instead of a list
  in each site, so collection entries and standalone `.astro` pages all get a
  card with nothing to maintain, and no tag points at a missing file.
  `astro dev` renders the same card on request.
- **`ogImages` option** themes it: `background` (one colour or a gradient),
  `accent` (bar along the bottom), `logo` (SVG rasterised by resvg-wasm, its
  text set in the card fonts; or PNG/JPEG), `siteName`, `title` and `text`
  (TTF/OTF; family and weight are read from the file), `padding`. With nothing
  set: graphite, Inter (OFL, in `assets/fonts/`, latin subset), the name from
  `llms.title`. `ogImages: false` switches the generator off.
- A card the site ships itself (`public/og/…`, or its own route) is kept, so
  phonicscore.com's route and the kit can't fight over a file.
- New dependencies: astro-og-canvas, @resvg/resvg-wasm (WebAssembly, no native
  binary, so the build is the same on macOS, Cloudflare and Alpine), entities.
- What a site sees on update: cards for every page whose `og:image` points at
  `/og/`. Sites made from the starter so far pass `ogImages={false}` to
  `SeoHead`; they get no cards until they drop that prop, since no card is
  drawn that no page points at.
- README: the "Share cards" section; the rule "nothing reaches a site unasked"
  now names this exception.

Verified: phonicscore.com with its route removed and the kit drawing its cards:
57 of 62 PNGs byte-identical to its own build; the other five (404 and the
four contact-form pages) now carry those pages' own title and description,
where the route had hand-written text. osmd-wp.com (7 pages), uben.music (20)
and the starter (5): every page's og:image points at a 1200×630 PNG that
exists, `astro check` clean. Cards from `astro dev` are byte-identical to the
built ones.

## 1.3.0 — 2026-10-02

The "From Vienna with love" sign-off, for the bottom of every PhonicScore page.

- **`components/FromVienna.astro`** with `assets/from-vienna-with-love-dim.svg`
  and `assets/from-vienna-with-love.svg`: St. Stephen's Cathedral in a circle
  over the caption, rebuilt from the 2021 artwork on opensheetmusicdisplay.org.
  The caption was live text in DIN Condensed, which only Apple devices have;
  elsewhere it fell back to a wide serif and was cut off after "VIENNA". It is
  now outlined at the original positions. The light shape that painted over
  the circle behind the cathedral is now a mask, so the badge sits on any
  ground. Two inks: dim for dark grounds (the default), the original warm grey
  for light ones; 11 KB each, lazy-loaded through `astro:assets`.
- Nothing changes for a site until it places the component.

## 1.2.0 — 2026-10-01

The .music family palette: same stage, own curtain. Opt-in, so no site
changes unless it imports a file.

- **`styles/family.css`**: the stage every family site shares (phonicscore.com's
  night, panel, panel-2, edge, chalk, dim, cream and gold, plus Bricolage
  Grotesque and Fragment Mono), three new shared tokens (`miss`, `score`,
  `score-ink`), the four product keys (`spielbar`, `uben`, `stimmt`,
  `meistern`) and the curtain utility `.bg-brand-gradient`.
- **`styles/themes/spielbar.css`, `stimmt.css`, `meistern.css`**: the stage plus
  each product's curtain (`grad-a` → `grad-b`) and light (`accent`,
  `accent-hover`, `on-accent`); one import per product site.
- **`styles/themes/uben.css`**: the UBEN Design System v2 colours and families,
  Paper and Night. Night redeclares the alias tokens (`link`, `affirm`,
  `negate`), which would otherwise keep their Paper colours inside a Night
  section; the focus ring is signal blue, because the kit's default takes
  `--color-accent` and Klimt gold is 2.5:1 on cream.
- README: the rule on brand values now reads "nothing reaches a site unasked";
  the family palette is the one look kept here, as opt-in files.

Verified: each theme built with Tailwind 4.3 from a local copy of the kit,
then checked in Chrome (ground, curtain, light, gold, focus ring; UBEN's Night
links, check marks and focus ring).

## 1.1.2 — 2026-09-30

A fix every site should take before analytics goes live.

- **Analytics never ran.** The Usermaven loader was written as `{`…`}` inside
  `<script is:inline>`. Astro emits script content as raw text, so the browser
  got a block holding an unused string: `window.usermaven` stayed undefined and
  the library never loaded — in every build since the snippet was first written,
  before the kit existed. The loader is now a plain string injected with
  `set:html`, and the key goes in through `JSON.stringify` with `<` escaped.
  Verified by executing the rendered script: the library is injected, and the
  cookieless `init` and the `pageview` are queued; a key containing
  `</script><script>` stays inert data. No data was lost — no site had a
  Usermaven key set yet.

## 1.1.1 — 2026-09-30

Documentation and repository hygiene only; no change to what sites build.

- README: corrected the Tailwind Plus rule. The licence is per person or team
  and covers any number of our own projects; what it forbids is redistributing
  the components, which a public package would be. This repository is public,
  so it must never contain Tailwind Plus code.
- .gitignore: `.tailwindplus/` is excluded, so the licensed export cannot be
  committed here by accident.

## 1.1.0 — 2026-09-24

Two things every site should have, now on by default. No site needs to change
anything to receive them.

- **robots.txt**, generated from the site's `site` URL and pointing at its
  sitemap. Skipped when a site ships its own `public/robots.txt`; opt out with
  `robots: false`.
- **Baseline `_headers`**: nosniff, referrer policy, permissions policy, frame
  options, HSTS, and immutable caching for hashed `/_astro/*` assets. Skipped
  when a site ships its own `public/_headers` — merging would double headers
  that Cloudflare then joins into invalid values. Opt out with `headers: false`.
  The permissions policy allows the microphone for the site itself
  (`microphone=(self)`): denying it would silently break listening demos.

## 1.0.0 — 2026-09-24

Extracted from phonicscore.com, the first site on the stack (decision 9 of the
phonicscore.com plan: "a shared package is extracted when the second site
starts").

- Integration preset: astro-icon, @astrojs/sitemap (i18n from the Astro config),
  @jdevalk/astro-seo-graph with all validators and llms.txt, Tailwind v4,
  rehype-content. The kit sets `markdown.processor: unified({...})` itself:
  Astro 7's default processor (Sätteri) ignores `markdown.rehypePlugins` when
  an integration adds them. Extra plugins go through the `rehypePlugins` option.
- Components: SeoHead, Analytics (Usermaven, cookieless), Breadcrumbs, Prose.
  Breadcrumbs colors itself only from inherited text and --color-accent, with a
  `classes` prop to match a site's own tokens.
- styles/base.css: focus rings, the flyout hover bridge, layout for the content
  transforms; `@source` so Tailwind generates the kit components' classes.
- lib: rehype-content, ogSlug, createTranslator, localeFromPath.
- Type declarations (`.d.ts`) beside the JavaScript, so sites type-check under
  `astro check` without the kit needing a build step.
- worker/contact.ts: createContactWorker — honeypot, Turnstile, D1 rate limit
  and log, Resend. The rate-limit window is now a bound parameter rather than
  interpolated into the SQL.
