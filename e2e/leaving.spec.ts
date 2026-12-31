import { expect, test } from "@playwright/test";
import { openFirstObject, openPalace, waitForAnimations } from "./helpers";

/**
 * A closing surface leaves a copy behind to be animated. The copy must never be
 * mistaken for the thing it was copied from, or outlive its animation.
 */
const GHOST = "[data-leaving]";

test("closing the editor plays it out, and leaves nothing behind", async ({
  page,
}) => {
  await openFirstObject(page);
  await waitForAnimations(page);

  // Seen from inside the page: the copy is gone before a round trip is over.
  await page.evaluate((selector) => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    new MutationObserver(() => {
      for (const ghost of document.querySelectorAll<HTMLElement>(selector)) {
        seen.push(
          `${ghost.inert} ${ghost.getAttribute("aria-hidden")} ${ghost.querySelectorAll("[id], [role], [aria-label]").length}`,
        );
      }
    }).observe(document.body, { childList: true });
  }, GHOST);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(GHOST)).toHaveCount(0);

  const seen = await page.evaluate(
    () => (window as unknown as { seen: string[] }).seen,
  );
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(["true true 0"]));
});

test("a page can be used while a dialog is still leaving", async ({ page }) => {
  await openPalace(page, "./palace/");
  const add = page.getByRole("button", { name: "Add room" });
  await add.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await add.click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByLabel("Name")).toBeVisible();
});
