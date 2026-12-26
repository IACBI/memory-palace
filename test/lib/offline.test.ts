import { afterEach, beforeEach, expect, it, vi } from "vitest";

const worker = () => ({
  scriptURL: `${location.origin}/sw.js?v=safe-new`,
  postMessage: vi.fn(),
});

/** Fresh each time: the module remembers which worker it asked. */
const load = () => import("@/lib/offline");

beforeEach(() => vi.resetModules());
afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
});

function firstVisit() {
  const active = worker();
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { controller: active, ready: Promise.resolve({ active }) },
  });
  return active;
}

it("leaves the first worker alone until the page is idle", async () => {
  const active = firstVisit();
  const { warmReplacedCache } = await load();
  warmReplacedCache();
  await Promise.resolve();
  expect(active.postMessage).not.toHaveBeenCalled();
});

it("asks the same worker once", async () => {
  const active = firstVisit();
  const { warmOfflineCache, warmReplacedCache } = await load();
  warmOfflineCache();
  await vi.waitFor(() => expect(active.postMessage).toHaveBeenCalledOnce());
  warmReplacedCache();
  await Promise.resolve();
  expect(active.postMessage).toHaveBeenCalledOnce();
});
