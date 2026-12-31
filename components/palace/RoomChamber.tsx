"use client";

import { roomHref } from "@/lib/room-href";
import Link from "next/link";
import { Move, Pencil, Trash2 } from "lucide-react";
import type { KnowledgeObject, Room } from "@/lib/types";
import { RoomIcon } from "@/components/RoomIcon";
import {
  ArrangeSurface,
  type ArrangeControls,
} from "@/components/palace/ArrangeSurface";
import { Menu } from "@/components/ui/Menu";
import { cn } from "@/lib/cn";
import type { PlanDrag } from "@/lib/hooks/use-plan-drag";
import { paletteColor, paletteTint, thresholdVars } from "@/lib/palette";

/**
 * One room on the floor-plan grid — a lit volume standing on the floor.
 *
 * Shares the `.threshold` treatment with `RoomThreshold`, so a chamber and the
 * dashboard's doorway list light up the same way: a short tick of the room's
 * colour at the leading edge that grows to a full jamb on approach. The
 * chamber's own background stays an inline palette wash, which is what
 * `e2e/palette.spec.ts` reads to prove room colour is not silently
 * transparent.
 *
 * The whole chamber is a link, laid over the content rather than wrapping it:
 * the context menu is a sibling, because a menu button nested inside a link is
 * the `nested-interactive` defect axe flags and a real problem for anyone
 * navigating by keyboard. While rooms are being arranged both give way to
 * {@link ArrangeSurface}.
 */
export function RoomChamber({
  room,
  objects,
  onEdit,
  onDelete,
  onArrange,
  arrange,
  drag,
  index,
}: {
  room: Room;
  objects: KnowledgeObject[];
  onEdit: () => void;
  onDelete: () => void;
  onArrange: () => void;
  /** Set while rooms are being arranged. */
  arrange: ArrangeControls | null;
  /** Set while this room is the one being dragged. */
  drag: PlanDrag | null;
  /** Position on the plan, for the staggered arrival. Cap it at the call site. */
  index: number;
}) {
  const color = paletteColor(room.palette);
  const wash = paletteTint(room.palette, "wash");
  // A resize shows as the size it will be; a move is carried by the pointer,
  // on a transform, as object cards are.
  const { x, y, w, h } = drag?.kind === "resize" ? drag.landing : room.position;
  const previews = objects.slice(0, 8);

  return (
    <div
      className={cn(
        "threshold appear-item group relative flex flex-col overflow-hidden rounded-lg border [container-type:size] border-border-hair p-3 transition-quiet hover:border-border-strong hover:shadow-raise sm:p-4",
        drag && "z-[var(--z-sticky)] shadow-overlay",
      )}
      style={
        {
          ["--i" as string]: index,
          gridColumn: `${x + 1} / span ${w}`,
          gridRow: `${y + 1} / span ${h}`,
          // Carried over its neighbours, it has to hide what is under it.
          background: drag
            ? `linear-gradient(${wash}, ${wash}), var(--palace-surface)`
            : wash,
          transform:
            drag?.kind === "move"
              ? `translate(${drag.offset.x}px, ${drag.offset.y}px)`
              : undefined,
          ...thresholdVars(room.palette),
        } as React.CSSProperties
      }
    >
      {arrange ? null : (
        <Link
          href={roomHref(room.id)}
          className="absolute inset-0 z-0 rounded-lg focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          aria-label={`Open ${room.name}`}
          data-room-focus={room.id}
        />
      )}

      {/* Where the objects sit inside the room, in miniature: in the space the
          text leaves, and not at all in a room too short to have any. */}
      <div
        className="pointer-events-none absolute inset-x-5 top-36 bottom-12 [@container(max-height:12rem)]:hidden"
        aria-hidden
      >
        {previews.map((object) => (
          <span
            key={object.id}
            className="absolute h-1.5 w-1.5 -translate-1/2 rounded-full opacity-50 transition-quiet group-hover:opacity-80"
            style={{
              left: `${object.position.x}%`,
              top: `${object.position.y}%`,
              backgroundColor: color,
            }}
          />
        ))}
      </div>

      {/* Non-interactive so clicks fall through to the link above. */}
      <div className="pointer-events-none relative z-[var(--z-raised)] flex h-full flex-col">
        <span
          className="mb-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md [@container(max-height:6rem)]:mb-1 [@container(max-height:6rem)]:h-7 [@container(max-height:6rem)]:w-7"
          style={{ backgroundColor: paletteTint(room.palette, "chip"), color }}
        >
          <RoomIcon name={room.icon} size={18} strokeWidth={1.75} aria-hidden />
        </span>
        <h2 className="font-display text-base leading-tight font-semibold tracking-tight text-text">
          {room.name}
        </h2>
        {/* A room two rows tall has no height for it, only for half a line. */}
        <p className="mt-1 line-clamp-2 text-xs text-muted [@container(max-height:9rem)]:hidden">
          {room.description}
        </p>
        <span className="tabular mt-auto pt-2 text-xs text-muted">
          {objects.length} {objects.length === 1 ? "object" : "objects"}
        </span>
      </div>

      {arrange ? (
        <ArrangeSurface room={room} lifted={drag !== null} {...arrange} />
      ) : (
        <div className="absolute top-1.5 right-1.5 z-[var(--z-raised)]">
          <Menu
            label={`Actions for ${room.name}`}
            triggerClassName="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100 max-md:opacity-100"
            items={[
              { label: "Edit room", icon: Pencil, onSelect: onEdit },
              { label: "Move or resize", icon: Move, onSelect: onArrange },
              {
                label: "Delete room",
                icon: Trash2,
                onSelect: onDelete,
                danger: true,
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
