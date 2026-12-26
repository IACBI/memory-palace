import { expect, test, type Page } from "@playwright/test";
import { openPalace, scan, waitForAnimations } from "./helpers";

/**
 * Moving and resizing rooms on the floor plan.
 *
 * The sample palace fills columns 1 to 12 and rows 1 to 8 apart from the four
 * by two cells under The Conservatory, which is the room these tests move.
 */

interface Position {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DATA_KEY = "memory-palace-data:v1";
const CONSERVATORY = { x: 5, y: 3, w: 4, h: 3 };

/** Where the saved document has a room. */
function savedPosition(page: Page, name: string): Promise<Position> {
  return page.evaluate(
    ([key, wanted]) =>
      JSON.parse(localStorage.getItem(key) ?? "null")?.rooms.find(
        (room: { name: string }) => room.name === wanted,
      )?.position,
    [DATA_KEY, name],
  );
}

async function expectSaved(page: Page, name: string, position: Position) {
  await expect.poll(() => savedPosition(page, name)).toEqual(position);
}

const toggle = (page: Page) => page.getByRole("button", { name: "Arrange" });

/** A room while it is being arranged. */
const movable = (page: Page, name: string) =>
  page.locator("[data-room-focus]").and(page.getByRole("button", { name }));

async function startArranging(page: Page) {
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await waitForAnimations(page);
}

/** The distance between two cells of the plan, in px. */
function cellSize(page: Page) {
  return page.locator(".palace-floor").evaluate((floor) => {
    const style = getComputedStyle(floor);
    return {
      x: parseFloat(style.gridTemplateColumns) + parseFloat(style.columnGap),
      y: parseFloat(style.gridTemplateRows) + parseFloat(style.rowGap),
    };
  });
}

/** Where to take hold of a room, scrolled to first if the window ends before it. */
async function gripOf(
  page: Page,
  name: string,
  grip: "room" | "corner" = "room",
) {
  const room = movable(page, name);
  const find = async () => {
    const box = (await room.boundingBox())!;
    return grip === "room"
      ? { x: box.x + 40, y: box.y + 30 }
      : { x: box.x + box.width - 12, y: box.y + box.height - 12 };
  };
  if ((await find()).x > page.viewportSize()!.width - 12) {
    await room.evaluate((el) =>
      el.scrollIntoView({ block: "nearest", inline: "center" }),
    );
  }
  return find();
}

/**
 * Takes the pointer to the bottom of the window, ahead of a drag that goes there.
 *
 * Playwright's Firefox opens with 48px more toolbar than it made room for, and
 * puts that right only when a move first aims below the part that fits. That
 * move itself stops short, which here would be short of the edge that scrolls.
 */
async function reachBottom(page: Page) {
  await page.mouse.move(10, page.viewportSize()!.height - 2);
}

/** Presses a room, or its corner, and carries it by whole cells. */
async function carry(
  page: Page,
  name: string,
  by: [columns: number, rows: number],
  grip: "room" | "corner" = "room",
) {
  const from = await gripOf(page, name, grip);
  const cell = await cellSize(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by[0] * cell.x, from.y + by[1] * cell.y, {
    steps: 10,
  });
}

test("a room is dragged to a free spot, and stays there", async ({ page }) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(0);

  await carry(page, "The Conservatory", [0, 2]);
  await expect(page.locator("[data-landing]")).toBeVisible();
  await expect(page.locator("[data-taken]")).toHaveCount(0);
  await page.mouse.up();

  const moved = { ...CONSERVATORY, y: 5 };
  await expect(page.locator("[data-landing]")).toHaveCount(0);
  await expectSaved(page, "The Conservatory", moved);

  await page.reload();
  await expect(
    page.getByRole("link", { name: "Open The Conservatory" }),
  ).toBeVisible();
  expect(await savedPosition(page, "The Conservatory")).toEqual(moved);
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
});

test("the corner resizes a room, down to two cells", async ({ page }) => {
  await openPalace(page, "./palace/");
  await startArranging(page);

  await carry(page, "The Conservatory", [-1, 1], "corner");
  await page.mouse.up();
  await expectSaved(page, "The Conservatory", { ...CONSERVATORY, w: 3, h: 4 });

  await carry(page, "The Conservatory", [-3, -4], "corner");
  await page.mouse.up();
  await expectSaved(page, "The Conservatory", { ...CONSERVATORY, w: 2, h: 2 });
});

test("text that was selected before is not dragged in a room's place", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await page.evaluate(() => getSelection()!.selectAllChildren(document.body));
  await carry(page, "The Conservatory", [0, 2]);
  await expect(page.locator("[data-landing]")).toBeVisible();
  await page.mouse.up();
  await expectSaved(page, "The Conservatory", { ...CONSERVATORY, y: 5 });
});

test("a room is never dropped onto another", async ({ page }) => {
  await openPalace(page, "./palace/");
  await startArranging(page);

  // Over free cells first, then onto The Archive.
  await carry(page, "The Conservatory", [0, 2]);
  const cell = await cellSize(page);
  const box = (await movable(page, "The Conservatory").boundingBox())!;
  await page.mouse.move(box.x + 40 - 3 * cell.x, box.y + 30, { steps: 10 });
  await expect(page.locator("[data-taken]")).toBeVisible();
  await expect(page.getByText("Taken")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-taken]")).toHaveCount(0);
  await expectSaved(page, "The Conservatory", { ...CONSERVATORY, y: 5 });

  // Growing into a neighbour is refused in the same way.
  await carry(page, "The Study", [2, 0], "corner");
  await expect(page.locator("[data-taken]")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-taken]")).toHaveCount(0);
  await expectSaved(page, "The Study", { x: 0, y: 0, w: 5, h: 5 });
});

test("the plan grows under a room dragged past its last row", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);

  await reachBottom(page);
  const from = await gripOf(page, "The Gallery");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // Held at the bottom edge, the plan scrolls on its own.
  const bottom = page.viewportSize()!.height - 8;
  await page.mouse.move(from.x, bottom, { steps: 10 });
  await expect
    .poll(() =>
      page
        .locator("[data-landing]")
        .evaluate((el) => parseInt(getComputedStyle(el).gridRowStart)),
    )
    .toBeGreaterThan(8);
  await page.mouse.up();

  await expect
    .poll(async () => (await savedPosition(page, "The Gallery")).y)
    .toBeGreaterThanOrEqual(8);
  // Let go with most of it below the window, so the plan has to follow it.
  await expect(movable(page, "The Gallery")).toBeInViewport({ ratio: 0.9 });
});

test("Escape puts a carried room back, then leaves the mode", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  const before = (await movable(page, "The Conservatory").boundingBox())!;

  await carry(page, "The Conservatory", [0, 2]);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-landing]")).toHaveCount(0);
  await page.mouse.up();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  const after = (await movable(page, "The Conservatory").boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);

  await page.keyboard.press("Escape");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  expect(await savedPosition(page, "The Conservatory")).toEqual(CONSERVATORY);
});

test("in full screen, too, Escape is about the carried room first", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await page.keyboard.press("f");
  const immersive = page.locator("html[data-immersive]");
  await expect(immersive).toBeAttached();
  await waitForAnimations(page);

  await carry(page, "The Conservatory", [0, 2]);
  await expect(page.locator("[data-landing]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-landing]")).toHaveCount(0);
  await page.mouse.up();
  await expect(immersive).toBeAttached();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  expect(await savedPosition(page, "The Conservatory")).toEqual(CONSERVATORY);
});

test("Escape in the very moment a room is lifted is about that room", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  const from = await gripOf(page, "The Conservatory");
  await page.evaluate(() => {
    addEventListener("pointerdown", ({ pointerId, clientX, clientY }) => {
      // Both in one task, which leaves no time to draw the room as carried.
      setTimeout(() => {
        const move = { pointerId, clientX, clientY: clientY + 30 };
        dispatchEvent(new PointerEvent("pointermove", move));
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
        document.documentElement.dataset.escaped = "";
      });
    });
  });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await expect(page.locator("html[data-escaped]")).toBeAttached();
  await page.mouse.up();

  await waitForAnimations(page);
  await expect(page.locator("[data-landing]")).toHaveCount(0);
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  expect(await savedPosition(page, "The Conservatory")).toEqual(CONSERVATORY);
});

test("each drag is one step to undo", async ({ page }) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await carry(page, "The Conservatory", [0, 1]);
  await page.mouse.up();
  await carry(page, "The Conservatory", [0, 1]);
  await page.mouse.up();
  await expectSaved(page, "The Conservatory", { ...CONSERVATORY, y: 5 });

  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByText("Undid: moved a room")).toBeVisible();
  await expectSaved(page, "The Conservatory", { ...CONSERVATORY, y: 4 });
  await page.keyboard.press("ControlOrMeta+z");
  await expectSaved(page, "The Conservatory", CONSERVATORY);
});

test("rooms are moved and resized from the keyboard", async ({ page }) => {
  await openPalace(page, "./palace/");
  await toggle(page).focus();
  await page.keyboard.press("Enter");
  const room = movable(page, "The Conservatory");
  await room.focus();
  await expect(room).toHaveAccessibleDescription(
    /column 6, row 4, 4 by 3\. Arrow keys move/,
  );

  // Presses up to 800ms apart are one burst, and a loaded machine is slower.
  await page.clock.setFixedTime(new Date());
  const status = page.locator("main [aria-live=polite]");
  await page.keyboard.press("ArrowDown");
  await expect(status).toHaveText("The Conservatory, column 6, row 5, 4 by 3");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(status).toHaveText("The Conservatory, column 6, row 6, 3 by 3");
  await expectSaved(page, "The Conservatory", { x: 5, y: 5, w: 3, h: 3 });

  // All one burst, so all one step.
  await page.keyboard.press("ControlOrMeta+z");
  await expectSaved(page, "The Conservatory", CONSERVATORY);
  await expect(room).toBeFocused();
});

test("a key jumps over a neighbour, or says there is nowhere to go", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  const status = page.locator("main [aria-live=polite]");

  const study = movable(page, "The Study");
  await study.focus();
  await page.keyboard.press("ArrowRight");
  await expect(status).toHaveText("No free spot to the right of The Study");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(status).toHaveText("The Study can't get any wider here");

  // Past The Archive, onto rows the plan did not have.
  await page.keyboard.press("ArrowDown");
  await expect(status).toHaveText("The Study, column 1, row 9, 5 by 5");
  await expect(study).toBeFocused();
  await expect(study).toBeInViewport({ ratio: 0.9 });
  await expectSaved(page, "The Study", { x: 0, y: 8, w: 5, h: 5 });
});

test("a room's menu starts arranging with that room, and focus comes back", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await page.getByRole("button", { name: "Actions for The Archive" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Move or resize" }).click();
  await expect(movable(page, "The Archive")).toBeFocused();

  await page.keyboard.press("Escape");
  const link = page.getByRole("link", { name: "Open The Archive" });
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { level: 1, name: "The Archive" }),
  ).toBeVisible();
});

test("Done brings the links back and returns focus to Arrange", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await movable(page, "The Study").click();
  await expect(page).toHaveURL(/\/palace\/?$/);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(toggle(page)).toBeFocused();
  await expect(page.locator("[data-resize-handle]")).toHaveCount(0);

  await page.getByRole("link", { name: "Open The Study" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "The Study" }),
  ).toBeVisible();

  // The mode belongs to the visit, not to the app.
  await page.getByRole("link", { name: "Palace", exact: true }).last().click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
});

test("rooms that already overlap can be pulled apart", async ({ page }) => {
  await openPalace(page, "./palace/");
  await expectSaved(page, "The Study", { x: 0, y: 0, w: 5, h: 5 });
  // Seeded from another document, so the app's save on the way out cannot
  // write over it.
  await page.addInitScript((key) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const data = JSON.parse(localStorage.getItem(key)!);
    data.rooms = data.rooms.slice(0, 2);
    for (const room of data.rooms) room.position = { x: 0, y: 0, w: 3, h: 3 };
    data.objects = data.connections = data.activity = [];
    localStorage.setItem(key, JSON.stringify(data));
  }, DATA_KEY);
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Open The Study" }),
  ).toBeAttached();

  await startArranging(page);
  // The later of the two lies on top, which is the one a pointer can reach.
  await carry(page, "The Laboratory", [4, 1]);
  await page.mouse.up();
  await expectSaved(page, "The Laboratory", { x: 4, y: 1, w: 3, h: 3 });
  expect(await savedPosition(page, "The Study")).toMatchObject({ x: 0, y: 0 });
});

/** How far the plan has scrolled, and how far it can. */
function scrolling(page: Page) {
  return page.locator(".palace-floor").evaluate((floor) => {
    const view = floor.parentElement!;
    return {
      left: view.scrollLeft,
      top: view.scrollTop,
      width: view.scrollWidth,
      height: view.scrollHeight,
      bottom: view.getBoundingClientRect().bottom,
      floorBottom: floor.getBoundingClientRect().bottom,
    };
  });
}

/** The first row and column of the landing spot on show, counted from 0. */
function shownLanding(page: Page) {
  return page.locator("[data-landing]").evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      x: parseInt(style.gridColumnStart) - 1,
      y: parseInt(style.gridRowStart) - 1,
    };
  });
}

test.describe("scrolling while a room is carried", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("a room held at the bottom edge scrolls to the plan's end, and no further", async ({
    page,
  }) => {
    await openPalace(page, "./palace/");
    await startArranging(page);
    await reachBottom(page);
    const box = (await movable(page, "The Study").boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, 716, { steps: 5 });

    // The pointer stays where it is from here on.
    await expect
      .poll(async () => (await scrolling(page)).top)
      .toBeGreaterThan(300);
    let last = -1;
    await expect
      .poll(async () => {
        const { top } = await scrolling(page);
        const settled = top === last;
        last = top;
        return settled;
      })
      .toBe(true);
    const { bottom, floorBottom } = await scrolling(page);
    expect(bottom - floorBottom).toBeLessThan(100);
  });

  test("a room held at the right edge of a plan that fits scrolls nothing", async ({
    page,
  }) => {
    await openPalace(page, "./palace/");
    await startArranging(page);
    const { width } = await scrolling(page);
    const box = (await movable(page, "The Conservatory").boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(1276, box.y + 30, { steps: 5 });
    await expect(page.locator("[data-landing]")).toBeVisible();
    await page.waitForTimeout(600);
    expect(await scrolling(page)).toMatchObject({ left: 0, width });
  });

  test("a sideways move that began near an edge does not scroll", async ({
    page,
  }) => {
    await openPalace(page, "./palace/");
    await startArranging(page);
    await reachBottom(page);
    const box = (await movable(page, "The Archive").boundingBox())!;
    const y = box.y + box.height - 12;
    expect(y).toBeGreaterThan(720 - 56);
    await page.mouse.move(box.x + 40, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, y + 3, { steps: 5 });
    await expect(page.locator("[data-landing]")).toBeVisible();
    await page.waitForTimeout(600);
    expect((await scrolling(page)).top).toBe(0);
  });

  test("the landing spot follows the wheel, and is where the room goes", async ({
    page,
    browserName,
  }) => {
    await openPalace(page, "./palace/");
    await startArranging(page);
    await carry(page, "The Conservatory", [0, 1]);
    await expect.poll(() => shownLanding(page)).toEqual({ x: 5, y: 4 });

    // To the end of the plan, where every spot under the pointer is free.
    if (browserName === "webkit") {
      // On Linux a wheel stops after some 40px once a pressed button has moved,
      // on a page with none of this code as well, and an emulated phone has no
      // wheel at all. To the plan, a second hand's scroll is all the same.
      await page
        .locator(".palace-floor")
        .evaluate((floor) => floor.parentElement!.scrollBy(0, 2000));
    } else await page.mouse.wheel(0, 2000);
    await expect
      .poll(async () => (await shownLanding(page)).y)
      .toBeGreaterThan(7);
    const shown = await shownLanding(page);
    await page.mouse.up();
    await expectSaved(page, "The Conservatory", { ...CONSERVATORY, ...shown });
  });
});

test("a room changed while it is carried is let go, and says so", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  const room = movable(page, "The Conservatory");
  await room.focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await expectSaved(page, "The Conservatory", { ...CONSERVATORY, w: 3 });

  await carry(page, "The Conservatory", [0, 2]);
  await expect(page.locator("[data-landing]")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("[data-landing]")).toHaveCount(0);
  await page.mouse.up();
  await expectSaved(page, "The Conservatory", CONSERVATORY);
  await expect(page.locator("main [aria-live=polite]")).toHaveText(
    "The Conservatory changed while you were moving it, so it was let go",
  );
});

test("a room deleted while it is carried leaves nothing behind", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await expectSaved(page, "The Conservatory", CONSERVATORY);
  await carry(page, "The Conservatory", [0, 2]);
  await expect(page.locator("[data-landing]")).toBeVisible();

  // What a save from another tab looks like from here.
  await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!);
    data.rooms = data.rooms.filter(
      (room: { name: string }) => room.name !== "The Conservatory",
    );
    localStorage.setItem(key, JSON.stringify(data));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  }, DATA_KEY);
  await expect(movable(page, "The Conservatory")).toHaveCount(0);
  await expect(page.locator("[data-landing]")).toHaveCount(0);
  await page.mouse.up();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
});

test("the right button does not pick a room up", async ({ page }) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  const box = (await movable(page, "The Conservatory").boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 30);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(box.x + 40, box.y + 200, { steps: 5 });
  await expect(page.locator("[data-landing]")).toHaveCount(0);
  await page.mouse.up({ button: "right" });
  expect(await savedPosition(page, "The Conservatory")).toEqual(CONSERVATORY);
});

test("arrow keys are left alone with Ctrl, and behind a dialog", async ({
  page,
}) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  const room = movable(page, "The Conservatory");
  await room.focus();
  await page.keyboard.press("Control+ArrowDown");
  await expect(room).toHaveAccessibleDescription(/row 4/);

  await page.keyboard.press("Shift+Slash");
  await expect(
    page.getByRole("dialog", { name: "Keyboard shortcuts" }),
  ).toBeVisible();
  await room.evaluate((el: HTMLElement) => el.focus());
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(room).toHaveAccessibleDescription(/row 4/);
});

test("the same answer twice is said twice", async ({ page }) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await movable(page, "The Conservatory").focus();
  // The exact text: a live region that does not change is not read out.
  const said = () =>
    page.locator("main [aria-live=polite]").evaluate((el) => el.textContent);

  await page.keyboard.press("ArrowDown");
  await expect.poll(said).toContain("row 5");
  const moved = await said();
  await page.keyboard.press("Enter");
  await expect.poll(said).not.toBe(moved);
  expect((await said())!.trim()).toBe(moved!.trim());

  const asked = await said();
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ArrowDown");
  await expect.poll(said).not.toBe(asked);
  expect((await said())!.trim()).toBe(asked!.trim());
});

test("Escape on Done returns focus to Arrange", async ({ page }) => {
  await openPalace(page, "./palace/");
  await startArranging(page);
  await page.getByRole("button", { name: "Done" }).focus();
  await page.keyboard.press("Escape");
  await expect(toggle(page)).toBeFocused();
});

test("a menu does not stay open over a dialog", async ({ page }) => {
  await openPalace(page, "./palace/");
  const trigger = page.getByRole("button", { name: "Actions for The Study" });
  for (const [keys, name] of [
    ["Shift+Slash", "Keyboard shortcuts"],
    ["ControlOrMeta+k", "Command palette"],
  ]) {
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press(keys);
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});

test("on a phone a menu opens above the message it overlaps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openPalace(page, "./palace/");
  await page.getByRole("button", { name: "Add room" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Pantry");
  await dialog.getByRole("button", { name: "Create room" }).click();
  await page.getByRole("button", { name: "Actions for Pantry" }).click();
  await waitForAnimations(page);

  const message = page.getByRole("status").getByText(/Pantry/);
  const toast = (await message.locator("..").boundingBox())!;
  const menu = page.getByRole("menu");
  const box = (await menu.boundingBox())!;
  const top = Math.max(toast.y, box.y);
  const bottom = Math.min(toast.y + toast.height, box.y + box.height);
  expect(bottom, "the two overlap").toBeGreaterThan(top);
  expect(
    await menu.evaluate(
      (el, [x, y]) => el.contains(document.elementFromPoint(x, y)),
      [box.x + box.width / 2, (top + bottom) / 2],
    ),
  ).toBe(true);
});

test.describe("the header", () => {
  /** How far the plan's top edge sits below everything in the header. */
  const clearance = (page: Page) =>
    page.locator(".palace-floor").evaluate((floor) => {
      const header = document.querySelector("main h1")!.parentElement!;
      const bottom = Math.max(
        ...[header, ...header.parentElement!.children].map(
          (el) => el.getBoundingClientRect().bottom,
        ),
        header.parentElement!.getBoundingClientRect().bottom,
      );
      return floor.getBoundingClientRect().top - bottom;
    });

  for (const [width, height, rootFont] of [
    [320, 568, 16],
    [1280, 720, 16],
    [1280, 720, 32],
    [375, 812, 24],
  ]) {
    test(`leaves the plan clear at ${width}x${height} with ${rootFont}px text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openPalace(page, "./palace/");
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}px`;
      }, rootFont);
      await waitForAnimations(page);
      await expect.poll(() => clearance(page)).toBeGreaterThanOrEqual(0);
    });
  }

  test("does not shift the plan as it loads", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openPalace(page, "./palace/");
    await expectSaved(page, "The Study", { x: 0, y: 0, w: 5, h: 5 });
    await page.addInitScript(() => {
      // Large enough for the title to take a second line, and there as soon as
      // the document is: set any later, it would be what moves the plan.
      new MutationObserver(() =>
        document.documentElement?.style.setProperty("font-size", "20px"),
      ).observe(document, { childList: true });

      const tops = ((window as unknown as { tops: number[] }).tops = []);
      const look = () => {
        const floor = document.querySelector(".palace-floor");
        const header = document.getElementById("palace-header");
        if (floor && header) {
          // From the header, which arrives with the same animation.
          const top =
            floor.getBoundingClientRect().top -
            header.getBoundingClientRect().top;
          (tops as number[]).push(Math.round(top));
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.reload();
    await expect(
      page.getByRole("link", { name: "Open The Study" }),
    ).toBeVisible();
    await waitForAnimations(page);
    expect(await clearance(page)).toBeGreaterThanOrEqual(0);

    // The placeholder's frames and the plan's alike.
    const tops = await page.evaluate(
      () => (window as unknown as { tops: number[] }).tops,
    );
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
  });
});

test("an empty plan has nothing to arrange", async ({ page }) => {
  await page.goto("./palace/");
  await page.getByRole("button", { name: /start empty/i }).click();
  await expect(toggle(page)).toBeDisabled();
});

for (const theme of ["palace", "parchment"]) {
  test(`arranging has no axe violations in ${theme}`, async ({ page }) => {
    await openPalace(page, "./palace/");
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await startArranging(page);
    expect((await scan(page)).violations).toEqual([]);

    await carry(page, "The Study", [1, 1]);
    await expect(page.locator("[data-taken]")).toBeVisible();
    expect((await scan(page)).violations).toEqual([]);
  });
}

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });

  /** Real touches: the browser decides between scrolling and the page. */
  async function finger(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    const send = (
      type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
      points: { x: number; y: number }[] = [],
    ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    let at = { x: 0, y: 0 };
    return {
      async down(x: number, y: number) {
        at = { x, y };
        await send("touchStart", [at]);
      },
      async by(dx: number, dy: number, steps = 10) {
        const from = at;
        for (let i = 1; i <= steps; i += 1) {
          at = { x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps };
          await send("touchMove", [at]);
        }
      },
      up: () => send("touchEnd"),
      cancel: () => send("touchCancel"),
    };
  }

  const scrolled = (page: Page) =>
    page
      .locator(".palace-floor")
      .evaluate((floor) => floor.parentElement!.scrollLeft);

  test("the header keeps to one row, clear of the rooms", async ({ page }) => {
    await openPalace(page, "./palace/");
    const floor = (await page.locator(".palace-floor").boundingBox())!;
    for (const name of ["Arrange", "Add room"]) {
      const box = (await page.getByRole("button", { name }).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y + box.height).toBeLessThanOrEqual(floor.y);
    }
  });

  test.describe("under real touches", () => {
    test.skip(
      ({ browserName }) => browserName !== "chromium",
      "Playwright can send a finger's moves to Chromium only",
    );

    test("a swipe over a room scrolls the plan and moves nothing", async ({
      page,
    }) => {
      await openPalace(page, "./palace/");
      await startArranging(page);
      const touch = await finger(page);
      await touch.down(250, 400);
      await touch.by(-180, 0);
      await expect.poll(() => scrolled(page)).toBeGreaterThan(80);
      await touch.up();
      await expect(page.locator("[data-landing]")).toHaveCount(0);
      expect(await savedPosition(page, "The Study")).toEqual({
        x: 0,
        y: 0,
        w: 5,
        h: 5,
      });
    });

    test("a held room follows the finger, and a cancelled one goes back", async ({
      page,
    }) => {
      await openPalace(page, "./palace/");
      await startArranging(page);
      const room = movable(page, "The Conservatory");
      await room.evaluate((el) => el.scrollIntoView({ inline: "center" }));
      const cell = await cellSize(page);
      const touch = await finger(page);
      const landing = page.locator("[data-landing]");

      const box = (await room.boundingBox())!;
      const start = await scrolled(page);
      await touch.down(box.x + 100, box.y + 40);
      await expect(landing).toBeVisible();
      await touch.by(0, 2 * cell.y);
      await touch.cancel();
      await expect(landing).toHaveCount(0);
      expect(Math.abs((await room.boundingBox())!.y - box.y)).toBeLessThan(1);

      await touch.down(box.x + 100, box.y + 40);
      await expect(landing).toBeVisible();
      await touch.by(0, 2 * cell.y);
      expect(await scrolled(page)).toBe(start);
      await touch.up();
      await expectSaved(page, "The Conservatory", { ...CONSERVATORY, y: 5 });
    });

    test("a second finger does not pick up another room", async ({ page }) => {
      await openPalace(page, "./palace/");
      await startArranging(page);
      const cdp = await page.context().newCDPSession(page);
      const send = (type: "touchStart" | "touchMove", y: number, both = true) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: [
            { x: 80, y, id: 0 },
            ...(both ? [{ x: 150, y: 640, id: 1 }] : []),
          ],
        });
      // The first on The Study, the second on The Archive.
      await send("touchStart", 300, false);
      await expect(page.locator("[data-landing]")).toBeVisible();
      await send("touchStart", 300);
      await page.waitForTimeout(400);
      await send("touchMove", 330);
      await expect(page.locator("[data-landing]")).toHaveCount(1);
      expect(await shownLanding(page)).toEqual({ x: 0, y: 0 });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await expect(page.locator("[data-landing]")).toHaveCount(0);
      expect(await savedPosition(page, "The Archive")).toMatchObject({
        x: 0,
        y: 5,
      });
    });

    test("the corner resizes without holding", async ({ page }) => {
      await openPalace(page, "./palace/");
      await startArranging(page);
      const room = movable(page, "The Conservatory");
      await room.evaluate((el) => el.scrollIntoView({ inline: "center" }));
      const cell = await cellSize(page);
      const box = (await room.boundingBox())!;

      const touch = await finger(page);
      // At the far side of the 44px target from the corner itself.
      await touch.down(box.x + box.width - 40, box.y + box.height - 40);
      await touch.by(-cell.x, cell.y);
      await touch.up();
      await expectSaved(page, "The Conservatory", {
        ...CONSERVATORY,
        w: 3,
        h: 4,
      });
    });
  });

  test("a finger has to hold a room to carry it", async ({ page }) => {
    // The page's half of the tests above, in every browser: events made by hand
    // leave out only what the browser would do with the touch itself.
    await page.addInitScript(() => {
      addEventListener("pointermove", (event) => {
        if (event.isTrusted) {
          document.documentElement.dataset.pointer = `${event.pointerId}`;
        }
      });
    });
    await openPalace(page, "./palace/");
    await startArranging(page);
    const from = await gripOf(page, "The Conservatory");
    const cell = await cellSize(page);
    const landing = page.locator("[data-landing]");
    // A pointer can be captured only if the browser knows it, so the finger
    // goes by the mouse's number.
    await page.mouse.move(from.x, from.y);
    const send = (type: string, dy = 0, name = "The Conservatory") =>
      sendAll([type], dy, name);
    /** All at once. Says whether the last was left for the browser to act on. */
    const sendAll = (types: string[], dy = 0, name = "The Conservatory") =>
      movable(page, name).evaluate(
        (el, { types, x, y, dy, other }) => {
          const known = Number(document.documentElement.dataset.pointer);
          return types
            .map((type) =>
              el.dispatchEvent(
                type === "touchmove"
                  ? new Event(type, { bubbles: true, cancelable: true })
                  : new PointerEvent(type, {
                      bubbles: true,
                      cancelable: true,
                      pointerType: "touch",
                      pointerId: other ? known + 50 : known,
                      clientX: x,
                      clientY: type === "pointerdown" ? y : y + dy,
                    }),
              ),
            )
            .at(-1);
        },
        { types, ...from, dy, other: name !== "The Conservatory" },
      );

    // Off before the hold is up: a swipe, left to the browser to scroll with.
    expect(await sendAll(["pointerdown", "pointermove", "touchmove"], 20)).toBe(
      true,
    );
    await page.waitForTimeout(500);
    await expect(landing).toHaveCount(0);
    await send("pointerup", 20);

    for (const [ending, position] of [
      ["pointercancel", CONSERVATORY],
      ["pointerup", { ...CONSERVATORY, y: 5 }],
    ] as const) {
      await send("pointerdown");
      await expect(landing).toBeVisible();
      // From here on the touch is the plan's, and a second one is nobody's.
      expect(await send("touchmove")).toBe(false);
      await send("pointerdown", 0, "The Study");
      await send("pointermove", 2 * cell.y);
      await expect
        .poll(() => shownLanding(page))
        .toEqual({ x: CONSERVATORY.x, y: 5 });
      await expect(landing).toHaveCount(1);
      await send(ending, 2 * cell.y);
      await expect(landing).toHaveCount(0);
      await expectSaved(page, "The Conservatory", position);
    }
    expect(await savedPosition(page, "The Study")).toMatchObject({
      x: 0,
      y: 0,
    });
  });
});
