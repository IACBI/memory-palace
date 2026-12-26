"use client";

import { useEffect, useRef } from "react";

export const FOCUSABLE_SELECTOR =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Visible focusables, in DOM order. */
function focusableWithin(panel: HTMLElement): HTMLElement[] {
  return Array.from(
    panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (el) =>
      el.tabIndex >= 0 &&
      (el.offsetParent !== null || el === document.activeElement),
  );
}

/**
 * The control last pressed, by mouse, finger or key.
 *
 * Safari does not focus a button it is clicked on, so a panel opened that way
 * found nothing to give focus back to and dropped the reader at the top of the
 * page. Everywhere else this is what already has focus.
 */
let pressed: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (event) => {
      pressed =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(FOCUSABLE_SELECTOR)
          : null;
    },
    true,
  );
}

/** What to give focus back to when a panel opening now is closed. */
function opener(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null;
  // Focus resting around the control rather than on it is Safari, declining.
  return pressed?.isConnected && active?.contains(pressed) ? pressed : active;
}

/** Open panels, innermost last. Only that one answers to Tab. */
const panels: HTMLElement[] = [];

/**
 * Steps focus through the innermost open panel, wrapping at both ends.
 *
 * Every Tab is taken, not only the one that would leave. Safari's own Tab
 * passes over links, and over buttons too unless the Mac is set otherwise, so
 * waiting for focus to reach the last control meant waiting for something that
 * never came: a dialog with nothing but buttons let the first Tab out.
 *
 * On the document rather than the panel, because the control that had focus may
 * have been the one that just removed itself, and focus is then on `body`.
 */
function onKeyDown(event: KeyboardEvent) {
  const panel = panels.at(-1);
  if (event.key !== "Tab" || event.defaultPrevented || !panel) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;

  const focusable = focusableWithin(panel);
  if (focusable.length === 0) return;
  event.preventDefault();

  const from = document.activeElement;
  const index = focusable.indexOf(from as HTMLElement);
  let next: HTMLElement | undefined;
  if (index !== -1) {
    next = focusable.at((index + (event.shiftKey ? -1 : 1)) % focusable.length);
  } else if (from && panel.contains(from)) {
    // Resting on something that is not a tab stop, such as a list focus was
    // sent to when the item holding it went away.
    const side = event.shiftKey
      ? Node.DOCUMENT_POSITION_PRECEDING
      : Node.DOCUMENT_POSITION_FOLLOWING;
    const beyond = focusable.filter(
      (el) => from.compareDocumentPosition(el) & side,
    );
    next = event.shiftKey ? beyond.at(-1) : beyond[0];
  }
  next ??= event.shiftKey ? focusable.at(-1) : focusable[0];
  next?.focus();
  if (next instanceof HTMLInputElement) next.select();
}

/**
 * Traps Tab within a panel while `active`, moves focus into it on open, and
 * restores focus to whatever was focused before on close — or, if that is gone,
 * to the page's main landmark.
 *
 * @param active Whether the panel is open.
 * @param options.initialFocus Ref to the element that should receive focus;
 *   defaults to the first focusable descendant.
 * @returns A ref to attach to the panel element.
 */
export function useFocusTrap<T extends HTMLElement>(
  active: boolean,
  options: { initialFocus?: React.RefObject<HTMLElement | null> } = {},
): React.RefObject<T | null> {
  const panelRef = useRef<T>(null);
  const initialFocus = options.initialFocus;

  useEffect(() => {
    if (!active) return;
    const panel = panelRef.current;
    if (!panel) return;

    const previouslyFocused = opener();
    (initialFocus?.current ?? focusableWithin(panel)[0])?.focus();

    if (panels.length === 0) document.addEventListener("keydown", onKeyDown);
    panels.push(panel);
    return () => {
      panels.splice(panels.lastIndexOf(panel), 1);
      if (panels.length === 0) {
        document.removeEventListener("keydown", onKeyDown);
      }

      // `preventScroll`: the list behind may have been re-sorted by what the
      // panel did, and following the opener to its new row loses the reader's
      // place. What was just deleted cannot take focus back at all, nor can the
      // page itself if nothing had it, and then `main` catches it, unless
      // something else has already claimed focus.
      if (
        previouslyFocused?.isConnected &&
        previouslyFocused !== document.body
      ) {
        previouslyFocused.focus({ preventScroll: true });
      } else if (
        !document.activeElement ||
        document.activeElement === document.body
      ) {
        document.getElementById("main")?.focus({ preventScroll: true });
      }
    };
  }, [active, initialFocus]);

  return panelRef;
}
