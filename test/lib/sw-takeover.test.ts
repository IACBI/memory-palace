import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REPO_ROOT } from "../helpers";

/**
 * When the worker takes over unasked, and which tabs it reloads.
 *
 * The shipped file is run against a hand-made worker scope: a browser decides
 * for itself when to activate, so there these rules cannot be told apart from
 * its timing. `e2e/outdated-tabs.spec.ts` has the whole story in a real one.
 */
const SOURCE = readFileSync(join(REPO_ROOT, "public", "sw.js"), "utf8");
const SCOPE = "https://example.test/memory-palace/";

interface Tab {
  url: string;
  postMessage: (data: string, ports?: MessagePort[]) => void;
  navigate: ReturnType<typeof vi.fn>;
  heard: string[];
}

function tab(url: string, checks: boolean): Tab {
  const heard: string[] = [];
  return {
    url: SCOPE + url,
    heard,
    navigate: vi.fn(async () => null),
    postMessage: (data, ports) => {
      heard.push(data);
      if (checks && data === "DO_YOU_CHECK") ports?.[0].postMessage(true);
    },
  };
}

function startWorker(version: string, cacheNames: string[], tabs: Tab[] = []) {
  const names = new Set(cacheNames);
  const listeners = new Map<string, (event: unknown) => void>();
  const scope = {
    location: new URL(`sw.js?v=${version}`, SCOPE),
    registration: { scope: SCOPE },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}), matchAll: async () => tabs },
    addEventListener: (type: string, listener: (event: unknown) => void) =>
      listeners.set(type, listener),
  };
  const caches = {
    keys: async () => [...names],
    delete: async (name: string) => names.delete(name),
    open: async (name: string) => {
      names.add(name);
      return { put: async () => {}, add: async () => {} };
    },
  };
  const fetch = vi.fn(async () => new Response("", { status: 404 }));
  new Function("self", "caches", "fetch", SOURCE)(scope, caches, fetch);

  /** Dispatches a lifecycle event and waits as long as the worker asks to. */
  const run = async (type: "install" | "activate") => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  return { scope, names, fetch, run };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("installing", () => {
  it("does not wait to replace a build that saves without checking", async () => {
    const { scope, run } = startWorker("safe-new", ["memory-palace-old"]);
    await run("install");
    expect(scope.skipWaiting).toHaveBeenCalled();
  });

  it.each([
    ["on a first visit", "safe-new", []],
    ["over a build that checks", "safe-new", ["memory-palace-safe-old"]],
    ["when an old page registered it", "old", ["memory-palace-old"]],
    ["because of another app's cache", "safe-new", ["something-else"]],
  ])("waits to be accepted %s", async (_, version, cacheNames) => {
    const { scope, fetch, run } = startWorker(version, cacheNames);
    await run("install");
    expect(scope.skipWaiting).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(SCOPE, { cache: "no-cache" });
  });
});

describe("activating over a build that saves without checking", () => {
  it("reloads the tabs that do not answer, and only those", async () => {
    const silent = tab("room/?r=study#main", false);
    const other = tab("library/", false);
    const current = tab("palace/", true);
    const { names, scope, run } = startWorker(
      "safe-new",
      ["memory-palace-old", "memory-palace-safe-new"],
      [silent, current, other],
    );
    await run("activate");

    expect(scope.clients.claim).toHaveBeenCalled();
    // With its fragment, this would scroll the page instead of reloading it.
    expect(silent.navigate).toHaveBeenCalledWith(`${SCOPE}room/?r=study`);
    expect(other.navigate).toHaveBeenCalledWith(`${SCOPE}library/`);
    expect(current.navigate).not.toHaveBeenCalled();
    expect([...names]).toEqual(["memory-palace-safe-new"]);
    await vi.waitFor(() =>
      expect(current.heard).toEqual(["DO_YOU_CHECK", "OUTDATED_TABS_RELOADED"]),
    );
  });

  it("does not wait for a reload, which cannot start before it ends", async () => {
    const silent = tab("palace/", false);
    const current = tab("palace/", true);
    let finish = () => {};
    silent.navigate.mockReturnValue(
      new Promise<void>((resolve) => (finish = resolve)),
    );
    const { run } = startWorker(
      "safe-new",
      ["memory-palace-old"],
      [silent, current],
    );
    await run("activate");
    expect(current.heard).toEqual(["DO_YOU_CHECK"]);
    finish();
    await vi.waitFor(() =>
      expect(current.heard).toContain("OUTDATED_TABS_RELOADED"),
    );
  });

  it("lets the others go on when a tab refuses to be reloaded", async () => {
    const silent = tab("palace/", false);
    const current = tab("palace/", true);
    silent.navigate.mockRejectedValue(new TypeError("refused"));
    const { run } = startWorker(
      "safe-new",
      ["memory-palace-old"],
      [silent, current],
    );
    await run("activate");
    await vi.waitFor(() =>
      expect(current.heard).toContain("OUTDATED_TABS_RELOADED"),
    );
  });
});

it("leaves every tab alone when it replaces a build that checks", async () => {
  const silent = tab("palace/", false);
  const { run } = startWorker("safe-new", ["memory-palace-safe-old"], [silent]);
  await run("activate");
  expect(silent.heard).toEqual([]);
  expect(silent.navigate).not.toHaveBeenCalled();
});
