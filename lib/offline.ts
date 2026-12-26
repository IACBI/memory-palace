import { isOutdatedWorker } from "@/lib/outdated-tabs";

/** The worker last asked, which has a cache of its own. */
let asked: ServiceWorker | null = null;

/**
 * Asks the offline worker to finish caching the app.
 *
 * The worker can read a route's chunks out of its HTML, but not the ones that
 * are split out and loaded on demand: nothing in any document names them. The
 * page has just loaded those, so it passes on what it fetched.
 */
export function warmOfflineCache(): void {
  if (!("serviceWorker" in navigator)) return;
  const assets = performance
    .getEntriesByType("resource")
    .map((entry) => entry.name)
    .filter((url) => url.includes("/_next/static/"));

  // `ready` never settles when nothing was registered, which is the right
  // outcome: there is no cache to warm.
  void navigator.serviceWorker.ready.then(({ active }) => {
    asked = active;
    // On its way out, and it cannot leave while it is busy. The page asks again
    // once its own worker has taken over, see `warmReplacedCache`.
    if (isOutdatedWorker(active)) return;
    active?.postMessage({ type: "WARM", assets });
  });
}

/**
 * Asks again if the worker in control is not the one that was asked, whose
 * cache is gone with it. On a first visit there is only ever one, and nothing
 * is fetched before the page is idle.
 */
export function warmReplacedCache(): void {
  if (asked && asked !== navigator.serviceWorker.controller) warmOfflineCache();
}
