"use client";

import { memo } from "react";
import type { SimulationLinkDatum, SimulationNodeDatum } from "d3-force";
import { linkPath } from "@/lib/canvas-links";
import { cn } from "@/lib/cn";
import { nodeRadius } from "@/lib/graph-metrics";
import { paletteColor } from "@/lib/palette";
import type { KnowledgeObject, Room } from "@/lib/types";

export interface GNode extends SimulationNodeDatum {
  id: string;
  degree: number;
}

export interface GLink extends SimulationLinkDatum<GNode> {
  id: string;
  label?: string;
}

/**
 * Most nodes whose movement and dimming are eased. Past it there is too much to
 * draw for either to be smooth, so both happen at once.
 */
export const EASED_NODES = 300;

/** Longest a name gets while nothing is pointing at it. */
const LABEL_LENGTH = 26;

const shortened = (title: string) =>
  title.length > LABEL_LENGTH
    ? `${title.slice(0, LABEL_LENGTH - 1).trimEnd()}…`
    : title;

/**
 * Every link and node, in the simulation's own coordinates.
 *
 * Memoised, and given nothing about the view: moving around the graph and
 * zooming only change the group this is drawn in. Labels are sized in `em` for
 * that reason; the group sets the size.
 */
export const GraphScene = memo(function GraphScene({
  nodes,
  links,
  nodeById,
  objectById,
  roomById,
  neighbors,
  hubs,
  focusRooms,
  activeId,
  hoveredId,
  cursorId,
  idPrefix,
  onHover,
  onOpen,
  onPress,
  onMove,
  onRelease,
  onCancel,
}: {
  nodes: GNode[];
  links: GLink[];
  nodeById: Map<string, GNode>;
  objectById: Map<string, KnowledgeObject>;
  roomById: Map<string, Room>;
  neighbors: Map<string, Set<string>>;
  hubs: ReadonlySet<string>;
  focusRooms: ReadonlySet<string>;
  /** The node everything unrelated is dimmed around. */
  activeId: string | null;
  hoveredId: string | null;
  cursorId: string | null;
  idPrefix: string;
  onHover: React.Dispatch<React.SetStateAction<string | null>>;
  onOpen: (id: string) => void;
  onPress: (event: React.PointerEvent, node: GNode) => void;
  onMove: (event: React.PointerEvent, node: GNode) => void;
  onRelease: (node: GNode) => void;
  onCancel: (node: GNode) => void;
}) {
  const eased = nodes.length <= EASED_NODES ? "transition-quiet" : undefined;
  const titleOf = (id: string) => objectById.get(id)?.title ?? "";
  const roomOf = (id: string) => objectById.get(id)?.roomId ?? "";

  const activeSet = activeId
    ? new Set<string>([activeId, ...(neighbors.get(activeId) ?? [])])
    : null;
  const isDimmed = (node: GNode): boolean => {
    if (focusRooms.size > 0 && !focusRooms.has(roomOf(node.id))) return true;
    if (activeSet && !activeSet.has(node.id)) return true;
    return false;
  };

  return (
    <>
      {links.map((link) => {
        const s =
          typeof link.source === "object"
            ? (link.source as GNode)
            : nodeById.get(String(link.source));
        const t =
          typeof link.target === "object"
            ? (link.target as GNode)
            : nodeById.get(String(link.target));
        if (!s || !t) return null;
        const dim =
          (activeSet && !(activeSet.has(s.id) && activeSet.has(t.id))) ||
          (focusRooms.size > 0 &&
            !(focusRooms.has(roomOf(s.id)) || focusRooms.has(roomOf(t.id))));
        const isHoverLink =
          hoveredId !== null && (s.id === hoveredId || t.id === hoveredId);
        return (
          <g key={link.id}>
            {/* Curved, using the same helper as the room canvas: with
                      several links between the same cluster, straight chords
                      collapse into an unreadable star. */}
            <path
              d={linkPath(
                { x: s.x ?? 0, y: s.y ?? 0 },
                { x: t.x ?? 0, y: t.y ?? 0 },
                0.09,
              )}
              fill="none"
              stroke="var(--palace-muted)"
              strokeWidth={isHoverLink ? 1.6 : 1}
              strokeLinecap="round"
              className={eased}
              opacity={dim ? 0.1 : isHoverLink ? 0.9 : 0.45}
            />
            {isHoverLink && link.label ? (
              <text
                x={(s.x! + t.x!) / 2}
                y={(s.y! + t.y!) / 2}
                dy="-0.35em"
                textAnchor="middle"
                className="fill-[var(--palace-muted)]"
                style={{
                  paintOrder: "stroke",
                  stroke: "var(--palace-base)",
                  strokeWidth: "0.24em",
                }}
              >
                {link.label}
              </text>
            ) : null}
          </g>
        );
      })}

      {nodes.map((node) => {
        const room = roomById.get(roomOf(node.id));
        const color = room ? paletteColor(room.palette) : "var(--palace-muted)";
        const r = nodeRadius(node.degree);
        const dim = isDimmed(node);
        const unconnected = node.degree === 0;
        return (
          <g
            key={node.id}
            id={`${idPrefix}-${node.id}`}
            role="option"
            aria-selected={cursorId === node.id}
            aria-label={`${titleOf(node.id)}, ${
              roomById.get(roomOf(node.id))?.name ?? "Unassigned"
            }, ${node.degree} ${
              node.degree === 1 ? "connection" : "connections"
            }`}
            transform={`translate(${node.x},${node.y})`}
            className={cn("cursor-pointer", eased)}
            onPointerDown={(e) => onPress(e, node)}
            onPointerMove={(e) => onMove(e, node)}
            onPointerUp={() => onRelease(node)}
            onPointerCancel={() => onCancel(node)}
            // A screen reader presses a control with a bare click, and
            // no pointer events around it.
            onClick={(e) => {
              if (e.detail === 0) onOpen(node.id);
            }}
            onMouseEnter={() => onHover(node.id)}
            onMouseLeave={() => onHover((h) => (h === node.id ? null : h))}
            opacity={dim ? 0.18 : unconnected ? 0.55 : 1}
          >
            {/* Hubs cast a soft halo, so weight reads before you can
                      count the lines meeting at a node. */}
            {hubs.has(node.id) ? (
              <circle r={r * 2.4} fill={color} opacity={0.1} />
            ) : null}
            {/* A second ring marks the keyboard cursor distinctly from hover. */}
            {cursorId === node.id ? (
              <circle
                r={r + 5}
                fill="none"
                stroke="var(--palace-accent)"
                strokeWidth={2}
              />
            ) : null}
            <circle
              r={r}
              fill={color}
              stroke={
                activeId === node.id
                  ? "var(--palace-text)"
                  : "var(--palace-base)"
              }
              strokeWidth={activeId === node.id ? 2 : 1.5}
            />
            {activeId === node.id || hubs.has(node.id) ? (
              <text
                // Under the node, not beside it, where its links and its
                // neighbours are; and one size on screen at any zoom.
                y={r}
                dy="1.32em"
                textAnchor="middle"
                className={
                  activeId === node.id
                    ? "fill-[var(--palace-text)]"
                    : "fill-[var(--palace-muted)]"
                }
                style={{
                  paintOrder: "stroke",
                  stroke: "var(--palace-base)",
                  strokeWidth: "0.32em",
                  strokeLinejoin: "round",
                }}
              >
                {activeId === node.id
                  ? titleOf(node.id)
                  : shortened(titleOf(node.id))}
              </text>
            ) : null}
          </g>
        );
      })}
    </>
  );
});
