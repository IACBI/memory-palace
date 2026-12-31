import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playLeaving } from "@/lib/leaving";

/** jsdom has no Web Animations; one that ends when it is told to stands in. */
let finish: () => void;

beforeEach(() => {
  const finished = new Promise<void>((resolve) => (finish = resolve));
  Element.prototype.getAnimations = () => [
    { finished, effect: null } as unknown as Animation,
  ];
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "getAnimations");
  document.body.innerHTML = "";
});

function surface(): HTMLElement {
  document.body.innerHTML = `
    <div id="panel" role="dialog" aria-label="Edit" data-object-id="1" class="motion-dialog-in">
      <input id="title" name="title" value="Before" />
    </div>`;
  document.querySelector("input")!.value = "After";
  return document.getElementById("panel")!;
}

const ghosts = () => document.querySelectorAll<HTMLElement>("[data-leaving]");

describe("playLeaving", () => {
  it("leaves a copy nobody can find, use or hear, and takes it away", async () => {
    const panel = surface();
    playLeaving(panel);
    panel.remove();
    await Promise.resolve();

    const [ghost] = ghosts();
    expect(ghost.className).toBe("motion-dialog-in");
    expect(ghost.inert).toBe(true);
    expect(ghost.getAttribute("aria-hidden")).toBe("true");
    expect(ghost.hasAttribute("role")).toBe(false);
    expect(ghost.hasAttribute("aria-label")).toBe(false);
    expect(document.getElementById("panel")).toBeNull();
    expect(document.getElementById("title")).toBeNull();
    expect(ghost.querySelector("input")!.value).toBe("After");

    finish();
    await vi.waitFor(() => expect(ghosts()).toHaveLength(0));
  });

  it("does nothing for a surface that stays", async () => {
    playLeaving(surface());
    await Promise.resolve();
    expect(ghosts()).toHaveLength(0);
  });
});
