/**
 * Offline support for Berlin, in English.
 *
 * The VERSION placeholder below is substituted with a content hash at build time
 * (src/build.ts). A shell change therefore ships a new worker, which retires the
 * old caches on activate. The page itself is network-first, so a routine rebuild
 * does not need to bump anything here.
 */

const VERSION = "__SHELL_VERSION__";

const PAGE_CACHE = `berlin-page-${VERSION}`;
const SHELL_CACHE = `berlin-shell-${VERSION}`;

// Unversioned on purpose: Google Fonts responses never change, so they should
// survive a rebuild instead of being re-downloaded every few hours.
const FONT_CACHE = "berlin-fonts-v1";

const KEEP_CACHES = [PAGE_CACHE, SHELL_CACHE, FONT_CACHE];

const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

// The page that registers a worker is never served by it, so seed the page cache
// on install; otherwise the first offline launch after installing would miss.
//
// Seeding must succeed. activate deletes the previous version's caches, so a
// worker that took over with an empty page cache would leave nothing to serve
// offline until the next successful navigation. Letting install reject instead
// keeps the old worker and its caches in place, and the next navigation retries.
self.addEventListener("install", (event) => {
  event.waitUntil(seedPageCache());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(dropStaleCaches().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (!url.protocol.startsWith("http")) {
    return;
  }

  if (request.mode === "navigate") {
    return event.respondWith(networkFirst(event));
  }

  if (url.origin === self.location.origin) {
    return event.respondWith(cacheFirst(event, SHELL_CACHE));
  }

  if (FONT_HOSTS.includes(url.hostname)) {
    return event.respondWith(cacheFirst(event, FONT_CACHE));
  }
});

async function seedPageCache() {
  const response = await fetch(new Request("./", { cache: "reload" }));

  // Throw rather than skip the put: a silently empty page cache is the same
  // failure as a rejected fetch, and install must not succeed on either.
  if (!response.ok) {
    throw new Error(`seed fetch for "./" returned ${response.status}`);
  }

  // Opened only once there is something to store, so a failed install does not
  // leave an empty cache behind.
  const cache = await caches.open(PAGE_CACHE);

  await cache.put("./", response);
}

async function dropStaleCaches() {
  const keys = await caches.keys();
  const stale = keys.filter((key) => key.startsWith("berlin-") && !KEEP_CACHES.includes(key));

  await Promise.all(stale.map((key) => caches.delete(key)));
}

/** Fresh news whenever there is a network, the last edition read when there is not. */
async function networkFirst(event) {
  const cache = await caches.open(PAGE_CACHE);

  try {
    const response = await fetch(event.request);

    if (response.ok) {
      event.waitUntil(cache.put(event.request, response.clone()));
    }

    return response;
  } catch (err) {
    const cached =
      (await cache.match(event.request, { ignoreSearch: true })) ?? (await cache.match("./"));

    if (cached) {
      return cached;
    }

    throw err;
  }
}

/**
 * Safe without revalidation: styles.css is requested with a ?v= content hash, and
 * any other shell change bumps VERSION, which drops this whole cache on activate.
 */
async function cacheFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(event.request);

  if (cached) {
    return cached;
  }

  const response = await fetch(event.request);

  // Cross-origin font responses are opaque (status 0, ok false) but cacheable.
  if (response.ok || response.type === "opaque") {
    event.waitUntil(cache.put(event.request, response.clone()));
  }

  return response;
}
