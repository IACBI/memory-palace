import { expect, test, type Page } from "@playwright/test";
import { createSeedData } from "@/lib/seed-data";
import { objectCards, waitForAnimations } from "./helpers";

/**
 * A room at the sizes it is hard to fit into.
 *
 * Whatever the window and whatever the room is called, its name and its buttons
 * are in plain view, no card is on top of them, and enough is left of the canvas
 * to work on. Every one of these has been broken at one size while it was being
 * mended at another, so they are asserted together.
 */

/** The height the room's canvas may not fall below, by window. */
const WINDOWS = [
  { width: 320, height: 568, canvas: 300 },
  { width: 375, height: 667, canvas: 390 },
  { width: 375, height: 812, canvas: 530 },
  { width: 480, height: 320, canvas: 180 },
  { width: 568, height: 320, canvas: 180 },
  { width: 640, height: 800, canvas: 420 },
  { width: 667, height: 375, canvas: 235 },
  { width: 768, height: 1024, canvas: 640 },
  { width: 844, height: 390, canvas: 250 },
  { width: 1024, height: 768, canvas: 440 },
  { width: 1280, height: 800, canvas: 470 },
];

const NAMES = {
  short: "The Study",
  long: "Karşılaştırmalı felsefe, etik ve gündelik hayat üzerine uzun notlar",
  unbroken: "Muvaffakiyetsizleştiricileştiriveremeyebileceklerimizdenmişsiniz",
};

/** Where a card can be: dragging and the arrow keys stop at 3% and 97%. */
const CORNERS = [
  { x: 3, y: 3 },
  { x: 50, y: 3 },
  { x: 97, y: 3 },
  { x: 3, y: 97 },
  { x: 97, y: 97 },
];

/** Opens a room of this name with a card at each of these positions. */
async function openRoom(page: Page, name: string, positions = CORNERS) {
  const data = createSeedData();
  data.rooms[0] = { ...data.rooms[0], name };
  const [template] = data.objects;
  data.objects = positions.map((position, i) => ({
    ...template,
    id: `corner-${i}`,
    roomId: data.rooms[0].id,
    title: `Card ${i}`,
    position,
  }));
  data.connections = [];

  await page.addInitScript(
    (json) => localStorage.setItem("memory-palace-data:v1", json),
    JSON.stringify(data),
  );
  await page.goto(`./room/?r=${data.rooms[0].id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(objectCards(page)).toHaveCount(positions.length);
  await waitForAnimations(page);
}

async function layout(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    /** Whether a press anywhere on it lands on it: in the middle, or an edge. */
    const inTheOpen = (el: Element) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      return [
        [x, y],
        [left + 4, y],
        [right - 4, y],
        [x, top + 4],
        [x, bottom - 4],
      ].every(([px, py]) => el.contains(document.elementFromPoint(px, py)));
    };
    const main = document.querySelector("main")!;
    const title = main.querySelector("h1")!;
    const buttons = ["Edit", "Delete", "Add object"].map((label) =>
      [...main.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === label,
      )!,
    );
    return {
      window: { width: innerWidth, height: innerHeight },
      title: box(title),
      titleFits: title.scrollWidth <= title.clientWidth,
      covered: [title, ...buttons]
        .filter((el) => !inTheOpen(el))
        .map((el) => el.textContent),
      buttons: buttons.map(box),
      canvas: box(main.querySelector(".room-canvas-grain")!),
      cards: [...main.querySelectorAll("[data-object-id]")].map(box),
    };
  });
}

for (const [kind, name] of Object.entries(NAMES)) {
  test(`a room with a ${kind} name fits every window`, async ({ page }) => {
    await openRoom(page, name);

    for (const { width, height, canvas: least } of WINDOWS) {
      await test.step(`at ${width}x${height}`, async () => {
        await page.setViewportSize({ width, height });
        await expect
          .poll(async () => (await layout(page)).window)
          .toEqual({ width, height });
        const { title, titleFits, covered, buttons, canvas, cards } =
          await layout(page);

        expect(covered).toEqual([]);
        expect(titleFits).toBe(true);
        expect(title.bottom - title.top).toBeGreaterThan(20);
        expect(title.right).toBeLessThanOrEqual(width);
        expect(title.bottom).toBeLessThanOrEqual(canvas.top);
        for (const button of buttons) {
          expect(button.right).toBeLessThanOrEqual(width);
          expect(button.right - button.left).toBeGreaterThanOrEqual(43.9);
          expect(button.bottom - button.top).toBeGreaterThanOrEqual(43.9);
          expect(button.bottom).toBeLessThanOrEqual(canvas.top);
          const apart =
            button.left >= title.right ||
            button.top >= title.bottom ||
            button.bottom <= title.top;
          expect(apart, "a button is on top of the name").toBe(true);
        }

        expect(canvas.bottom).toBeCloseTo(height, 0);
        expect(canvas.bottom - canvas.top).toBeGreaterThanOrEqual(least);
        for (const card of cards) {
          expect(card.top).toBeGreaterThanOrEqual(canvas.top);
          expect(card.bottom).toBeLessThanOrEqual(canvas.bottom);
          expect(card.left).toBeGreaterThanOrEqual(canvas.left);
          expect(card.right).toBeLessThanOrEqual(canvas.right);
        }
      });
    }
  });
}

test("a card held inside the canvas is dropped where it was let go", async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await openRoom(page, NAMES.short);

  // Drawn well below the 3% it is stored at, or it would be half off the top.
  const card = page.getByRole("button", { name: /^Card 1/ });
  const from = (await card.boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 50, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.round((await card.boundingBox())!.y - from.y))
    .toBe(30);
  expect(Math.round((await card.boundingBox())!.x - from.x)).toBe(40);
});

test("text that was selected before is not dragged in a card's place", async ({
  page,
}) => {
  await openRoom(page, NAMES.short, [{ x: 50, y: 50 }]);
  await page.evaluate(() => getSelection()!.selectAllChildren(document.body));

  const card = page.getByRole("button", { name: /^Card 0/ });
  const from = (await card.boundingBox())!;
  // On its title: a browser drags selected text only when text is pressed.
  const title = (await card.getByText("Card 0").boundingBox())!;
  const start = { x: title.x + 10, y: title.y + title.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 60, start.y + 80, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.round((await card.boundingBox())!.y - from.y))
    .toBe(80);
  expect(Math.round((await card.boundingBox())!.x - from.x)).toBe(60);
});

test("the first arrow press moves a card held inside the canvas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await openRoom(page, NAMES.short);

  const card = page.getByRole("button", { name: /^Card 1/ });
  const from = (await card.boundingBox())!;
  await card.focus();
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(async () => (await card.boundingBox())!.y - from.y)
    .toBeGreaterThan(2);
});

test("an empty room can be filled on a phone held sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await openRoom(page, NAMES.short, []);

  const invitation = page.getByRole("heading", { name: "This room is empty" });
  await invitation.scrollIntoViewIfNeeded();
  await expect(invitation).toBeInViewport();
  await page.getByRole("button", { name: "Add object" }).last().click();
  await expect(page.getByRole("dialog", { name: /^Edit / })).toBeVisible();
});
