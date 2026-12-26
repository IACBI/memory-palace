import { expect, test, type Page } from "@playwright/test";
import { objectCards, openFirstRoom, openPalace } from "./helpers";

const STORAGE_KEY = "memory-palace-data:v1";

/**
 * For what waits on a worker. It installs only once it has the start page and
 * all of its code, which outlasts five seconds on a loaded machine.
 */
const INSTALLED = { timeout: 20_000 };

const stored = (page: Page) =>
  page.evaluate((key) => window.localStorage.getItem(key) ?? "", STORAGE_KEY);

const controllerVersion = (page: Page) =>
  page.evaluate(() => {
    const url = navigator.serviceWorker.controller?.scriptURL;
    return url ? new URL(url).searchParams.get("v") : null;
  });

/** Registers this tab's worker as `version`, as another build would have. */
async function installAs(page: Page, version: string) {
  await page.addInitScript((v) => {
    // Only the first document. Whatever replaces it is the build being served.
    if (sessionStorage.getItem("installed-as")) return;
    sessionStorage.setItem("installed-as", v);
    const { register } = ServiceWorkerContainer.prototype;
    ServiceWorkerContainer.prototype.register = function (url, options) {
      return register.call(
        this,
        String(url).replace(/v=.*/, `v=${v}`),
        options,
      );
    };
  }, version);
}

/**
 * Takes away what builds before `safe-` did not have: looking at storage before
 * a save, following other tabs, and answering the worker. The rest of the tab
 * is the real app, including what it writes on its way out.
 */
async function saveBlindly(page: Page) {
  await page.addInitScript((key) => {
    if (sessionStorage.getItem("saved-blindly")) return;
    sessionStorage.setItem("saved-blindly", "yes");

    const { getItem, setItem } = Storage.prototype;
    let own: string | null | undefined;
    Storage.prototype.getItem = function (name) {
      if (name !== key || this !== localStorage)
        return getItem.call(this, name);
      if (own === undefined) own = getItem.call(this, name);
      return own;
    };
    Storage.prototype.setItem = function (name, value) {
      if (name === key && this === localStorage) own = String(value);
      setItem.call(this, name, value);
    };
    for (const target of [window, navigator.serviceWorker]) {
      const type = target === window ? "storage" : "message";
      target.addEventListener(type, (e) => e.stopImmediatePropagation());
    }
  }, STORAGE_KEY);
}

async function addRoom(page: Page, name: string) {
  await page.getByRole("button", { name: /add room/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: /create room/i }).click();
  await expect.poll(() => stored(page)).toContain(name);
}

/**
 * Stops the old worker for a new one that is still waiting after two seconds.
 *
 * The new worker has asked to take over, and Chromium then stops an idle old
 * one by itself, but not reliably while a debugger is attached to it, and
 * Playwright attaches one to every worker. That the new worker asks without
 * help is covered in `test/lib/sw-takeover.test.ts`.
 */
async function stopOldWorkerIfDebuggerHoldsIt(page: Page) {
  const devtools = await page.context().newCDPSession(page);
  const workers = new Map<string, { status: string }>();
  const stopOld = async (waitingId: string) => {
    if (workers.get(waitingId)?.status !== "installed") return;
    for (const [versionId, { status }] of workers) {
      if (status !== "activated") continue;
      await devtools
        .send("ServiceWorker.stopWorker", { versionId })
        .catch(() => undefined);
    }
    setTimeout(() => void stopOld(waitingId), 1000);
  };
  devtools.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
    for (const { versionId, status } of versions) {
      const known = workers.get(versionId)?.status;
      workers.set(versionId, { status });
      if (status === "installed" && known !== "installed") {
        setTimeout(() => void stopOld(versionId), 2000);
      }
    }
  });
  await devtools.send("ServiceWorker.enable");
}

/**
 * Counts the documents a tab loads from now on. Not the blank one it is opened
 * with, which Firefox may report only after `newPage` has returned.
 */
function countLoads(page: Page): () => number {
  let loads = 0;
  page.on("domcontentloaded", () => {
    if (page.url() !== "about:blank") loads += 1;
  });
  return () => loads;
}

test("a tab that saves without looking cannot erase newer work", async ({
  page: old,
  context,
  browserName,
}) => {
  // The new tab may itself wait half a minute for the old one to go.
  test.setTimeout(120_000);
  await installAs(old, "an-old-build");
  await saveBlindly(old);
  await openPalace(old, "./palace/");
  await expect
    .poll(() => controllerVersion(old), INSTALLED)
    .toBe("an-old-build");
  await openFirstRoom(old);
  await objectCards(old).first().click();
  const notes = old
    .getByRole("dialog", { name: /^Edit / })
    .getByRole("textbox", { name: /content/i });
  await notes.fill("");
  await notes.focus();
  await notes.evaluate((field: HTMLTextAreaElement) =>
    field.addEventListener("input", () =>
      sessionStorage.setItem("typed", field.value),
    ),
  );

  // Without a pause, so that the reload finds an edit that is not saved yet.
  const loads = countLoads(old);
  const typing = (async () => {
    // `isClosed`, or a test that fails here would go on typing forever.
    for (let i = 0; loads() === 0 && !old.isClosed(); i += 1) {
      await old.keyboard.type(String(i % 10)).catch(() => undefined);
    }
  })();

  const page = await context.newPage();
  if (browserName === "chromium") await stopOldWorkerIfDebuggerHoldsIt(page);
  const reloads = countLoads(page);
  await page.goto("./palace/");
  await addRoom(page, "Newer work");
  await typing;
  expect(reloads()).toBe(1);
  expect(await controllerVersion(page)).toMatch(/^safe-/);
  await expect(page.getByText(/new version|updated in another/)).toHaveCount(0);

  // The very last key before the reload is there as well.
  const typed = await old.evaluate(() => sessionStorage.getItem("typed"));
  expect(typed).toMatch(/^0123456789/);
  const document = JSON.parse(await stored(page)) as {
    rooms: { name: string }[];
    objects: { content: string }[];
  };
  expect(document.rooms.map((room) => room.name)).toContain("Newer work");
  expect(document.objects.map((object) => object.content)).toContain(typed);

  // And the tab that was a danger is an ordinary one now.
  await old.goto("./palace/");
  await addRoom(old, "From the other tab");
  expect(await stored(old)).toContain("Newer work");
  await expect
    .poll(() => page.evaluate(() => caches.keys()))
    .toEqual([expect.stringMatching(/^memory-palace-safe-/)]);
});

test("between two builds that look first, nothing is swapped unasked", async ({
  page: old,
  context,
  browserName,
}) => {
  await installAs(old, "safe-older");
  await openPalace(old, "./palace/");
  await expect.poll(() => controllerVersion(old), INSTALLED).toBe("safe-older");
  const loads = countLoads(old);

  const page = await context.newPage();
  await page.goto("./palace/");
  const prompt = page.getByText("A new version of Memory Palace is ready.");
  await expect(prompt).toBeVisible(INSTALLED);
  expect(await controllerVersion(page)).toBe("safe-older");

  if (browserName === "chromium") await stopOldWorkerIfDebuggerHoldsIt(page);
  const reloaded = page.waitForEvent("domcontentloaded");
  await page.getByRole("button", { name: "Reload" }).click();
  await reloaded;
  await expect
    .poll(() => controllerVersion(page), INSTALLED)
    .toMatch(/^safe-(?!older)/);
  await expect(prompt).toBeHidden();
  expect(loads()).toBe(0);
});
