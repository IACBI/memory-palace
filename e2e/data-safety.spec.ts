import { expect, test, type Page } from "@playwright/test";
import { openFirstObject, openFresh, openPalace } from "./helpers";

const STORAGE_KEY = "memory-palace-data:v1";
const BACKUP_KEY = `${STORAGE_KEY}:backup`;

const read = (page: Page, key: string) =>
  page.evaluate((k) => window.localStorage.getItem(k), key);

/**
 * The browser holds the only copy of a palace, so every path that can replace
 * it is walked here in a real one: two tabs, a damaged entry, a clear, an
 * import, and a chunk that never arrives.
 */

test("two open tabs do not overwrite each other", async ({ page, context }) => {
  await openPalace(page);
  await expect.poll(() => read(page, STORAGE_KEY)).not.toBeNull();
  const other = await context.newPage();
  await other.goto("./settings/");
  await expect(other.getByRole("radio", { name: "Parchment" })).toBeVisible();

  await page
    .getByRole("textbox", { name: "New object title" })
    .fill("Written in the first tab");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => read(page, STORAGE_KEY))
    .toContain("Written in the first tab");

  await other.getByRole("radio", { name: "Parchment" }).click();
  await expect
    .poll(() => read(other, STORAGE_KEY))
    .toContain('"theme":"parchment"');
  expect(await read(other, STORAGE_KEY)).toContain("Written in the first tab");
});

test("a palace with one bad record still opens, and says so", async ({
  page,
}) => {
  await openPalace(page);
  await expect.poll(() => read(page, STORAGE_KEY)).not.toBeNull();
  await page.evaluate((key) => {
    const data = JSON.parse(window.localStorage.getItem(key)!);
    data.activity[0].kind = "teleported";
    window.localStorage.setItem(key, JSON.stringify(data));
  }, STORAGE_KEY);

  await page.goto("./settings/");
  await expect(page.getByText(/had to be repaired/)).toBeVisible();
  await expect(page.getByText("Kept copies")).toBeVisible();
  expect(await read(page, BACKUP_KEY)).toContain("teleported");
});

test("starting fresh keeps the entry that could not be read", async ({
  page,
}) => {
  await page.addInitScript((key) => {
    if (!window.localStorage.getItem(key)) {
      window.localStorage.setItem(key, "{not json");
    }
  }, STORAGE_KEY);
  await openFresh(page);
  await expect(
    page.getByRole("heading", { name: /couldn.t open your palace/i }),
  ).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download saved data" }).click();
  await download;

  await page.getByRole("button", { name: "Start fresh" }).click();
  await expect.poll(() => read(page, STORAGE_KEY)).toContain('"rooms":[]');
  expect(await read(page, BACKUP_KEY)).toBe("{not json");
});

test("clearing everything can be undone", async ({ page }) => {
  await openPalace(page, "./settings/");
  await page.getByRole("button", { name: "Clear all" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Clear all" })
    .click();
  await expect.poll(() => read(page, STORAGE_KEY)).toBeNull();

  await page.keyboard.press("Control+z");
  await expect.poll(() => read(page, STORAGE_KEY)).toContain("The Study");
});

test("an export can be imported back", async ({ page }) => {
  await openPalace(page, "./settings/");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await (await waiting).path();

  await page.getByRole("button", { name: "Clear all" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Clear all" })
    .click();
  await expect.poll(() => read(page, STORAGE_KEY)).toBeNull();

  await page.locator('input[type="file"]').setInputFiles({
    name: "export.json",
    mimeType: "application/json",
    buffer: await import("node:fs/promises").then((fs) => fs.readFile(file)),
  });
  await page.getByRole("button", { name: /replace & import/i }).click();
  await expect.poll(() => read(page, STORAGE_KEY)).toContain("The Study");
});

test.describe("without the offline worker", () => {
  test.use({ serviceWorkers: "block" });

  test("an overlay that cannot load leaves the app standing", async ({
    page,
  }) => {
    // Keeps the idle warm-up from fetching the chunk first.
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0;
    });
    await openPalace(page);
    await page.route(/\.js(\?|$)/, (route) => route.abort());

    await page.keyboard.press("Control+k");
    await expect(page.getByText(/couldn.t be loaded/)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test("deleting from the editor can be confirmed on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFirstObject(page);
  await page
    .getByRole("dialog", { name: /^Edit / })
    .getByRole("button", { name: "Delete" })
    .click();

  // A real click, which fails if anything is on top of the button.
  await page
    .getByRole("dialog", { name: "Delete object?" })
    .getByRole("button", { name: "Delete" })
    .click({ timeout: 5_000 });
  await expect(page.getByText(/^Removed/)).toBeVisible();
});
