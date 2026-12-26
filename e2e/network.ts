import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer, type AddressInfo, type Server } from "node:net";
import { test as base } from "@playwright/test";

interface Network {
  cut: () => Promise<void>;
  restore: () => Promise<void>;
}

/** Answers nobody. On port 0, the system picks one that is free. */
async function hangUp(port: number): Promise<Server> {
  const server = createServer((socket) => socket.destroy()).listen(port);
  await once(server, "listening");
  return server;
}

async function close(server: Server): Promise<void> {
  server.close();
  await once(server, "close");
}

async function freePort(): Promise<number> {
  const probe = await hangUp(0);
  const { port } = probe.address() as AddressInfo;
  await close(probe);
  return port;
}

async function serveExport(port: number): Promise<ChildProcess> {
  const server = spawn(
    process.execPath,
    ["scripts/serve-export.mjs", "--port", String(port)],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  // It says so once it is listening.
  await once(server.stdout!, "data");
  return server;
}

/**
 * `test`, with a network that can be cut.
 *
 * Playwright's `setOffline` fails every request in WebKit before the service
 * worker is asked, and the navigation with it, so there it can only ever show
 * the browser's own error. WebKit gets a server of its own instead, which is
 * replaced by one that hangs up on every caller. A port with nothing on it would
 * do, but Windows takes two seconds to report each of those.
 */
export const test = base.extend<{
  ownServer: (Network & { url: string }) | null;
  network: Network;
}>({
  // `provide` is Playwright's `use`, which the hooks lint rule takes for React's.
  ownServer: async ({ browserName }, provide) => {
    if (browserName !== "webkit") {
      await provide(null);
      return;
    }
    const port = await freePort();
    let server: ChildProcess | null = await serveExport(port);
    let silence: Server | null = null;

    const stop = async () => {
      if (server) {
        const stopped = once(server, "exit");
        server.kill();
        await stopped;
      }
      if (silence) await close(silence);
      server = silence = null;
    };
    await provide({
      url: `http://localhost:${port}/memory-palace/`,
      cut: async () => {
        await stop();
        silence = await hangUp(port);
      },
      restore: async () => {
        await stop();
        server = await serveExport(port);
      },
    });
    await stop();
  },

  baseURL: async ({ baseURL, ownServer }, provide) => {
    await provide(ownServer?.url ?? baseURL);
  },

  network: async ({ context, ownServer }, provide) => {
    await provide(
      ownServer ?? {
        cut: () => context.setOffline(true),
        restore: () => context.setOffline(false),
      },
    );
  },
});
