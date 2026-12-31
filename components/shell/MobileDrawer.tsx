"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Menu as MenuIcon, X } from "lucide-react";
import { SidebarContent } from "@/components/shell/SidebarContent";
import { IconButton } from "@/components/ui/IconButton";
import { LeaveMotion } from "@/components/ui/LeaveMotion";
import { useFocusTrap } from "@/lib/hooks/use-focus-trap";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { useDismissable } from "@/lib/hooks/use-dismissable";

/**
 * The navigation drawer below the `md` breakpoint, where there is no room for
 * even the icon rail.
 *
 * Claims `aria-modal`, so it has to behave like one: Escape closes it, Tab
 * cycles inside it, and focus returns to the trigger on close. It previously
 * did none of those, leaving keyboard users tabbed out into the page behind an
 * overlay they could not dismiss.
 *
 * Portalled out of the header it is opened from: that header blurs what is behind
 * it, and an element with a `backdrop-filter` is what `fixed` descendants are
 * sized against — so the drawer filled the 64px bar instead of the screen.
 *
 * Its `SidebarContent` is only rendered while open, which also keeps exactly
 * one `<nav aria-label="Main">` in the document at a time.
 */
export function MobileDrawer() {
  const [pressed, setOpen] = useState(false);
  // The sidebar takes over at `md`. Only hidden by CSS, an open drawer would
  // still count as a dialog, and hold the focus and the first Escape.
  const wide = useMediaQuery("(min-width: 48rem)");
  const open = pressed && !wide;
  const panelRef = useFocusTrap<HTMLDivElement>(open);
  useDismissable(open, () => setOpen(false));

  return (
    <>
      <IconButton
        label="Open navigation"
        variant="ghost"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="md:hidden"
      >
        <MenuIcon size={18} strokeWidth={1.75} aria-hidden />
      </IconButton>

      {open
        ? createPortal(
            <div className="fixed inset-0 z-[var(--z-overlay)] md:hidden">
              <LeaveMotion />
              <div
                className="motion-fade-in absolute inset-0 bg-scrim"
                onClick={() => setOpen(false)}
                aria-hidden
              />
              <div
                ref={panelRef}
                className="motion-drawer-in relative flex h-full w-72 max-w-[85vw] flex-col border-r border-border-strong bg-surface"
                role="dialog"
                aria-modal="true"
                aria-label="Navigation"
              >
                {/* Inside the dialog, unlike the backdrop: with a screen reader
                    on a phone there is no Escape, and nothing outside an
                    `aria-modal` can be reached. */}
                <IconButton
                  label="Close navigation"
                  onClick={() => setOpen(false)}
                  className="absolute top-5 right-3"
                >
                  <X size={18} strokeWidth={1.75} aria-hidden />
                </IconButton>
                <SidebarContent onNavigate={() => setOpen(false)} />
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
