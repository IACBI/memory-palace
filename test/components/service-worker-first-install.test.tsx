import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ServiceWorkerManager } from "@/components/providers/ServiceWorkerManager";
import { useToastStore } from "@/lib/toast-store";

const messages = () => useToastStore.getState().toasts.map((t) => t.message);

/** A registration with a worker being installed into it. */
async function installing(controller: object | null) {
  const worker = Object.assign(new EventTarget(), {
    state: "installing",
    postMessage: () => {},
  });
  const registration = Object.assign(new EventTarget(), {
    installing: worker,
    waiting: null,
  });
  const container = Object.assign(new EventTarget(), {
    controller,
    register: () => Promise.resolve(registration),
  });
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(navigator), { serviceWorker: container }),
  );
  render(<ServiceWorkerManager />);
  await act(async () => {});
  registration.dispatchEvent(new Event("updatefound"));
  return { worker, container };
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("does not offer the first worker as an update to itself", async () => {
  const { worker, container } = await installing(null);
  // Safari's order: it has claimed the page before it is reported installed.
  container.controller = worker;
  worker.state = "installed";
  worker.dispatchEvent(new Event("statechange"));
  expect(messages()).toEqual([]);
});

it("offers a worker that replaces another", async () => {
  const { worker } = await installing({});
  worker.state = "installed";
  worker.dispatchEvent(new Event("statechange"));
  expect(messages()).toEqual(["A new version of Memory Palace is ready."]);
});
