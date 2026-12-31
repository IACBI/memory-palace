"use client";

import { memo, useRef, useState } from "react";
import { Pin, ExternalLink } from "lucide-react";
import type { KnowledgeObject, PaletteKey } from "@/lib/types";
import { OBJECT_TYPE_META } from "@/lib/object-meta";
import { paletteColor, paletteTint } from "@/lib/palette";
import {
  drawnPosition,
  movedBy,
  type CanvasSize,
  type Point,
} from "@/lib/canvas-links";
import { hasCommandModifier } from "@/lib/shortcuts";
import { usePalaceStore } from "@/lib/store";
import { cn } from "@/lib/cn";

const DRAG_THRESHOLD = 4; // px before a press becomes a drag
const CARD_WIDTH = 180;

/** Memoised: a line being drawn renders the room again on every move. */
export const ObjectCard = memo(function ObjectCard({
  object,
  palette,
  canvas,
  instructionsId,
  linking,
  isLinkSource,
  index,
  onOpen,
  onRequestDelete,
  onStartLink,
  onLinkTo,
  onCancelLink,
  onAnnounce,
}: {
  object: KnowledgeObject;
  /** The owning room's palette, used to tint the card. */
  palette: PaletteKey;
  /** The canvas element, for converting pixel distances to percentages. */
  canvas: HTMLElement | null;
  /** Id of the canvas-level element describing the keyboard controls. */
  instructionsId: string;
  /** Whether a link is currently being drawn from some card. */
  linking: boolean;
  /** Whether that card is this one. */
  isLinkSource: boolean;
  /** Position in the room, for the staggered arrival. Cap it at the call site. */
  index: number;
  onOpen: (id: string) => void;
  onRequestDelete: (object: KnowledgeObject) => void;
  /** Begin drawing a link from this card, optionally following the pointer. */
  onStartLink: (id: string, pointer?: { x: number; y: number }) => void;
  /** Finish a link at this card. */
  onLinkTo: (id: string) => void;
  onCancelLink: () => void;
  /** Says something to a screen reader through the canvas's live region. */
  onAnnounce: (message: string) => void;
}) {
  const moveObject = usePalaceStore((s) => s.moveObject);
  const accent = paletteColor(palette);

  /**
   * A drag is expressed as a pixel offset, not as a new percentage position.
   *
   * `left`/`top` are layout properties: writing them on every pointer move
   * forced a layout and repaint each frame. The card stays anchored at its
   * committed position and rides a `translate` instead, which the compositor
   * can handle on its own. `.room-card` in `app/globals.css` puts the two
   * together.
   */
  const [dragOffset, setDragOffset] = useState<Point | null>(null);
  const startRef = useRef<(Point & { from: Point }) | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const movedRef = useRef(false);

  const dragging = dragOffset !== null;
  const pos = object.position;

  const meta = OBJECT_TYPE_META[object.type];
  const Glyph = meta.icon;
  const visibleTags = object.tags.slice(0, 2);
  const overflow = object.tags.length - visibleTags.length;

  /**
   * Where the card is drawn, which is what a move has to start from.
   *
   * On a small canvas `.room-card` holds a card off the edge its position is
   * near. Moving from the position instead would drop the card somewhere other
   * than under the pointer, and spend the first arrow presses on nothing.
   */
  const drawnAt = (): Point => {
    const card = cardRef.current?.getBoundingClientRect();
    const box = canvas?.getBoundingClientRect();
    return card && box ? drawnPosition(pos, card, box) : pos;
  };

  const moveFrom = (from: Point, delta: Point, size: CanvasSize): Point => {
    const to = movedBy(
      // Only along the way it was moved: the other axis was not touched.
      { x: delta.x ? from.x : pos.x, y: delta.y ? from.y : pos.y },
      delta,
      size,
    );
    moveObject(object.id, to);
    return to;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    startRef.current = { x: e.clientX, y: e.clientY, from: drawnAt() };
    movedRef.current = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    if (!movedRef.current && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    movedRef.current = true;
    setDragOffset({ x: dx, y: dy });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start) return;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    startRef.current = null;
    if (movedRef.current && canvas) {
      // By distance, not to the pointer: the card is held wherever it was
      // grabbed, and committing the pointer's position as its centre made it
      // jump by up to half its own width on release.
      const delta = { x: e.clientX - start.x, y: e.clientY - start.y };
      moveFrom(start.from, delta, canvas.getBoundingClientRect());
    }
    setDragOffset(null);
  };

  /** The system took the pointer away; nobody chose where to drop the card. */
  const onPointerCancel = () => {
    startRef.current = null;
    movedRef.current = false;
    setDragOffset(null);
  };

  const nudge = (dx: number, dy: number) => {
    const percent = { width: 100, height: 100 };
    const to = moveFrom(drawnAt(), { x: dx, y: dy }, percent);
    onAnnounce(
      `${object.title}: ${Math.round(to.x)}% across, ${Math.round(to.y)}% down.`,
    );
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (hasCommandModifier(e)) return;
    const step = e.shiftKey ? 5 : 2;

    // While a link is being drawn, Enter lands it here rather than opening the
    // editor — otherwise finishing a link by keyboard is impossible.
    if (e.key.toLowerCase() === "l") {
      e.preventDefault();
      if (!linking) onStartLink(object.id);
      else if (isLinkSource) onCancelLink();
      else onLinkTo(object.id);
      return;
    }
    if (linking && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      if (isLinkSource) onCancelLink();
      else onLinkTo(object.id);
      return;
    }

    switch (e.key) {
      case "ArrowUp":
        e.preventDefault();
        nudge(0, -step);
        break;
      case "ArrowDown":
        e.preventDefault();
        nudge(0, step);
        break;
      case "ArrowLeft":
        e.preventDefault();
        nudge(-step, 0);
        break;
      case "ArrowRight":
        e.preventDefault();
        nudge(step, 0);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        onOpen(object.id);
        break;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        onRequestDelete(object);
        break;
      default:
        break;
    }
  };

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      // Name stays stable so nudging the card does not re-announce the whole
      // sentence on every arrow press; the new position goes through the
      // canvas's live region and the instructions are described separately.
      aria-label={`${object.title}, ${meta.label}${object.pinned ? ", pinned" : ""}`}
      aria-describedby={instructionsId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      // A press on selected text drags that text instead of the card, and the
      // pointer's own events stop.
      onDragStart={(e) => e.preventDefault()}
      onKeyDown={onKeyDown}
      data-object-id={object.id}
      onClick={() => {
        // The click that ends a drag. Consumed once, so that a later click with
        // no press before it — a screen reader's, say — still opens the card.
        if (movedRef.current) {
          movedRef.current = false;
          return;
        }
        if (linking && !isLinkSource) onLinkTo(object.id);
        else if (linking) onCancelLink();
        else onOpen(object.id);
      }}
      className={cn(
        "room-card appear-item group absolute touch-none rounded-lg border bg-surface p-3 transition-quiet select-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2",
        dragging
          ? "z-[var(--z-sticky)] scale-103 cursor-grabbing shadow-overlay"
          : "z-[var(--z-raised)] cursor-grab shadow-raise hover:shadow-[0_8px_36px_-12px_var(--glow)]",
        isLinkSource && "ring-2 ring-accent",
        linking && !isLinkSource && "cursor-crosshair ring-1 ring-accent-dim",
      )}
      style={
        {
          width: CARD_WIDTH,
          ["--i" as string]: index,
          ["--x" as string]: pos.x,
          ["--y" as string]: pos.y,
          ...(dragOffset && {
            ["--drag-x" as string]: `${dragOffset.x}px`,
            ["--drag-y" as string]: `${dragOffset.y}px`,
          }),
          borderColor: paletteTint(palette, "edge"),
          ["--glow" as string]: paletteTint(palette, "glow"),
        } as React.CSSProperties
      }
    >
      {/*
        The link handle: a pointer affordance, not a control.

        The card is already `role="button"`, and nesting a real button inside
        one is `nested-interactive` — the two names collide and a screen reader
        cannot tell which is which. Keyboard users reach the same behaviour
        through the L key, which the canvas instructions describe, so this
        stays hidden from the accessibility tree and handles pointers only.

        It is permanently visible on a touch screen: `group-hover` never fires
        there, which left drawing a link mouse-only.
      */}
      <span
        aria-hidden
        data-link-handle
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onStartLink(object.id, { x: e.clientX, y: e.clientY });
        }}
        // A press that never left the handle is not a press on the card.
        onClick={(e) => e.stopPropagation()}
        className="absolute top-1/2 -right-3 z-[var(--z-drawer)] flex h-6 w-6 -translate-y-1/2 cursor-crosshair items-center justify-center rounded-full border border-border-strong bg-surface transition-quiet group-focus-within:opacity-100 group-hover:opacity-100 md:opacity-0"
      >
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: accent }}
        />
      </span>

      <div className="flex items-center justify-between gap-2">
        <span
          className="flex h-6 w-6 items-center justify-center rounded-sm"
          style={{
            backgroundColor: paletteTint(palette, "chip"),
            color: accent,
          }}
        >
          <Glyph size={13} strokeWidth={1.75} aria-hidden />
        </span>
        <div className="flex items-center gap-1 text-muted">
          {object.url ? (
            <ExternalLink size={12} strokeWidth={1.75} aria-hidden />
          ) : null}
          {object.pinned ? (
            <Pin
              size={12}
              strokeWidth={1.75}
              className="text-accent"
              aria-hidden
            />
          ) : null}
        </div>
      </div>
      {/* Not a heading: a button's contents are its name, not structure. */}
      <p className="mt-2 line-clamp-2 font-display text-sm leading-tight font-medium text-text">
        {object.title}
      </p>
      {(visibleTags.length > 0 || overflow > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {visibleTags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-border-hair bg-surface-2 px-1.5 py-0.5 text-2xs text-muted"
            >
              {tag}
            </span>
          ))}
          {overflow > 0 ? (
            <span className="text-2xs text-muted">+{overflow}</span>
          ) : null}
        </div>
      )}
    </div>
  );
});
