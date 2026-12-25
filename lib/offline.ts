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
  void navigator.serviceWorker.ready.then((registration) =>
    registration.active?.postMessage({ type: "WARM", assets }),
  );
}
