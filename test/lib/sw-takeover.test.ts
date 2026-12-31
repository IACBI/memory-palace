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
  id: string;
  url: string;
  postMessage: (data: string, ports?: MessagePort[]) => void;
  navigate: ReturnType<typeof vi.fn>;
  heard: string[];
}

function tab(url: string, checks: boolean): Tab {
  const heard: string[] = [];
  return {
    id: url,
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
    clients: { claim: vi.fn(async () => {}), matchAll: async () => [...tabs] },
    addEventListener: (type: string, listener: (event: unknown) => void) =>
      listeners.set(type, listener),
  };
  /** What is stored, by URL. One for all names: only the worker's own is used. */
  const stored = new Map<string, Response>();
  const at = (request: string | Request) =>
    typeof request === "string" ? request : request.url;
  const cache = {
    put: async (request: string | Request, response: Response) =>
      void stored.set(at(request), response),
    add: async () => {},
    match: async (request: string | Request) => stored.get(at(request)),
  };
  const caches = {
    keys: async () => [...names],
    delete: async (name: string) => names.delete(name),
    open: async (name: string) => {
      names.add(name);
      return cache;
    },
  };
  const fetch = vi.fn<(url: unknown, init?: RequestInit) => Promise<Response>>(
    async () => new Response("", { status: 404 }),
  );
  new Function("self", "caches", "fetch", SOURCE)(scope, caches, fetch);

  /** Dispatches an event and waits as long as the worker asks to. */
  const run = async (type: string, event: object = {}) => {
    let work: Promise<unknown> = Promise.resolve();
    const wait = (p: Promise<unknown>) => (work = p);
    listeners.get(type)!({ ...event, waitUntil: wait, respondWith: wait });
    await work;
  };
  return { scope, names, stored, fetch, run };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("installing", () => {
  it("does not wait to replace a build that saves without checking", async () => {
    const { scope, fetch, run } = startWorker("safe-new", [
      "memory-palace-old",
    ]);
    // Nor for the start URL, which it asks for all the same.
    fetch.mockReturnValue(new Promise(() => {}));
    await run("install");
    expect(scope.skipWaiting).toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(SCOPE, { cache: "no-cache" }),
    );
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

  it("spares a tab that said so at the start and is slow to answer", async () => {
    const busy = tab("palace/", false);
    const { run } = startWorker("safe-new", ["memory-palace-old"], [busy]);
    await run("message", { data: "I_CHECK", source: busy });
    await run("activate");
    expect(busy.navigate).not.toHaveBeenCalled();
  });

  it("does not wait for a reload, which cannot start before it ends", async () => {
    const silent = tab("palace/", false);
    const current = tab("palace/", true);
    let finish = () => {};
    silent.navigate.mockReturnValue(
      new Promise<void>((resolve) => (finish = resolve)),
    );
    const tabs = [silent, current];
    const { names, run } = startWorker("safe-new", ["memory-palace-old"], tabs);
    await run("activate");
    expect(current.heard).toEqual(["DO_YOU_CHECK"]);

    // A tab opened by now finds the mark, and has to be told as well.
    expect(names).toContain("memory-palace-safe-reloading");
    const late = tab("graph/", true);
    tabs.push(late);
    finish();
    await vi.waitFor(() =>
      expect(late.heard).toEqual(["OUTDATED_TABS_RELOADED"]),
    );
    expect(current.heard).toContain("OUTDATED_TABS_RELOADED");
    expect(names).not.toContain("memory-palace-safe-reloading");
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
  const { names, run } = startWorker(
    "safe-new",
    ["memory-palace-safe-old", "memory-palace-safe-reloading"],
    [silent],
  );
  await run("activate");
  expect([...names]).toEqual([]);
  expect(silent.heard).toEqual([]);
  expect(silent.navigate).not.toHaveBeenCalled();
});

it("asks past the HTTP cache for a document, and only for that", async () => {
  const { fetch, run } = startWorker("safe-new", []);
  // `Request` refuses to be constructed as a navigation.
  const request = (mode: string) => ({ method: "GET", url: SCOPE, mode });
  await run("fetch", { request: request("navigate") });
  expect(fetch).toHaveBeenLastCalledWith(expect.anything(), {
    cache: "no-cache",
  });
  await run("fetch", { request: request("cors") });
  expect(fetch.mock.lastCall).toHaveLength(1);
});

describe("warming the cache", () => {
  const warm = { data: { type: "WARM", assets: [] } };

  it("fetches the start URL if the worker was stopped before it had", async () => {
    const { stored, fetch, run } = startWorker("safe-new", []);
    fetch.mockImplementation(async () => new Response("<html>"));
    await run("message", warm);
    expect([...stored.keys()]).toContain(SCOPE);
    expect([...stored.keys()]).toContain(`${SCOPE}room/`);
  });

  it("does not fetch it twice after a takeover", async () => {
    const { fetch, run } = startWorker("safe-new", ["memory-palace-old"]);
    fetch.mockImplementation(async () => new Response("<html>"));
    await run("install");
    await run("message", warm);
    expect(fetch.mock.calls.filter(([url]) => url === SCOPE)).toHaveLength(1);
  });

  it("tries again when part of a page could not be fetched", async () => {
    const { stored, fetch, run } = startWorker("safe-new", []);
    const chunk = `${SCOPE}_next/static/chunks/graph.js`;
    let online = false;
    fetch.mockImplementation(async (url) => {
      if (url !== chunk) return new Response(`<script src="${chunk}">`);
      if (!online) throw new TypeError("Failed to fetch");
      return new Response("code");
    });

    await run("message", warm);
    expect([...stored.keys()]).not.toContain(`${SCOPE}__warmed`);

    online = true;
    await run("message", warm);
    expect([...stored.keys()]).toContain(chunk);
    expect([...stored.keys()]).toContain(`${SCOPE}__warmed`);

    // And what is there already is not fetched again.
    const asked = fetch.mock.calls.length;
    await run("message", warm);
    expect(fetch.mock.calls).toHaveLength(asked);
  });
});
