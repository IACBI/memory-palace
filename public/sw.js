/**
 * Memory Palace offline worker.
 *
 * The app is entirely local-first — every byte of a user's palace lives in
 * this browser — so being unusable without a network was the one place the
 * product contradicted itself.
 *
 * Hand-written rather than generated. The whole file is forty lines of policy,
 * and the failure mode of a caching layer you do not understand on a static
 * host is users pinned to a stale build with no way to tell them.
 *
 * ## Staleness
 *
 * The cache name carries the build id, which the page passes in the
 * registration URL (`/sw.js?v=<build>`). A new build therefore:
 *
 *   1. changes the script URL, so the browser fetches and installs a new
 *      worker rather than reusing the byte-identical old one;
 *   2. writes to a new cache, leaving the old one untouched for any tab still
 *      running the previous worker;
 *   3. deletes every other cache on activation. A tab still running the old
 *      build at that point is told to reload; see `ServiceWorkerManager`.
 *
 * The new worker waits rather than taking over: it activates when the page
 * sends `SKIP_WAITING`, which happens when the reader accepts the update
 * prompt. Swapping the code under a page mid-session is how a "refresh loses
 * my work" bug gets written.
 *
 * ## The one exception
 *
 * Builds up to August 2026 saved the whole palace without checking whether
 * another tab had saved since, so one tab left open could erase everything
 * done in a newer one. Only a worker can reach those tabs. Pages that do check
 * register with a version starting `safe-`, and such a worker, installing over
 * one without it, does not wait: it takes over and reloads every tab that does
 * not say it checks. (The first build that did check could not say so yet, and
 * is reloaded with the rest.) Between two `safe-` builds nothing changes: the
 * new worker waits to be accepted.
 */

const BUILD = new URL(self.location.href).searchParams.get("v") || "dev";
const PREFIX = "memory-palace-";
const CACHE = `${PREFIX}${BUILD}`;
const SAFE = "safe-";
/** Exists while old tabs are being reloaded. `lib/outdated-tabs.ts` looks. */
const RELOADING = `${PREFIX}${SAFE}reloading`;

/** Whether the installation being replaced may have tabs that save blindly. */
async function replacesUnsafeBuild() {
  if (!BUILD.startsWith(SAFE)) return false;
  const keys = await caches.keys();
  return keys.some(
    (key) => key.startsWith(PREFIX) && !key.startsWith(PREFIX + SAFE),
  );
}

/**
 * Documents worth having before they are ever asked for.
 *
 * Both spellings of each route: the static export uses trailing slashes and
 * the server build does not, and a bookmark may hold either.
 *
 * `/room` covers every room: one prerendered document that reads which room
 * to show from its query string on the client.
 *
 * Each of these is precached together with the assets it references — see
 * `precacheDocument` — so the whole app is available offline after one visit,
 * not just the routes that visit happened to touch.
 *
 * Split into two passes. Installation waits only for the start URL, because a
 * worker does not control anything until it has installed, and fetching all
 * eleven documents plus every chunk they reference first put that several
 * seconds away on a slow connection. The rest is fetched when a page asks for
 * it, once that page is idle. Not during activation: the browser holds every
 * navigation until `activate` finishes, so one slow document stalled them all.
 */
const START = [""];

const REST = [
  "palace/",
  "palace",
  "library/",
  "library",
  "graph/",
  "graph",
  "settings/",
  "settings",
  "room/",
  "room",
];

/**
 * Any `/_next/static/…` URL appearing in an attribute or a script string.
 *
 * Backslash is a terminator, never part of the path. Next writes the RSC
 * payload into the document as a JS string literal, so URLs inside it are
 * delimited by `\"` rather than `"`. Letting the path absorb that backslash
 * made `new URL()` normalise it to a slash — `chunk.js` became `chunk.js/`,
 * which 404s on every install. Rejecting it without also accepting it as a
 * closing delimiter is the other half: assets mentioned only in the payload
 * would stop being found at all.
 */
const ASSET_PATTERN =
  /["'(]([^"'()\\\s]*\/_next\/static\/[^"'()\\\s]+)["')\\]/g;

/**
 * Caches a document and everything it loads to run.
 *
 * The chunk filenames contain a build hash, so they cannot be listed here —
 * but they are written into the HTML, which this worker is about to fetch
 * anyway. Reading them out is what makes a route work offline before the
 * reader has ever opened it; without it they get a document and a skeleton
 * that never fills in.
 */
async function precacheDocument(cache, url) {
  // Past the HTTP cache: Pages lets a document be reused for ten minutes, so
  // right after a deploy this would store the previous build's HTML.
  const response = await fetch(url, { cache: "no-cache" });
  if (response.status >= 500) throw new Error(`${url}: ${response.status}`);
  if (!response.ok) return;

  const html = await response.clone().text();
  const assets = new Set();
  for (const [, href] of html.matchAll(ASSET_PATTERN)) {
    assets.add(new URL(href, url).href);
  }
  const stored = await Promise.allSettled(
    [...assets].map(async (asset) => {
      // Hashed names, so one that is here from an earlier try is still right.
      if (await cache.match(asset)) return;
      const answer = await fetch(asset);
      if (answer.ok) await cache.put(asset, answer);
      else if (answer.status >= 500) throw new Error(`${asset}: failed`);
    }),
  );

  // Last, so that a document found in the cache has its assets there too. And
  // rebuilt when it came through a redirect — the other spelling of the path —
  // because browsers refuse a redirected response as the answer to a navigation.
  await cache.put(
    url,
    response.redirected
      ? new Response(html, { headers: response.headers })
      : response,
  );

  const failed = stored.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}

/**
 * Precaches a list of shell paths. Individual failures are tolerated.
 *
 * Resolves to whether every path and all it loads was answered, even if with a
 * 404. Anything less is tried again on the next visit.
 */
async function precacheAll(paths) {
  const cache = await caches.open(CACHE);
  const results = await Promise.allSettled(
    paths.map((path) =>
      precacheDocument(cache, new URL(path, self.registration.scope).href),
    ),
  );
  return results.every((result) => result.status === "fulfilled");
}

/** The start URL being fetched beside a takeover, which does not wait for it. */
let starting;

/** Present in the cache once the rest of the shell is. Never served. */
const WARMED = "__warmed";

/**
 * Caches the rest of the app: every other route, plus the on-demand chunks the
 * page has loaded, which no document names.
 */
async function warm(assets) {
  const cache = await caches.open(CACHE);
  await Promise.all(
    assets
      .filter((url) => url.startsWith(`${self.location.origin}/`))
      .map(async (url) => {
        if (!(await cache.match(url))) await cache.add(url);
      })
      .map((stored) => stored.catch(() => undefined)),
  );

  const mark = new URL(WARMED, self.registration.scope).href;
  if (await cache.match(mark)) return;
  // A worker that took over at once may have been stopped before it had the
  // start URL.
  await starting;
  const started = await cache.match(self.registration.scope);
  const rest = started ? REST : [...START, ...REST];
  if (await precacheAll(rest)) await cache.put(mark, new Response(""));
}

/**
 * The tabs that said they check before saving when they registered this worker.
 * On a busy device their answer to being asked can come too late, and the tab
 * that brought the new build would be reloaded under the reader's hands.
 */
const checking = new Set();

/** How long a tab has to say that it checks before it saves. */
const ANSWER_MS = 1000;

/** Asks a tab whether it checks before it saves. An old build never answers. */
function checksBeforeSaving(client) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => resolve(true);
    setTimeout(resolve, ANSWER_MS, false);
    client.postMessage("DO_YOU_CHECK", [port2]);
  });
}

/**
 * Reloads every tab of a build that saves without checking, then tells the
 * others it is safe to read the palace.
 *
 * A tab that is slow to answer is reloaded as well. Every build saves its
 * pending changes on the way out, but what is only in memory goes: a half-filled
 * dialog, the undo history, an unanswered "Use mine instead", changes that could
 * not be saved because storage is full. That is accepted, once, as less than
 * what a blind save can erase.
 *
 * In Chromium `client.url` is the address the document was loaded from, so a tab
 * that has moved between routes since lands on the one it started at.
 */
async function reloadOutdatedTabs() {
  const clients = await self.clients.matchAll({ type: "window" });
  const answers = await Promise.all(clients.map(checksBeforeSaving));

  const reloads = clients
    .filter((client, i) => !answers[i] && !checking.has(client.id))
    // Without the fragment, or `navigate` would only scroll to it.
    .map((client) => client.navigate(client.url.split("#")[0]));

  // Not returned: these navigations are held until `activate` finishes, so
  // waiting for them inside it would never end.
  void Promise.allSettled(reloads).then(async () => {
    // In this order: a page that still finds the mark is then among those told.
    await caches.delete(RELOADING);
    const waiting = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of waiting) client.postMessage("OUTDATED_TABS_RELOADED");
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Straight away: until the old tabs are gone they can still erase
      // something. The start URL is fetched meanwhile, the rest on `WARM`.
      if (await replacesUnsafeBuild()) {
        self.skipWaiting();
        starting = precacheAll(START);
      } else await precacheAll(START);
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const replacesUnsafe = await replacesUnsafeBuild();
      const keys = await caches.keys();
      if (replacesUnsafe) await caches.open(RELOADING);
      await Promise.all(
        keys
          .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
      if (replacesUnsafe) await reloadOutdatedTabs();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  if (event.data === "I_CHECK") checking.add(event.source.id);
  if (event.data?.type === "WARM") event.waitUntil(warm(event.data.assets));
});

/**
 * Immutable build assets: serve from cache, refresh in the background.
 * Their URLs contain a content hash, so a cached copy is never wrong.
 */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

/**
 * Everything else: try the network, fall back to the cache.
 *
 * The other way round would serve yesterday's HTML to an online reader, which
 * on a static host means yesterday's JavaScript bundle references too.
 */
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // Documents go past the HTTP cache, which Pages lets hold one for ten
    // minutes: right after a deploy it would bring back a tab of the old build.
    const response = await (request.mode === "navigate"
      ? fetch(request, { cache: "no-cache" })
      : fetch(request));
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    // Navigations ignore the query string. `/room/?r=<id>` is one prerendered
    // document that reads its id on the client, so an exact match would miss
    // the precached copy for every room there is. Data payloads must NOT do
    // this: for those the query is the whole difference between two responses.
    const cached = await cache.match(
      request,
      request.mode === "navigate" ? { ignoreSearch: true } : undefined,
    );
    if (cached) return cached;

    // Any page of this app boots the same client-side shell, so the start URL
    // is a truthful offline answer for a route that was never visited. Only
    // for a real navigation, though — handing a document to something that
    // asked for a data payload turns a clean failure into a parse error.
    if (request.mode === "navigate") {
      const start = await cache.match(new Request(self.registration.scope));
      if (start) return start;
    }
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // Everything else the app asks for on its own origin: documents, the RSC
  // payloads behind client-side navigation, icons, the manifest.
  //
  // Navigations alone are not enough. Moving between routes without a reload
  // fetches a payload that is neither a navigation nor a hashed static asset,
  // so leaving those to the network meant the app loaded offline and then
  // failed the moment the reader clicked a room.
  event.respondWith(networkFirst(request));
});
