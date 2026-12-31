/** Longest a leaving surface may stay, should its animation never report back. */
const LONGEST = 1000;

/** Everything that would make a copy answer to a name, a script or a reader. */
function silence(element: Element): void {
  for (const { name } of [...element.attributes]) {
    if (
      name === "id" ||
      name === "name" ||
      name === "role" ||
      name === "tabindex" ||
      name.startsWith("aria-") ||
      name.startsWith("data-")
    ) {
      element.removeAttribute(name);
    }
  }
}

/**
 * Plays a surface out after React has removed it.
 *
 * Called while the surface is on its way out but still in the document. What
 * plays is a copy: inert, unnamed and out of the pointer's way. The surface
 * itself is gone at once, so focus, Escape and whatever opens next never wait
 * for an animation.
 */
export function playLeaving(surface: HTMLElement): void {
  if (typeof surface.getAnimations !== "function") return;

  const ghost = surface.cloneNode(true) as HTMLElement;
  const originals = surface.querySelectorAll("*");
  const copies = ghost.querySelectorAll("*");

  // Neither what was typed nor how far a list was scrolled is in the markup.
  const scrolled: [Element, number][] = [];
  originals.forEach((original, index) => {
    const copy = copies[index];
    if (
      (original instanceof HTMLInputElement &&
        copy instanceof HTMLInputElement &&
        original.type !== "file") ||
      (original instanceof HTMLTextAreaElement &&
        copy instanceof HTMLTextAreaElement) ||
      (original instanceof HTMLSelectElement &&
        copy instanceof HTMLSelectElement)
    ) {
      copy.value = original.value;
    }
    if (original.scrollTop > 0) scrolled.push([copy, original.scrollTop]);
    silence(copy);
  });
  silence(ghost);
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.dataset.leaving = "";

  if (getComputedStyle(surface).position !== "fixed") {
    const box = surface.getBoundingClientRect();
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: "0",
      zIndex: "var(--z-toast)",
    });
  }

  queueMicrotask(() => {
    // Still there: React is only re-running its effects, as it does in
    // development.
    if (surface.isConnected) return;
    document.body.append(ghost);
    for (const [copy, top] of scrolled) copy.scrollTop = top;

    const remove = () => ghost.remove();
    setTimeout(remove, LONGEST);
    void Promise.allSettled(
      ghost
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished),
    ).then(remove);
  });
}
