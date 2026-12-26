/**
 * Keeps a tab that is still running an old build from erasing newer work.
 *
 * Builds before `safe-` save the whole palace without looking at what is
 * stored. Those tabs cannot be patched, so the first worker of a safe build
 * reloads them (`reloadOutdatedTabs` in `public/sw.js`). A reload makes the old
 * code save whatever it still held, which is one last blind write — so this
 * tab does not read the palace until that has happened.
 */

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

export const WORKER_SCOPE = `${BASE_PATH}/`;

/** `public/sw.js` reads the prefix too: from its own URL and its cache names. */
export const WORKER_URL = `${BASE_PATH}/sw.js?v=safe-${BUILD_ID}`;

/** The cache `public/sw.js` keeps for as long as it is reloading old tabs. */
const RELOADING = "memory-palace-safe-reloading";

/** Past this, an update that has not begun costs more than it protects. */
const MAX_WAIT_MS = 10_000;

/**
 * How much longer to wait for reloads that are under way. An old tab on a busy
 * device can take twenty seconds to go, and saves blindly when it does.
 */
const MAX_RELOAD_MS = 20_000;

let release: () => void = () => {};
const reloaded = new Promise<void>((resolve) => {
  release = resolve;
});

/** Whether a page that saves without looking installed this worker. */
export function isOutdatedWorker(worker: ServiceWorker | null): boolean {
  if (!worker) return false;
  const version = new URL(worker.scriptURL).searchParams.get("v");
  return !version?.startsWith("safe-");
}

/** Lets {@link outdatedTabsReloaded} go, whether or not it had to wait. */
export function stopWaitingForOutdatedTabs(): void {
  release();
}

async function mayHaveOutdatedTabs(): Promise<boolean> {
  // A page reloaded past the cache has no controller, but the tabs beside it
  // may.
  const worker =
    navigator.serviceWorker.controller ??
    (await navigator.serviceWorker.getRegistration(WORKER_SCOPE))?.active ??
    null;
  if (isOutdatedWorker(worker)) return true;
  // The mark is made while the worker activates, and outlasts that: only then
  // does the browser let the old tabs reload, and they save until they do.
  if (worker?.state === "activating") {
    await new Promise((resolve) =>
      worker.addEventListener("statechange", resolve, { once: true }),
    );
  }
  return caches.has(RELOADING);
}

/**
 * Resolves once no tab of an older build is left to write. At once, unless the
 * worker from before `safe-` is still installed, or is just being replaced.
 */
export async function outdatedTabsReloaded(): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  if (!("serviceWorker" in navigator)) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const pause = (ms: number) =>
    new Promise((resolve) => (timer = setTimeout(resolve, ms)));
  const giveUp = async () => {
    await pause(MAX_WAIT_MS);
    if (!(await caches.has(RELOADING))) return;
    await pause(MAX_RELOAD_MS);
    // Left behind if the worker was stopped halfway. Never wait for it twice.
    await caches.delete(RELOADING);
  };
  await Promise.race([
    giveUp().catch(() => undefined),
    mayHaveOutdatedTabs().then(
      (wait) => (wait ? reloaded : undefined),
      () => undefined,
    ),
  ]);
  clearTimeout(timer);
}
