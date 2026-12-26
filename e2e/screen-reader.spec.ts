import { expect, test, type Page } from "@playwright/test";
import {
  graphSettled,
  objectCards,
  openFirstObject,
  openFirstRoom,
  openPalace,
  waitForAnimations,
} from "./helpers";

/**
 * What a screen reader is given to work with.
 *
 * The axe scans ask whether anything is missing; these ask whether what is
 * there is right: the outline of each page, the names and states of its
 * controls, what is said aloud when something changes, and where focus goes
 * when the thing that had it is gone. They read what the browser is told, not
 * what a screen reader makes of it. `docs/` has a checklist for that part.
 */

/** Every heading a screen reader would list, as `level name`. */
function outline(page: Page) {
  return page
    .getByRole("heading")
    .evaluateAll((headings) =>
      headings.map(
        (el) =>
          `${el.tagName.slice(1)} ${el.textContent!.replace(/\s+/g, " ").trim()}`,
      ),
    );
}

/** The controls a screen reader would announce as just "button" or "link". */
async function nameless(page: Page) {
  const found: string[] = [];
  for (const role of [
    "button",
    "link",
    "textbox",
    "combobox",
    "switch",
    "radio",
    "option",
    "listbox",
    "dialog",
    "radiogroup",
  ] as const) {
    const all = await page.getByRole(role).count();
    const named = await page.getByRole(role, { name: /\S/ }).count();
    if (named !== all) found.push(`${all - named} ${role}`);
  }
  return found;
}

/** Whether focus is on something inside the open dialog. */
function focusIsIn(page: Page, dialog: string | RegExp) {
  return page
    .getByRole("dialog", { name: dialog })
    .evaluate((panel) => panel.contains(document.activeElement));
}

/** The room's own live region, which is not a toast. */
const spoken = (page: Page) => page.locator("main span[aria-live=polite]");

test.describe("the outline of each page", () => {
  const PAGES: [string, string, (string | RegExp)[]][] = [
    [
      "the dashboard",
      "./",
      [
        /^1 (Good |Still awake)/,
        "2 Where you left off",
        "2 Recent objects",
        "2 Activity",
      ],
    ],
    [
      "the palace",
      "./palace/",
      [
        "1 The Palace",
        "2 The Study",
        "2 The Laboratory",
        "2 The Gallery",
        "2 The Conservatory",
        "2 The Map Room",
        "2 The Archive",
      ],
    ],
    ["the library", "./library/", ["1 Library"]],
    ["the graph", "./graph/", ["1 Graph", "2 Rooms"]],
    [
      "settings",
      "./settings/",
      [
        "1 Settings",
        "2 Appearance",
        "2 Palace data",
        "2 Offline",
        "2 Danger zone",
        "2 About",
        "3 Keyboard shortcuts",
        "4 Anywhere",
        "4 Full-screen canvases",
        "4 Arranging the floor plan",
        "4 Room canvas",
        "4 Knowledge graph",
        "4 Command palette",
        "4 Object editor",
      ],
    ],
  ];

  for (const [name, path, headings] of PAGES) {
    test(`${name} has its landmarks, headings and names`, async ({ page }) => {
      await openPalace(page, path);
      await expect
        .poll(() => outline(page))
        .toEqual(
          headings.map((heading) =>
            typeof heading === "string"
              ? heading
              : expect.stringMatching(heading),
          ),
        );
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("banner")).toHaveCount(1);
      expect(await nameless(page)).toEqual([]);
    });
  }

  test("a room has its name for a title, a heading and a card for each object", async ({
    page,
  }) => {
    await openPalace(page, "./palace/");
    await page.getByRole("link", { name: "Open The Study" }).click();
    await expect(objectCards(page).first()).toBeVisible();

    await expect(page).toHaveTitle("The Study · Memory Palace");
    expect(await outline(page)).toEqual(["1 The Study"]);
    expect(await nameless(page)).toEqual([]);
    await expect(page.getByRole("main")).toMatchAriaSnapshot(`
      - main:
        - link "Palace"
        - heading "The Study" [level=1]
        - paragraph: Philosophy, ethics, and the examined life. 4 objects
        - button "Edit"
        - button "Delete"
        - button "Add object"
        - button "The Stoic morning premeditation, Note, pinned"
        - button "Dichotomy of control as a filter, Idea"
        - button "Enchiridion — full text (MIT Classics), Link"
        - button "Amor fati vs. Stoic acceptance, Note"
        - paragraph: /Press Enter to edit, arrow keys to move the object/
        - button "Fill the screen"
    `);
    await expect(objectCards(page).first()).toHaveAccessibleDescription(
      /^Press Enter to edit, arrow keys to move the object/,
    );
  });

  test("an empty page's invitation is the heading under its title", async ({
    page,
  }) => {
    await page.goto("./");
    await page.getByRole("button", { name: /start empty/i }).click();
    await expect
      .poll(() => outline(page))
      .toEqual([
        expect.stringMatching(/^1 (Good |Still awake)/),
        "2 Begin your palace",
      ]);
    for (const [path, title, invitation] of [
      ["./palace/", "1 The Palace", "2 An empty floor plan"],
      ["./library/", "1 Library", "2 Nothing matches"],
      ["./graph/", "1 Graph", "2 Nothing to plot yet"],
    ]) {
      await page.goto(path);
      await expect.poll(() => outline(page)).toEqual([title, invitation]);
    }
  });
});

test("arriving in a room says which one", async ({ page }) => {
  await openPalace(page, "./palace/");
  await page.getByRole("link", { name: "Open The Study" }).click();
  await expect(spoken(page)).toHaveText("The Study, 4 objects.");
  await expect(page).toHaveTitle("The Study · Memory Palace");

  // Only the query string changes from one room to the next.
  await page.getByRole("button", { name: /^Search the palace/ }).click();
  await page.getByRole("combobox", { name: "Search" }).fill("laboratory");
  await page.getByRole("option", { name: /^The Laboratory/ }).click();
  await expect(spoken(page)).toHaveText("The Laboratory, 3 objects.");
  await expect(page).toHaveTitle("The Laboratory · Memory Palace");

  await page.getByRole("link", { name: "Palace", exact: true }).last().click();
  await expect(page).toHaveTitle("The Palace · Memory Palace");
});

test.describe("dialogs", () => {
  test("the first visit's welcome is announced, and holds focus", async ({
    page,
  }) => {
    await page.goto("./");
    const welcome = page.getByRole("dialog", {
      name: "Welcome to your Memory Palace",
    });
    await expect(welcome).toBeFocused();
    await expect(welcome).toHaveAccessibleDescription(/^Rooms hold ideas/);

    const sample = page.getByRole("button", { name: /^Explore a sample/ });
    const empty = page.getByRole("button", { name: /^Start empty/ });
    await page.keyboard.press("Tab");
    await expect(sample).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(empty).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(sample).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(empty).toBeFocused();

    // Whatever comes next starts from the page, not from nowhere.
    await page.keyboard.press("Enter");
    await expect(welcome).toBeHidden();
    await expect(page.getByRole("main")).toBeFocused();
  });

  test("the object editor names every field and walks through them in order", async ({
    page,
  }) => {
    await openFirstObject(page);
    const editor = page.getByRole("dialog", { name: /^Edit The Stoic/ });
    await expect(editor.getByRole("textbox", { name: "Title" })).toBeFocused();
    expect(await nameless(page)).toEqual([]);

    await expect(editor).toMatchAriaSnapshot(`
      - dialog "Edit The Stoic morning premeditation":
        - button "Close editor"
        - textbox "Title"
        - group "Type":
          - button "Note" [pressed]
          - button "Link"
        - textbox "Content"
        - group "Tags":
          - button "Remove tag stoicism"
          - textbox "Add a tag"
        - combobox "Room"
        - button "Pinned" [pressed]
        - group "Connections":
          - heading "Connections" [level=2]
          - list:
            - listitem:
              - button /^Dichotomy of control/
              - button "Remove connection to Dichotomy of control as a filter"
          - textbox "Search objects to connect"
          - textbox "Connection label"
        - button "Delete"
    `);

    const stops: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press("Tab");
      stops.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLInputElement;
          return (
            el.getAttribute("aria-label") ??
            el.labels?.[0]?.textContent ??
            el.textContent!
          ).trim();
        }),
      );
    }
    expect(stops).toEqual([
      "Note",
      "Link",
      "Idea",
      "File",
      "Content",
      "Remove tag stoicism",
      "Remove tag marcus-aurelius",
      "Remove tag habit",
      "Add a tag",
      "Room",
      "Pinned",
      expect.stringMatching(/^Dichotomy of control/),
    ]);
  });

  test("focus stays in the editor when the row holding it goes away", async ({
    page,
  }) => {
    await openFirstObject(page);
    const editor = page.getByRole("dialog", { name: /^Edit / });
    const connections = editor.getByRole("group", { name: "Connections" });

    const remove = connections.getByRole("button", {
      name: /^Remove connection to Dichotomy/,
    });
    await remove.focus();
    await page.keyboard.press("Enter");
    await expect(remove).toBeHidden();
    await expect(connections).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await focusIsIn(page, /^Edit /)).toBe(true);
    expect(
      await connections.evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);

    await connections
      .getByRole("textbox", { name: "Search objects to connect" })
      .fill("Dichotomy");
    await connections.getByRole("button", { name: /^Dichotomy/ }).focus();
    await page.keyboard.press("Enter");
    await expect(remove).toBeVisible();
    await expect(connections).toBeFocused();
  });

  test("the editor says when it has saved, and only then", async ({ page }) => {
    await openFirstObject(page);
    const said = page
      .getByRole("dialog", { name: /^Edit / })
      .locator("[aria-live=polite]");
    await expect(said).toHaveText("");
    await page.getByRole("textbox", { name: "Title" }).fill("Barrel notes");
    await expect(said).toHaveText("Saved");
    await expect(said).toHaveText("");
  });

  test("the command palette points at the result Enter will open", async ({
    page,
  }) => {
    await openPalace(page, "./");
    const trigger = page.getByRole("button", { name: /^Search the palace/ });
    await trigger.focus();
    await page.keyboard.press("Enter");

    const palette = page.getByRole("dialog", { name: "Command palette" });
    const input = palette.getByRole("combobox", { name: "Search" });
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute("aria-expanded", "true");
    await input.fill("stoic");

    // The list the input says it controls, and the row it says is current.
    const list = palette.getByRole("listbox", { name: "Results" });
    await expect(input).toHaveAttribute(
      "aria-controls",
      (await list.getAttribute("id"))!,
    );
    await expect(list.getByRole("group", { name: "Objects" })).toBeVisible();
    const current = async () => {
      const id = await input.getAttribute("aria-activedescendant");
      return page.evaluate((id) => {
        const el = document.getElementById(id!);
        return [el?.getAttribute("aria-selected"), el?.textContent];
      }, id);
    };
    expect(await current()).toEqual(["true", expect.stringMatching(/Stoic/)]);
    const first = await current();
    await page.keyboard.press("ArrowDown");
    await expect.poll(current).not.toEqual(first);
    await expect(list.getByRole("option", { selected: true })).toHaveCount(1);

    const count = await list.getByRole("option").count();
    await expect(palette.locator("[aria-live=polite]")).toHaveText(
      `${count} results`,
    );

    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test("a confirmation says what it will do before it is answered", async ({
    page,
  }) => {
    await openPalace(page, "./palace/");
    await openFirstRoom(page);
    const opener = page.getByRole("button", { name: "Delete", exact: true });
    await opener.focus();
    await page.keyboard.press("Enter");

    const question = page.getByRole("dialog", { name: "Delete room?" });
    await expect(question).toHaveAccessibleDescription(
      /^"The Study" and all \d+ of its objects will be removed\.$/,
    );

    // Nothing but buttons, which is what Safari's own Tab walks out of.
    const stops: (string | null)[] = [];
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press("Tab");
      stops.push(
        await page.evaluate(
          () =>
            document.activeElement!.getAttribute("aria-label") ??
            document.activeElement!.textContent,
        ),
      );
    }
    expect(stops).toEqual(["Cancel", "Delete room", "Close dialog", "Cancel"]);

    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
  });

  test("the navigation drawer can be left without a keyboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPalace(page, "./");
    const opener = page.getByRole("button", { name: "Open navigation" });
    await expect(opener).toHaveAttribute("aria-expanded", "false");
    await opener.focus();
    await page.keyboard.press("Enter");

    const drawer = page.getByRole("dialog", { name: "Navigation" });
    await expect(drawer).toMatchAriaSnapshot(`
      - dialog "Navigation":
        - button "Close navigation"
        - link "Memory Palace — dashboard"
        - navigation "Main":
          - link "Dashboard"
          - link "Palace"
          - link "Library"
          - link "Graph"
          - link "Settings"
        - button /Keyboard shortcuts/
    `);
    await expect(
      drawer.getByRole("link", { name: "Dashboard", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press("Tab");
      expect(await focusIsIn(page, "Navigation")).toBe(true);
    }

    await drawer.getByRole("button", { name: "Close navigation" }).click();
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();
  });
});

test("the welcome can be scrolled to its start on a phone held sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("./");
  const title = page.getByRole("heading", { name: /^Welcome to your/ });
  await expect(title).toBeVisible();
  await waitForAnimations(page);
  await title.scrollIntoViewIfNeeded();
  await expect(title).toBeInViewport({ ratio: 1 });
});

test.describe("what is said aloud", () => {
  test("moving a card with the arrow keys says where it is", async ({
    page,
  }) => {
    await openPalace(page, "./palace/");
    await openFirstRoom(page);
    const card = objectCards(page).nth(1);
    await card.focus();
    await page.keyboard.press("ArrowRight");
    await expect(spoken(page)).toHaveText(
      /^Dichotomy of control as a filter: \d+% across, \d+% down\.$/,
    );
    const before = await spoken(page).textContent();
    await page.keyboard.press("Shift+ArrowDown");
    await expect(spoken(page)).not.toHaveText(before!);
    // Moving it does not change what it is called.
    await expect(card).toHaveAccessibleName(
      "Dichotomy of control as a filter, Idea",
    );
  });

  test("arriving is not announced after the reader has moved on", async ({
    page,
  }) => {
    // Short timers run late, as they do on a machine with too much to do.
    await page.addInitScript(() => {
      const real = window.setTimeout.bind(window);
      window.setTimeout = ((run: () => void, ms = 0) =>
        real(run, ms > 0 && ms < 500 ? ms * 10 : ms)) as typeof setTimeout;
    });
    await openPalace(page, "./palace/");
    await openFirstRoom(page);
    const cards = objectCards(page);
    await cards.nth(1).focus();
    await page.keyboard.press("l");
    await cards.nth(3).focus();
    await page.keyboard.press("Enter");
    await expect(spoken(page)).toHaveText("");
    await page.waitForTimeout(2000);
    await expect(spoken(page)).toHaveText("");
  });

  test("drawing a connection is talked through from start to finish", async ({
    page,
  }) => {
    await openPalace(page, "./palace/");
    await openFirstRoom(page);
    const cards = objectCards(page);

    await cards.nth(1).focus();
    await page.keyboard.press("l");
    await expect(spoken(page)).toHaveText(
      /^Connecting from Dichotomy.*press Enter, or press Escape to cancel\.$/,
    );
    await page.keyboard.press("Escape");
    await expect(spoken(page)).toHaveText("Connection cancelled.");

    await page.keyboard.press("l");
    await cards.nth((await cards.count()) - 1).focus();
    await page.keyboard.press("Enter");
    // Said once, by the toast.
    await expect(
      page.getByRole("status").getByText(/^Connected|already connected/),
    ).toBeVisible();
    await expect(spoken(page)).toHaveText("");
  });

  test("the library says how many objects a search has left", async ({
    page,
  }) => {
    await openPalace(page, "./library/");
    const count = page.getByRole("main").getByRole("status");
    await expect(count).toHaveText(/^\d+ objects$/);
    await page.getByRole("textbox", { name: "Search objects" }).fill("ferment");
    await expect(count).toHaveText(/^\d+ objects? · filtered from \d+$/);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page
      .getByRole("group", { name: "Filter by type" })
      .getByRole("button", { name: "Link" })
      .click();
    await expect(
      page.getByRole("button", { name: "Link", pressed: true }),
    ).toBeVisible();
    await expect(count).toHaveText(/ · filtered from /);
  });

  test("the save state in the top bar keeps quiet", async ({ page }) => {
    await openPalace(page, "./");
    const saved = page.getByRole("banner").getByText(/^Saved/);
    await expect(saved).toBeAttached();
    expect(await saved.evaluate((el) => el.closest("[aria-live]"))).toBeNull();
  });
});

test("the graph's nodes are named, and open without a pointer", async ({
  page,
}) => {
  await openPalace(page, "./graph/");
  await graphSettled(page);
  const graph = page.getByRole("listbox", { name: "Knowledge graph" });
  await expect(graph).toHaveAccessibleDescription(/arrow keys to walk/);
  await expect(
    page.getByRole("complementary", { name: "Rooms" }),
  ).toBeVisible();

  const node = graph.getByRole("option", {
    name: /^The Stoic morning premeditation, The Study, \d+ connections?$/,
  });
  await expect(node).toBeAttached();
  // How a screen reader presses it: a click, with no pointer events around it.
  await node.evaluate((el) =>
    el.dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
  await expect(
    page.getByRole("dialog", { name: /^Edit The Stoic/ }),
  ).toBeVisible();
});
