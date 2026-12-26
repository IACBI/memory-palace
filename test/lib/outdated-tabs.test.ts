import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const worker = (version: string, state = "activated") =>
  Object.assign(new EventTarget(), {
    scriptURL: `${location.origin}/sw.js?v=${version}`,
    state,
  }) as unknown as ServiceWorker;

/** The names of the caches there are. */
const cacheNames = new Set<string>();
const MARK = "memory-palace-safe-reloading";

function browserWith(
  controller: ServiceWorker | null,
  active: ServiceWorker | null = controller,
) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { controller, getRegistration: async () => ({ active }) },
  });
}

/** Whether the wait is over once everything already settled has run. */
async function isOver(wait: Promise<void>): Promise<boolean> {
  let over = false;
  void wait.then(() => (over = true));
  await vi.advanceTimersByTimeAsync(0);
  return over;
}

/** Fresh each time: the module remembers that it has stopped waiting. */
const load = () => import("@/lib/outdated-tabs");

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv("NODE_ENV", "production");
  cacheNames.clear();
  vi.stubGlobal("caches", {
    has: async (name: string) => cacheNames.has(name),
    delete: async (name: string) => cacheNames.delete(name),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("waiting for outdated tabs", () => {
  it("does not happen without a worker", async () => {
    const { outdatedTabsReloaded } = await load();
    expect(await isOver(outdatedTabsReloaded())).toBe(true);
  });

  it("does not happen on a first visit or under a safe worker", async () => {
    const { outdatedTabsReloaded } = await load();
    browserWith(null);
    expect(await isOver(outdatedTabsReloaded())).toBe(true);
    browserWith(worker("safe-older"));
    expect(await isOver(outdatedTabsReloaded())).toBe(true);
  });

  it("lasts until the worker has reloaded them", async () => {
    browserWith(worker("an-old-build"));
    const { outdatedTabsReloaded, stopWaitingForOutdatedTabs } = await load();
    const wait = outdatedTabsReloaded();
    expect(await isOver(wait)).toBe(false);
    stopWaitingForOutdatedTabs();
    expect(await isOver(wait)).toBe(true);
  });

  it("also covers a page that was reloaded past the worker", async () => {
    browserWith(null, worker("an-old-build"));
    const { outdatedTabsReloaded } = await load();
    expect(await isOver(outdatedTabsReloaded())).toBe(false);
  });

  it("covers a page opened after the takeover, before the reloads", async () => {
    browserWith(worker("safe-new"));
    cacheNames.add(MARK);
    const { outdatedTabsReloaded, stopWaitingForOutdatedTabs } = await load();
    const wait = outdatedTabsReloaded();
    expect(await isOver(wait)).toBe(false);
    stopWaitingForOutdatedTabs();
    expect(await isOver(wait)).toBe(true);
  });

  it.each([
    ["goes on if the worker marked the takeover while activating", true],
    ["ends with an activation that is no takeover", false],
  ])("%s", async (_, marked) => {
    const activating = worker("safe-new", "activating");
    browserWith(activating);
    const { outdatedTabsReloaded } = await load();
    const wait = outdatedTabsReloaded();
    expect(await isOver(wait)).toBe(false);
    if (marked) cacheNames.add(MARK);
    activating.dispatchEvent(new Event("statechange"));
    expect(await isOver(wait)).toBe(!marked);
  });

  it("gives up on an update that does not begin", async () => {
    browserWith(worker("an-old-build"));
    const { outdatedTabsReloaded } = await load();
    const wait = outdatedTabsReloaded();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(await isOver(wait)).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await isOver(wait)).toBe(true);
  });

  it("gives reloads under way longer, but only once", async () => {
    browserWith(worker("an-old-build"));
    const { outdatedTabsReloaded } = await load();
    const wait = outdatedTabsReloaded();
    await vi.advanceTimersByTimeAsync(5_000);
    cacheNames.add(MARK);
    await vi.advanceTimersByTimeAsync(24_000);
    expect(await isOver(wait)).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await isOver(wait)).toBe(true);

    // A worker stopped halfway has left the mark behind.
    browserWith(worker("safe-new"));
    expect(await isOver(outdatedTabsReloaded())).toBe(true);
  });
});
