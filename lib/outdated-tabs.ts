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

/** Past this, a slow or stuck update costs more than the risk it removes. */
const MAX_WAIT_MS = 10_000;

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
  const { controller } = navigator.serviceWorker;
  if (controller) return isOutdatedWorker(controller);
  // A page reloaded past the cache has no controller, but the tabs beside it
  // may.
  const registration =
    await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
  return isOutdatedWorker(registration?.active ?? null);
}

/**
 * Resolves once no tab of an older build is left to write. At once, unless the
 * worker from before this build is still the one installed.
 */
export async function outdatedTabsReloaded(): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  if (!("serviceWorker" in navigator)) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, MAX_WAIT_MS);
  });
  await Promise.race([
    timeout,
    mayHaveOutdatedTabs().then(
      (wait) => (wait ? reloaded : undefined),
      () => undefined,
    ),
  ]);
  clearTimeout(timer);
}
