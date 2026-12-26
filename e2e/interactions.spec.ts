import { expect, test, type Page } from "@playwright/test";
import {
  GRAPH,
  expectChrome,
  graphSettled,
  objectCards,
  openFirstRoom,
  openPalace,
  waitForAnimations,
} from "./helpers";

/**
 * Ordinary actions that went wrong in ways nothing else noticed: the page still
 * rendered, no error was thrown, and what the reader did was lost or landed
 * somewhere else.
 */

const PHONE = { width: 390, height: 844 };

/** The saved document. Writes are debounced, so poll rather than read once. */
function stored(page: Page) {
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem("memory-palace-data:v1") ?? "null"),
  );
}

async function addRoom(page: Page, name: string) {
  await page.getByRole("button", { name: "Add room" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create room" }).click();
  await expect(page.getByRole("link", { name: `Open ${name}` })).toBeAttached();
}

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("the navigation drawer covers the screen", async ({ page }) => {
    await openPalace(page, "./");
    await page.getByRole("button", { name: "Open navigation" }).click();
    await waitForAnimations(page);

    // The links showed either way; it was the panel behind them that had shrunk
    // to the header, so only its size tells the two apart.
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    const box = (await drawer.boundingBox())!;
    expect(box.y).toBe(0);
    expect(box.height).toBe(PHONE.height);
  });

  test("a small room's menu is not cut off by the room", async ({ page }) => {
    await openPalace(page, "./palace/");
    await addRoom(page, "Pantry");
    await page.getByRole("button", { name: "Actions for Pantry" }).click();
    await waitForAnimations(page);

    const item = page.getByRole("menuitem", { name: "Delete room" });
    const reachable = await item.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const y = box.top + box.height / 2;
      return [box.left + 4, box.right - 4].map((x) =>
        el.contains(document.elementFromPoint(x, y)),
      );
    });
    expect(reachable).toEqual([true, true]);
  });

  for (const [width, height] of [
    [844, 390],
    [568, 320],
  ]) {
    test(`a room's buttons can be reached at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openPalace(page, "./palace/");
      await openFirstRoom(page);
      await waitForAnimations(page);

      for (const name of ["Edit", "Delete", "Add object"]) {
        // `trial` runs every check a click does, being covered included.
        await page
          .locator("main")
          .getByRole("button", { name, exact: true })
          .click({ trial: true, timeout: 5000 });
      }
      const canvas = page.locator(".room-canvas-grain");
      expect((await canvas.boundingBox())!.height).toBeGreaterThan(100);
    });
  }

  test("a long room name stays clear of the buttons when held sideways", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await openPalace(page, "./palace/");
    await openFirstRoom(page);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByLabel("Name")
      .fill("Karşılaştırmalı felsefe ve etik üzerine uzun notlar");
    await dialog.getByRole("button", { name: /save/i }).click();

    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toContainText("Karşılaştırmalı");
    const overlap = await title.evaluate((el) => {
      const edit = [...document.querySelectorAll("main button")].find(
        (button) => button.textContent?.trim() === "Edit",
      )!;
      return el.getBoundingClientRect().right >
        edit.getBoundingClientRect().left
        ? "box"
        : el.scrollWidth > el.clientWidth
          ? "text"
          : null;
    });
    expect(overlap).toBeNull();
    expect((await title.boundingBox())!.height).toBeLessThan(40);
  });

  test("a room's buttons stay clear of its canvas", async ({ page }) => {
    await openPalace(page, "./palace/");
    await openFirstRoom(page);

    const canvas = page.locator(".room-canvas-grain");
    const button = page.getByRole("button", { name: "Add object" });
    await expect
      .poll(async () => {
        const a = (await button.boundingBox())!;
        return (await canvas.boundingBox())!.y - (a.y + a.height);
      })
      .toBeGreaterThanOrEqual(0);
  });
});

test("a dropped card lands where it was let go", async ({ page }) => {
  await openPalace(page, "./palace/");
  await openFirstRoom(page);
  await waitForAnimations(page);

  // Held by a corner. Dropping used to centre the card on the pointer, which is
  // invisible to a test that drags it by the middle.
  const card = objectCards(page).first();
  const from = (await card.boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 70, from.y + 50, { steps: 6 });
  await page.mouse.up();

  await expect
    .poll(async () => Math.round((await card.boundingBox())!.x - from.x))
    .toBe(60);
  expect(Math.round((await card.boundingBox())!.y - from.y)).toBe(40);
});

test("a link begun in one room does not finish in another", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await openFirstRoom(page);
  await objectCards(page).first().focus();
  await page.keyboard.press("l");
  await expect(page.getByText(/choose another object/)).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search" }).fill("laboratory");
  await page.getByRole("option", { name: /^The Laboratory/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "The Laboratory" }),
  ).toBeVisible();

  await objectCards(page).first().click();
  await expect(page.getByRole("dialog", { name: /^Edit / })).toBeVisible();
});

test("a room can be created after the last one was edited and deleted", async ({
  page,
}) => {
  await page.goto("./palace/");
  await page.getByRole("button", { name: /start empty/i }).click();
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("First");
  await page.getByRole("button", { name: "Create room" }).click();

  const menu = page.getByRole("button", { name: "Actions for First" });
  await menu.click();
  await page.getByRole("menuitem", { name: "Edit room" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await menu.click();
  await page.getByRole("menuitem", { name: "Delete room" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete room" })
    .click();

  await page.getByRole("button", { name: "Create a room" }).click();
  const dialog = page.getByRole("dialog", { name: "New room" });
  await expect(dialog.getByLabel("Name")).toHaveValue("");
  await dialog.getByLabel("Name").fill("Second");
  await dialog.getByRole("button", { name: "Create room" }).click();
  await expect(page.getByRole("link", { name: "Open Second" })).toBeVisible();
});

test("focus returns to the menu a dialog was opened from", async ({ page }) => {
  await openPalace(page, "./palace/");
  const menu = page.getByRole("button", { name: "Actions for The Study" });
  await menu.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Edit room" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(menu).toBeFocused();
});

test("rooms past a full plan get their own space, and keep it", async ({
  page,
  browserName,
}) => {
  // Three dialogs, each blurring the whole floor plan behind it, and Firefox
  // draws that in software here: this takes it four times as long as the rest.
  test.slow(browserName === "firefox");
  await openPalace(page, "./palace/");
  // The sample palace has room for two more of these.
  for (const name of ["One", "Two", "Three"]) await addRoom(page, name);

  /** Pairs of rooms drawn over one another. */
  const overlapping = () =>
    page.getByRole("link", { name: /^Open / }).evaluateAll((links) => {
      const boxes = links.map((link) => link.getBoundingClientRect());
      return boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            (b) =>
              a.left < b.right &&
              a.right > b.left &&
              a.top < b.bottom &&
              a.bottom > b.top,
          ),
      ).length;
    });
  await waitForAnimations(page);
  expect(await overlapping()).toBe(0);

  // Opening a palace repairs it, and a repair that thought the plan ended at
  // its first windowful would put them back on top of each other.
  await expect.poll(async () => (await stored(page))?.rooms.length).toBe(9);
  await page.reload();
  await expect(page.getByRole("link", { name: "Open Three" })).toBeAttached();
  await waitForAnimations(page);
  expect(await overlapping()).toBe(0);
});

test("a new room's dialog starts in its name field", async ({ page }) => {
  await openPalace(page, "./palace/");
  await page.getByRole("button", { name: "Add room" }).click();
  await expect(page.getByRole("dialog").getByLabel("Name")).toBeFocused();
});

test("F does not drive the page behind a dialog", async ({ page }) => {
  await openPalace(page, "./palace/");
  await page.getByRole("button", { name: "Add room" }).click();
  await page.getByRole("button", { name: "Close dialog" }).focus();
  await page.keyboard.press("f");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expectChrome(page, true);
});

test("Enter in the palette opens what was typed, not what was listed", async ({
  page,
}) => {
  await openPalace(page, "./");
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByRole("combobox", { name: "Search" });
  await expect(input).toBeFocused();

  // Both events in one task: Enter arrives before React has drawn the results,
  // which is what a fast typist or a large palace does without trying.
  await input.evaluate((el: HTMLInputElement) => {
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    setValue.call(el, "hot sauce ferment");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
  });

  await expect(
    page.getByRole("dialog", { name: /^Edit Hot sauce ferment/ }),
  ).toBeVisible();
});

test("a Turkish title is found however its i is typed", async ({ page }) => {
  await openPalace(page, "./");
  await page.getByLabel("New object title").fill("Işık ve İstanbul");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: /^Edit / })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  for (const [query, marked] of [
    ["ışık", "Işık"],
    ["istanbul", "İstanbul"],
  ]) {
    await dialog.getByRole("combobox").fill(query);
    await expect(
      dialog.getByRole("option", { name: "Işık ve İstanbul" }).locator("mark"),
    ).toHaveText([marked]);
  }
});

test("editing a row far down the library keeps the reader there", async ({
  page,
}) => {
  await openPalace(page, "./library/");
  await expect
    .poll(async () => (await stored(page))?.objects.length)
    .toBeGreaterThan(0);

  // More rows than one page of the list. Seeded through storage, from another
  // document so the app's own save on the way out cannot overwrite it.
  const data = await stored(page);
  const [template] = data.objects;
  data.objects = Array.from({ length: 200 }, (_, i) => ({
    ...template,
    id: `row-${i}`,
    title: `Row ${String(i).padStart(3, "0")}`,
    pinned: false,
  }));
  data.connections = [];
  await page.addInitScript((json) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("memory-palace-data:v1", json);
  }, JSON.stringify(data));
  await page.reload();

  await page.getByLabel("Sort by").selectOption("title");
  const row = page.getByRole("button", { name: /Row 150/ });
  await expect(async () => {
    await page
      .getByRole("button", { name: /Row \d+/ })
      .last()
      .scrollIntoViewIfNeeded();
    await expect(row).toBeAttached({ timeout: 250 });
  }).toPass();
  await row.click();

  await page.getByRole("dialog").getByLabel("Content").fill("Edited");
  await expect
    .poll(async () => {
      const { objects } = await stored(page);
      return objects.find((o: { id: string }) => o.id === "row-150").content;
    })
    .toBe("Edited");

  await page.keyboard.press("Escape");
  await expect(row).toBeInViewport();
  await expect(row).toBeFocused();
});

test.describe("the graph", () => {
  const cursor = (page: Page) =>
    page.locator(`${GRAPH} [aria-selected="true"]`).getAttribute("aria-label");

  test("steps through all of a node's connections", async ({ page }) => {
    await openPalace(page, "./graph/");
    await graphSettled(page);
    await page.locator(GRAPH).focus();

    const nodes = await page.locator(`${GRAPH} [role="option"]`).count();
    let hub: string | null = null;
    for (let i = 0; i < nodes; i += 1) {
      await page.keyboard.press("ArrowRight");
      hub = await cursor(page);
      if (hub?.endsWith(", 3 connections")) break;
    }
    expect(hub).toMatch(/3 connections$/);

    const visited = new Set<string | null>();
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press("ArrowDown");
      visited.add(await cursor(page));
    }
    expect(visited.size).toBe(3);
    expect(visited).not.toContain(hub);
  });

  test("comes back to full strength after its highlighted node is deleted", async ({
    page,
  }) => {
    await openPalace(page, "./graph/");
    await graphSettled(page);
    await page.locator(GRAPH).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await page
      .getByRole("dialog", { name: /^Edit / })
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Delete object?" })
      .getByRole("button", { name: "Delete", exact: true })
      .click();

    await expect(
      page.locator(`${GRAPH} [role="option"][opacity="0.18"]`),
    ).toHaveCount(0);
    // The graph the reader came from, not the page's fallback.
    await expect(page.locator(GRAPH)).toBeFocused();
  });

  test("moves a node to its new room's colour and name", async ({ page }) => {
    await openPalace(page, "./graph/");
    await graphSettled(page);
    await page.locator(GRAPH).focus();
    await page.keyboard.press("ArrowRight");
    expect(await cursor(page)).not.toContain("The Laboratory");

    await page.keyboard.press("Enter");
    const editor = page.getByRole("dialog", { name: /^Edit / });
    await editor
      .getByRole("combobox", { name: "Room" })
      .selectOption({ label: "The Laboratory" });
    await page.keyboard.press("Escape");
    expect(await cursor(page)).toContain("The Laboratory");
  });
});
