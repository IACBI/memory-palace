"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { LeaveMotion } from "@/components/ui/LeaveMotion";
import { useDismissable } from "@/lib/hooks/use-dismissable";
import { useRovingTabIndex } from "@/lib/hooks/use-roving-tabindex";

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  /** Renders the item in the destructive colour. */
  danger?: boolean;
}

/**
 * A trigger and its dropdown, following the ARIA menu button pattern.
 *
 * This was hand-built inside `RoomChamber` and nowhere else, so every one of
 * its careful details — Escape through the shared overlay stack, `pointerdown`
 * to dismiss so touch and pen work, focus returning to the trigger on close,
 * arrow keys via `useRovingTabIndex` — had to be reproduced by hand at the next
 * call site. It lives here now.
 *
 * The dropdown is portalled and placed from the trigger's position, because the
 * things that carry menus clip their contents: on a small floor-plan chamber
 * half of "Delete room" was cut off. It closes rather than follows a scroll.
 *
 * It shares the toasts' layer, where being the later of the two puts it on top:
 * on a phone the notice of the last action would cover the next one.
 */

/** `w-40`, and each item's height, needed before the menu has been laid out. */
const MENU_WIDTH = 160;
const ITEM_HEIGHT = 42;
const GAP = 4;

export function Menu({
  label,
  items,
  align = "right",
  triggerClassName,
}: {
  /** Accessible name for the trigger, e.g. "Actions for The Study". */
  label: string;
  items: MenuItem[];
  align?: "left" | "right";
  triggerClassName?: string;
}) {
  /** Where the dropdown goes; null while it is closed. */
  const [place, setPlace] = useState<{ left: number; top: number } | null>(
    null,
  );
  const open = place !== null;
  const [activeItem, setActiveItem] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setPlace(null);
    triggerRef.current?.focus();
  }, []);

  const toggle = () => {
    if (open || !triggerRef.current) return setPlace(null);
    const trigger = triggerRef.current.getBoundingClientRect();
    const height = items.length * ITEM_HEIGHT;
    const below = trigger.bottom + GAP;
    const left = align === "right" ? trigger.right - MENU_WIDTH : trigger.left;
    setActiveItem(0);
    setPlace({
      left: Math.max(GAP, Math.min(left, window.innerWidth - MENU_WIDTH - GAP)),
      top:
        below + height > window.innerHeight
          ? Math.max(GAP, trigger.top - GAP - height)
          : below,
    });
  };

  useDismissable(open, close);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: Event) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setPlace(null);
    };
    const openedAt = triggerRef.current?.getBoundingClientRect();
    const onMove = () => {
      // The scroll that brought the trigger into view is reported a frame late,
      // after a quick tap has already opened the menu. Nothing has moved since.
      const now = triggerRef.current?.getBoundingClientRect();
      if (
        now &&
        openedAt &&
        Math.abs(now.top - openedAt.top) < 1 &&
        Math.abs(now.left - openedAt.left) < 1
      ) {
        return;
      }
      if (menuRef.current?.contains(document.activeElement)) {
        triggerRef.current?.focus({ preventScroll: true });
      }
      setPlace(null);
    };
    // `pointerdown` covers mouse, touch and pen alike.
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  // Focus follows the menu open, so the keyboard lands where the eye does.
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  const itemProps = useRovingTabIndex(items.length, activeItem, setActiveItem, {
    orientation: "vertical",
  });

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "hit-area flex h-8 w-8 items-center justify-center rounded-md text-muted transition-quiet hover:bg-surface-2 hover:text-text focus-visible:opacity-100",
          triggerClassName,
        )}
      >
        <MoreVertical size={16} strokeWidth={1.75} aria-hidden />
      </button>
      {place
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={label}
              tabIndex={-1}
              // Tab leaves the menu from its trigger. From here it would leave from
              // the end of the document, which is where a portal puts it. Any
              // other character is a shortcut of the page's: what it opens has
              // to find the trigger focused, to come back to.
              onKeyDown={(event) => {
                const { key } = event;
                if (key === "Tab" || (key.length === 1 && key !== " ")) close();
              }}
              onBlur={(event) => {
                const to = event.relatedTarget;
                if (!to || event.currentTarget.contains(to)) return;
                if (!rootRef.current?.contains(to)) setPlace(null);
              }}
              className="motion-menu-in fixed z-[var(--z-toast)] w-40 overflow-hidden rounded-md border border-border-strong bg-surface shadow-overlay"
              style={place}
            >
              <LeaveMotion />
              {items.map((item, index) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  {...itemProps(index)}
                  onClick={() => {
                    // Focus goes back first, so a dialog the item opens has somewhere
                    // to return it to.
                    close();
                    item.onSelect();
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm transition-quiet hover:bg-surface-2 focus-visible:bg-surface-2",
                    item.danger ? "text-danger" : "text-text",
                  )}
                >
                  {item.icon ? (
                    <item.icon size={14} strokeWidth={1.75} aria-hidden />
                  ) : null}
                  {item.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
