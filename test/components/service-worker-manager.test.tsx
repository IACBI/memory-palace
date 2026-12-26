import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceWorkerManager } from "@/components/providers/ServiceWorkerManager";
import { warmOfflineCache } from "@/lib/offline";
import { stopWaitingForOutdatedTabs, WORKER_URL } from "@/lib/outdated-tabs";
import { useToastStore } from "@/lib/toast-store";

// Watched, not replaced: what it does is in `test/lib/outdated-tabs.test.ts`.
vi.mock("@/lib/outdated-tabs", async (original) => {
  const actual = await original<typeof import("@/lib/outdated-tabs")>();
  return {
    ...actual,
    stopWaitingForOutdatedTabs: vi.fn(actual.stopWaitingForOutdatedTabs),
  };
});

const messages = () =>
  useToastStore.getState().toasts.map((toast) => toast.message);

class FakeWorker extends EventTarget {
  state = "installing";
  postMessage = vi.fn();
  constructor(readonly scriptURL: string) {
    super();
  }
  enter(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
}

class FakeContainer extends EventTarget {
  controller: FakeWorker | null = null;
  registration = new FakeRegistration();
  ready = Promise.resolve(this.registration);
  register = vi.fn(async () => this.registration);
}

const url = (version: string) => `${location.origin}/sw.js?v=${version}`;
const OWN = new URL(WORKER_URL, location.href).href;

let container: FakeContainer;

/** Mounts the manager and starts installing this page's own worker. */
async function installOver(active: FakeWorker | null) {
  container.controller = active;
  container.registration.active = active;
  render(<ServiceWorkerManager />);
  await act(async () => {});
  const worker = new FakeWorker(OWN);
  container.registration.installing = worker;
  container.registration.dispatchEvent(new Event("updatefound"));
  return worker;
}

function takeControl(worker: FakeWorker) {
  container.registration.active = worker;
  container.controller = worker;
  container.dispatchEvent(new Event("controllerchange"));
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  container = new FakeContainer();
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: container,
  });
  useToastStore.setState({ toasts: [] });
  vi.mocked(stopWaitingForOutdatedTabs).mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("the update prompt", () => {
  it("stays away on a first visit, even if control comes early", async () => {
    const worker = await installOver(null);
    // Browsers do not agree on whether a page hears of its new controller
    // before or after the worker's own state changes.
    takeControl(worker);
    worker.enter("installed");
    expect(messages()).toEqual([]);
  });

  it("asks before replacing a build that checks before saving", async () => {
    const worker = await installOver(new FakeWorker(url("safe-older")));
    worker.enter("installed");
    expect(messages()).toEqual(["A new version of Memory Palace is ready."]);
  });

  it("does not ask when an outdated worker is replaced", async () => {
    const worker = await installOver(new FakeWorker(url("an-old-build")));
    worker.enter("installed");
    expect(messages()).toEqual([]);
    takeControl(worker);
    expect(messages()).toEqual([]);
  });

  it("asks for a reload when another build takes over", async () => {
    await installOver(new FakeWorker(url("safe-older")));
    takeControl(new FakeWorker(url("safe-newer")));
    expect(messages()).toEqual(["Memory Palace was updated in another tab."]);
  });
});

it("tells the worker it registers that this page checks", async () => {
  container.registration.installing = new FakeWorker(OWN);
  const { postMessage } = container.registration.installing;
  await installOver(new FakeWorker(url("an-old-build")));
  expect(postMessage).toHaveBeenCalledWith("I_CHECK");
});

it("tells a worker that asks that this page checks before saving", async () => {
  await installOver(null);
  const { port1, port2 } = new MessageChannel();
  const answer = new Promise((resolve) => {
    port1.onmessage = (event) => resolve(event.data);
  });
  container.dispatchEvent(
    new MessageEvent("message", { data: "DO_YOU_CHECK", ports: [port2] }),
  );
  await expect(answer).resolves.toBe(true);
  port1.close();
});

describe("the wait for outdated tabs", () => {
  it("ends when the worker says they are reloaded", async () => {
    await installOver(new FakeWorker(url("an-old-build")));
    expect(stopWaitingForOutdatedTabs).not.toHaveBeenCalled();
    container.dispatchEvent(
      new MessageEvent("message", { data: "OUTDATED_TABS_RELOADED" }),
    );
    expect(stopWaitingForOutdatedTabs).toHaveBeenCalled();
  });

  it("ends when no worker can be registered to reload them", async () => {
    container.register.mockRejectedValue(new Error("refused"));
    await installOver(new FakeWorker(url("an-old-build")));
    expect(stopWaitingForOutdatedTabs).toHaveBeenCalled();
  });
});

it.each([
  ["", true],
  [", also for a page reloaded past the cache", false],
])(
  "warms the cache of the worker that replaced the one asked%s",
  async (_, controlled) => {
    const outdated = new FakeWorker(url("an-old-build"));
    const worker = await installOver(outdated);
    if (!controlled) container.controller = null;
    cleanup();
    render(<ServiceWorkerManager />);

    warmOfflineCache();
    await act(async () => {});
    // Busy, it could not be replaced.
    expect(outdated.postMessage).not.toHaveBeenCalled();

    takeControl(worker);
    await act(async () => {});
    expect(worker.postMessage).toHaveBeenCalledWith({
      type: "WARM",
      assets: [],
    });
  },
);
