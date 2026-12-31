"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRoomMap } from "@/lib/hooks/use-room-map";
import { useElementSize } from "@/lib/hooks/use-element-size";
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
  forceX,
  forceY,
  type Simulation,
} from "d3-force";
import { Maximize, Minus, Plus } from "lucide-react";
import { usePalaceStore } from "@/lib/store";
import { graphSignature } from "@/lib/graph-key";
import { collisionRadius, hubCount, hubIds } from "@/lib/graph-metrics";
import {
  clampZoom,
  fitTransform,
  type Insets,
  stepAround,
  type Transform,
} from "@/lib/graph-view";
import { hasCommandModifier } from "@/lib/shortcuts";
import { prefersReducedMotion } from "@/lib/prefs";
import { paletteColor } from "@/lib/palette";
import { cn } from "@/lib/cn";
import { IconButton } from "@/components/ui/IconButton";
import {
  EASED_NODES,
  type GLink,
  type GNode,
  GraphScene,
} from "@/components/graph/GraphScene";
import { ImmersiveToggle } from "@/components/shell/ImmersiveToggle";
import type { KnowledgeObject, Room } from "@/lib/types";

const WIDTH = 960;
const HEIGHT = 640;

/** Size of a label in screen pixels, whatever the zoom. */
const LABEL_SIZE = 12.5;

/** The line of help along the bottom of the canvas. */
const HELP_HEIGHT = 32;

/** The zoom buttons in the corner. The room filter is wider, where it is one. */
const ZOOM_WIDTH = 64;

/**
 * What the title and the room filter take from the canvas. The filter is a
 * column at the right on a wide window, and a strip under the title on a phone.
 */
function insetsOf(canvas: DOMRect, title?: DOMRect, rooms?: DOMRect): Insets {
  const strip = rooms && rooms.width > canvas.width / 2;
  const top = Math.max(title?.bottom ?? 0, strip ? rooms.bottom : 0);
  return {
    top: Math.max(0, Math.min(top - canvas.top, canvas.height / 4)),
    right:
      rooms && !strip
        ? Math.min(canvas.right - rooms.left, canvas.width / 3)
        : ZOOM_WIDTH,
    bottom: HELP_HEIGHT,
    left: 0,
  };
}

/** Steps a large graph is laid out in; its shape hardly changes after these. */
const LARGE_TICKS = 120;

/** Longest the layout may hold the page before letting it breathe, in ms. */
const SLICE_MS = 24;

/** px before a press on a node becomes a drag, as on a room's cards. */
const DRAG_THRESHOLD = 4;

export function GraphView({
  objects,
  rooms,
  connections,
}: {
  objects: KnowledgeObject[];
  rooms: Room[];
  connections: { id: string; fromId: string; toId: string; label?: string }[];
}) {
  const openObject = usePalaceStore((s) => s.openObject);

  const svgRef = useRef<SVGSVGElement>(null);
  const roomsRef = useRef<HTMLElement>(null);
  const nodesRef = useRef<GNode[]>([]);
  const simRef = useRef<Simulation<GNode, GLink> | null>(null);
  const roamRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    ox: number;
    oy: number;
  } | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  /** Set once the reader has moved the view, which is then theirs. */
  const steeredRef = useRef(false);
  const helpId = useId();
  const nodeIdPrefix = useId();

  const [frame, setFrame] = useState<{ nodes: GNode[]; links: GLink[] }>({
    nodes: [],
    links: [],
  });
  const [hovered, setHovered] = useState<string | null>(null);
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  /** The node whose connections ↑ and ↓ are stepping through. */
  const [hubId, setHubId] = useState<string | null>(null);
  const [focusRooms, setFocusRooms] = useState<Set<string>>(new Set());
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });

  const roomById = useRoomMap(rooms);

  /**
   * The drawing surface, measured.
   *
   * The SVG's user space is CSS pixels, and the `viewBox` is the measured box
   * centred on the simulation's origin. A fixed `viewBox` could not be: with
   * the default `preserveAspectRatio` a 960×640 box inside a wide, short
   * container is scaled to *fit*, so the whole graph was drawn at whatever
   * fraction the height allowed — about 79% on a laptop — and letterboxed with
   * dead space down both sides. Tracking the container instead means one node
   * is one size no matter the window, and the canvas is always full.
   */
  const { size: canvasSize, ref: canvasRef } = useElementSize<HTMLDivElement>();
  const view = {
    w: canvasSize.width > 0 ? canvasSize.width : WIDTH,
    h: canvasSize.height > 0 ? canvasSize.height : HEIGHT,
  };

  // Read by `fitToView` and the pan handler without either depending on the
  // measurement: `fitToView` is in the simulation effect's dependency list, so
  // a new identity on every resize would tear the layout down and re-run it.
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  // Neighbour adjacency for hover highlighting.
  const neighbors = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const c of connections) {
      if (!map.has(c.fromId)) map.set(c.fromId, new Set());
      if (!map.has(c.toId)) map.set(c.toId, new Set());
      map.get(c.fromId)!.add(c.toId);
      map.get(c.toId)!.add(c.fromId);
    }
    return map;
  }, [connections]);

  /**
   * The graph's *shape*: which nodes exist and what links them.
   *
   * The simulation effect keys off this rather than the arrays themselves.
   * The store replaces `objects` on every edit, so a single keystroke in the
   * object editor used to tear down and re-run the whole layout — including
   * hundreds of synchronous force ticks — while the user was typing.
   */
  const graphKey = useMemo(
    () => graphSignature(objects, connections),
    [objects, connections],
  );

  /**
   * Titles and rooms are read at paint time: neither re-runs the layout, and a
   * node that kept its own copy went on wearing its old room's colour.
   */
  const objectById = useMemo(
    () => new Map(objects.map((o) => [o.id, o])),
    [objects],
  );
  const titleOf = (id: string) => objectById.get(id)?.title ?? "";
  const roomOf = (id: string) => objectById.get(id)?.roomId ?? "";

  // Counted once per data change rather than per room per render: the tick
  // handler re-renders this component on every animation frame while the
  // layout settles, and a scan per room per frame is rooms × objects of work
  // for a number that only changes when `objects` does.
  const objectCountByRoom = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of objects) {
      counts.set(o.roomId, (counts.get(o.roomId) ?? 0) + 1);
    }
    return counts;
  }, [objects]);

  // The simulation effect reads the latest data without depending on array
  // identity. Declared before that effect so it is already current when the
  // graph's shape changes — effects run in declaration order.
  const dataRef = useRef({ objects, connections });
  useEffect(() => {
    dataRef.current = { objects, connections };
  });

  /**
   * Frames every node.
   *
   * A force layout has no obligation to stay inside the box it started in —
   * disconnected clusters repel each other indefinitely — so a graph could
   * settle with half its nodes past the top edge and nothing to suggest they
   * were there. Fitting after the layout settles makes "everything is on
   * screen" a property of the view rather than a hope about the physics.
   */
  const fitToView = useCallback(() => {
    const canvas = svgRef.current?.getBoundingClientRect();
    const fitted = fitTransform(
      nodesRef.current,
      viewRef.current,
      { x: WIDTH / 2, y: HEIGHT / 2 },
      canvas &&
        insetsOf(
          canvas,
          document.getElementById("graph-title")?.getBoundingClientRect(),
          roomsRef.current?.getBoundingClientRect(),
        ),
    );
    if (!fitted) return;
    steeredRef.current = false;
    setTransform(fitted);
  }, []);

  /** Frames everything, unless the reader has chosen what to look at. */
  const autoFit = useCallback(() => {
    if (!steeredRef.current) fitToView();
  }, [fitToView]);

  /** Every change of the view that the reader makes. */
  const steer = useCallback((next: (t: Transform) => Transform) => {
    steeredRef.current = true;
    setTransform(next);
  }, []);

  // Read by the handlers of the nodes, which must not change with the view.
  const transformRef = useRef(transform);
  useEffect(() => {
    transformRef.current = transform;
  });

  // Build & run the force simulation whenever the graph's shape changes.
  useEffect(() => {
    const { objects, connections } = dataRef.current;
    const ids = new Set(objects.map((o) => o.id));
    const degree = new Map<string, number>();
    for (const c of connections) {
      if (ids.has(c.fromId) && ids.has(c.toId)) {
        degree.set(c.fromId, (degree.get(c.fromId) ?? 0) + 1);
        degree.set(c.toId, (degree.get(c.toId) ?? 0) + 1);
      }
    }

    const prev = new Map(nodesRef.current.map((n) => [n.id, n]));
    const nodes: GNode[] = objects.map((o) => {
      const existing = prev.get(o.id);
      return {
        id: o.id,
        degree: degree.get(o.id) ?? 0,
        x: existing?.x ?? WIDTH / 2 + (Math.random() - 0.5) * 200,
        y: existing?.y ?? HEIGHT / 2 + (Math.random() - 0.5) * 200,
      };
    });
    const links: GLink[] = connections
      .filter((c) => ids.has(c.fromId) && ids.has(c.toId))
      .map((c) => ({
        id: c.id,
        source: c.fromId,
        target: c.toId,
        label: c.label,
      }));

    nodesRef.current = nodes;

    const sim = forceSimulation<GNode>(nodes)
      .force(
        "link",
        forceLink<GNode, GLink>(links)
          .id((d) => d.id)
          .distance(80)
          .strength(0.4),
      )
      .force("charge", forceManyBody<GNode>().strength(-220))
      .force("center", forceCenter(WIDTH / 2, HEIGHT / 2))
      .force(
        "collide",
        forceCollide<GNode>().radius((d) => collisionRadius(d.degree)),
      )
      // `forceCenter` only translates the centre of mass; it exerts no pull on
      // any individual node. Without these, an object with no connections is
      // pushed outward by charge and nothing ever pushes back, so a palace with
      // a few unlinked notes settled into a scatter spanning several screens.
      .force("gatherX", forceX<GNode>(WIDTH / 2).strength(0.06))
      .force("gatherY", forceY<GNode>(HEIGHT / 2).strength(0.06))
      // Coalesced to one state update per animation frame. d3 ticks faster
      // than the browser paints, so a setState per tick re-rendered every node
      // and link several times for a single visible frame.
      .on("tick", () => {
        if (rafRef.current !== null) return;
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          setFrame({ nodes: [...nodes], links });
        });
      });

    simRef.current = sim;

    // Pre-settle the layout without requestAnimationFrame, which can be
    // suspended in background tabs, so the graph is painted nearly in shape.
    // The live tick handler above still drives animation while a node is
    // dragged. Scaled to the node count: a six-object palace does not need 300
    // ticks. In slices, because a thousand objects take seconds, and the page
    // would not answer until the last tick.
    //
    // With motion allowed, only most of that work happens up front and the
    // last of it plays out on screen: the graph arrives nearly arranged and
    // visibly finds its shape, which reads as a map assembling itself rather
    // than a diagram that was always there. Under reduced motion, and when
    // there is too much to draw for it to be smooth, it is fully settled before
    // the first paint and never moves.
    sim.stop();
    const large = nodes.length > EASED_NODES;
    const still = large || prefersReducedMotion();
    const settled = large ? LARGE_TICKS : Math.min(300, 60 + nodes.length * 4);
    // Cooled faster, to come to rest within the fewer ticks it gets.
    if (large) sim.alphaDecay(1 - Math.pow(sim.alphaMin(), 1 / settled));
    let ticks = still ? settled : Math.round(settled * 0.65);

    const settle = () => {
      const until = performance.now() + SLICE_MS;
      while (ticks > 0 && performance.now() < until) {
        sim.tick();
        ticks -= 1;
      }
      // On a timer either way, so this never calls setState synchronously in
      // the effect body.
      timer = setTimeout(ticks > 0 ? settle : show, 0);
    };
    const show = () => {
      setFrame({ nodes: [...nodes], links });
      autoFit();
      if (still) return;
      // Decays to rest in roughly a second; d3's default would take four.
      sim.alphaDecay(0.08).alpha(0.25).restart();
      // Re-framed once the layout stops moving, not on every later restart —
      // refitting after each node drag would yank the view around.
      let framed = false;
      sim.on("end", () => {
        if (framed) return;
        framed = true;
        autoFit();
      });
    };
    let timer: ReturnType<typeof setTimeout>;
    settle();

    return () => {
      clearTimeout(timer);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      sim.stop();
    };
  }, [graphKey, autoFit]);

  // The canvas is usually measured after the layout above has framed itself for
  // the stand-in width, which is more than twice a phone's. With motion the
  // framing at rest made up for it a second later; without, nothing did, and a
  // quarter of the sample palace stayed off the screen.
  const measured = canvasSize.width > 0;
  useEffect(() => {
    if (!measured) return;
    const frame = requestAnimationFrame(autoFit);
    return () => cancelAnimationFrame(frame);
  }, [measured, autoFit]);

  const { nodes, links } = frame;

  /**
   * The nodes whose names stay on screen without hovering.
   *
   * A graph where nothing is named until you point at it is decoration; naming
   * everything is noise. The hubs are what let a reader orient.
   */
  const hubs = useMemo(() => hubIds(nodes, hubCount(nodes.length)), [nodes]);

  const screenToSim = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    const { x, y, k } = transformRef.current;
    return { x: (pt.x - x) / k, y: (pt.y - y) / k };
  }, []);

  // --- Node dragging ---
  const onNodePointerDown = useCallback(
    (e: React.PointerEvent, node: GNode) => {
      e.stopPropagation();
      if (e.button !== 0) return;
      setCursorId(null);
      (e.target as Element).setPointerCapture?.(e.pointerId);
      dragRef.current = {
        id: node.id,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      // Held still, so a node in a settling graph is not carried out from under
      // the pointer. The layout is only woken once this turns into a drag.
      node.fx = node.x;
      node.fy = node.y;
    },
    [],
  );
  const onNodePointerMove = useCallback(
    (e: React.PointerEvent, node: GNode) => {
      const drag = dragRef.current;
      if (drag?.id !== node.id) return;
      if (!drag.moved) {
        const distance = Math.hypot(
          e.clientX - drag.startX,
          e.clientY - drag.startY,
        );
        if (distance < DRAG_THRESHOLD) return;
        drag.moved = true;
        steeredRef.current = true;
        simRef.current?.alphaTarget(0.3).restart();
      }
      const p = screenToSim(e.clientX, e.clientY);
      node.fx = p.x;
      node.fy = p.y;
    },
    [screenToSim],
  );
  /** Lets go of a node, and says whether it had been dragged anywhere. */
  const releaseNode = useCallback((node: GNode): boolean => {
    const moved = dragRef.current?.moved ?? false;
    dragRef.current = null;
    node.fx = null;
    node.fy = null;
    simRef.current?.alphaTarget(0);
    return moved;
  }, []);
  const onNodePointerUp = useCallback(
    (node: GNode) => {
      if (dragRef.current?.id !== node.id) return;
      if (!releaseNode(node)) openObject(node.id);
    },
    [releaseNode, openObject],
  );
  const onNodePointerCancel = useCallback(
    (node: GNode) => {
      if (dragRef.current?.id === node.id) releaseNode(node);
    },
    [releaseNode],
  );

  // --- Pan & zoom ---
  const onBgPointerDown = (e: React.PointerEvent) => {
    // One finger at a time: a second one used to take over the starting point,
    // and the graph jumped between the two.
    if (e.button !== 0 || roamRef.current) return;
    setCursorId(null);
    roamRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      ox: transform.x,
      oy: transform.y,
    };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onBgPointerMove = (e: React.PointerEvent) => {
    // Read the roam out of the ref *here* rather than inside the updater. The
    // guard above runs now, but the updater runs later, during render — and
    // `onBgPointerUp` clears the ref in between often enough that panning to
    // the very edge of the canvas threw `null.ox` and dropped the whole graph
    // into the error boundary.
    const roam = roamRef.current;
    if (roam?.pointerId !== e.pointerId) return;
    const svg = svgRef.current;
    const scale = svg
      ? viewRef.current.w / svg.getBoundingClientRect().width
      : 1;
    steer((t) => ({
      ...t,
      x: roam.ox + (e.clientX - roam.startX) * scale,
      y: roam.oy + (e.clientY - roam.startY) * scale,
    }));
  };
  const onBgPointerUp = (e: React.PointerEvent) => {
    if (roamRef.current?.pointerId === e.pointerId) roamRef.current = null;
  };
  /**
   * Zoom is bound to Ctrl/Cmd + wheel, the platform convention; a plain wheel
   * scrolls the page as it does everywhere else.
   *
   * Attached natively because React registers `wheel` passively at the root,
   * where `preventDefault()` is silently ignored — so the old handler zoomed
   * the graph *and* scrolled the page past it at the same time.
   */
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        ctm.inverse(),
      );
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      steer((t) => {
        const k = clampZoom(t.k * factor);
        return {
          k,
          x: pt.x - ((pt.x - t.x) / t.k) * k,
          y: pt.y - ((pt.y - t.y) / t.k) * k,
        };
      });
    };

    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [steer]);

  const toggleRoom = (roomId: string) =>
    setFocusRooms((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) next.delete(roomId);
      else next.add(roomId);
      return next;
    });

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  /**
   * Traversal order for the keyboard, grouped by room then title.
   *
   * Deliberately not the simulation's node order: that is seeded randomly, so
   * "next node" would mean something different on every visit. Nor derived from
   * the painted nodes, which are a new array on every frame of a settling
   * layout and made this a sort of the whole palace per frame.
   */
  const orderedIds = useMemo(
    () =>
      [...objects]
        .sort((a, b) => {
          const roomA = roomById.get(a.roomId)?.name ?? "";
          const roomB = roomById.get(b.roomId)?.name ?? "";
          return roomA.localeCompare(roomB) || a.title.localeCompare(b.title);
        })
        .map((o) => o.id),
    [objects, roomById],
  );

  // The object under the cursor or the pointer can be deleted in the editor.
  // Left in charge of the highlight, it dimmed every node that remained.
  const liveCursorId = cursorId && objectById.has(cursorId) ? cursorId : null;
  const liveHoveredId = hovered && objectById.has(hovered) ? hovered : null;

  /**
   * The node under the pointer *or* under the keyboard cursor.
   *
   * Merged deliberately: neighbour highlighting and dimming used to be
   * mouse-only, so a keyboard user got no equivalent of hovering. The cursor
   * keeps its place while focus is elsewhere, but not its hold on the graph.
   */
  const activeId = (focused ? liveCursorId : null) ?? liveHoveredId;

  /** Centres the view on a node, mirroring what hover gives a sighted user. */
  const centreOn = useCallback(
    (node: GNode | undefined) => {
      if (!node || node.x === undefined || node.y === undefined) return;
      steer((t) => ({
        ...t,
        x: WIDTH / 2 - node.x! * t.k,
        y: HEIGHT / 2 - node.y! * t.k,
      }));
    },
    [steer],
  );

  const moveCursorTo = (id: string | null) => {
    if (id === null) return;
    setCursorId(id);
    centreOn(nodeById.get(id));
  };

  const moveCursor = (delta: 1 | -1) => {
    setHubId(null);
    moveCursorTo(stepAround(orderedIds, liveCursorId, delta));
  };

  /**
   * Steps around the connections of the node the cursor was on when it began.
   *
   * That node stays the hub until ← or → leaves it. Re-reading the connections
   * of each node landed on instead went straight back to where it came from, so
   * all but the first were unreachable.
   */
  const moveToNeighbour = (delta: 1 | -1) => {
    if (!liveCursorId) return moveCursor(delta);
    const hub =
      hubId && neighbors.get(hubId)?.has(liveCursorId) ? hubId : liveCursorId;
    const around = [...(neighbors.get(hub) ?? [])].sort((a, b) =>
      titleOf(a).localeCompare(titleOf(b)),
    );
    setHubId(hub);
    moveCursorTo(stepAround(around, liveCursorId, delta));
  };

  const zoomBy = useCallback(
    (factor: number) => {
      steer((t) => {
        const k = clampZoom(t.k * factor);
        const cx = WIDTH / 2;
        const cy = HEIGHT / 2;
        return {
          k,
          x: cx - ((cx - t.x) / t.k) * k,
          y: cy - ((cy - t.y) / t.k) * k,
        };
      });
    },
    [steer],
  );

  const onSvgKeyDown = (event: React.KeyboardEvent) => {
    if (hasCommandModifier(event)) return;
    const pan = event.shiftKey ? 80 : 0;
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        if (pan) steer((t) => ({ ...t, x: t.x - pan }));
        else moveCursor(1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        if (pan) steer((t) => ({ ...t, x: t.x + pan }));
        else moveCursor(-1);
        break;
      case "ArrowDown":
        event.preventDefault();
        if (pan) steer((t) => ({ ...t, y: t.y - pan }));
        else moveToNeighbour(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (pan) steer((t) => ({ ...t, y: t.y + pan }));
        else moveToNeighbour(-1);
        break;
      case "Enter":
      case " ":
        if (!liveCursorId) break;
        event.preventDefault();
        openObject(liveCursorId);
        break;
      case "Escape":
        setCursorId(null);
        setHubId(null);
        break;
      case "+":
      case "=":
        event.preventDefault();
        zoomBy(1.2);
        break;
      case "-":
        event.preventDefault();
        zoomBy(1 / 1.2);
        break;
      case "0":
        event.preventDefault();
        fitToView();
        break;
      default:
        break;
    }
  };

  /** What the live region reads out as the cursor moves. */
  const cursorAnnouncement = (() => {
    if (!liveCursorId) return "";
    const node = nodeById.get(liveCursorId);
    if (!node) return "";
    const position = orderedIds.indexOf(liveCursorId) + 1;
    const room = roomById.get(roomOf(node.id))?.name ?? "Unassigned";
    const links = node.degree;
    return `${titleOf(liveCursorId)}. ${room}. ${links} ${
      links === 1 ? "connection" : "connections"
    }. Node ${position} of ${orderedIds.length}.`;
  })();

  return (
    <>
      {/* The canvas is the page: no card, no border, no wash of its own. The
          shell's ground reads as space, which a framed rectangle never did. */}
      <div ref={canvasRef} className="absolute inset-0 overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={`${WIDTH / 2 - view.w / 2} ${HEIGHT / 2 - view.h / 2} ${view.w} ${view.h}`}
          className="h-full w-full touch-none select-none"
          onPointerDown={onBgPointerDown}
          onPointerMove={onBgPointerMove}
          onPointerUp={onBgPointerUp}
          onPointerCancel={onBgPointerUp}
          onKeyDown={onSvgKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setHubId(null);
          }}
          tabIndex={0}
          role="listbox"
          aria-label="Knowledge graph"
          aria-describedby={helpId}
          aria-activedescendant={
            liveCursorId ? `${nodeIdPrefix}-${liveCursorId}` : undefined
          }
        >
          <g
            transform={`translate(${transform.x},${transform.y}) scale(${transform.k})`}
            // Inherited by the labels, which are measured in it: they keep one
            // size on screen, and zooming does not have to draw them again.
            style={{ fontSize: LABEL_SIZE / transform.k }}
          >
            <GraphScene
              nodes={nodes}
              links={links}
              nodeById={nodeById}
              objectById={objectById}
              roomById={roomById}
              neighbors={neighbors}
              hubs={hubs}
              focusRooms={focusRooms}
              activeId={activeId}
              hoveredId={liveHoveredId}
              cursorId={liveCursorId}
              idPrefix={nodeIdPrefix}
              onHover={setHovered}
              onOpen={openObject}
              onPress={onNodePointerDown}
              onMove={onNodePointerMove}
              onRelease={onNodePointerUp}
              onCancel={onNodePointerCancel}
            />
          </g>
        </svg>

        {/* Visible controls: useful to mouse, touch and keyboard alike. */}
        <div className="absolute right-3 bottom-3 flex flex-col gap-1 rounded-md sm:right-6 sm:bottom-5 border border-border-hair bg-surface/90 p-1 backdrop-blur-md">
          <IconButton label="Zoom in" onClick={() => zoomBy(1.2)}>
            <Plus size={15} strokeWidth={1.75} aria-hidden />
          </IconButton>
          <IconButton label="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
            <Minus size={15} strokeWidth={1.75} aria-hidden />
          </IconButton>
          <IconButton label="Fit everything on screen" onClick={fitToView}>
            <Maximize size={14} strokeWidth={1.75} aria-hidden />
          </IconButton>
          <ImmersiveToggle />
        </div>

        {nodes.length === 0 && objects.length > 0 ? (
          <p
            className="appear-item pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted"
            // Late, so that it never flashes for the many graphs that take no
            // time at all.
            style={{ ["--i" as string]: 8 } as React.CSSProperties}
          >
            Arranging {objects.length} objects…
          </p>
        ) : null}
        <p
          id={helpId}
          className="pointer-events-none absolute bottom-3 left-4 max-w-[60%] text-2xs text-muted pointer-coarse:sr-only sm:left-6"
        >
          Ctrl and scroll to zoom · drag to pan · focus the graph and use arrow
          keys to walk between objects, Enter to open · F for fullscreen
        </p>
        <p
          aria-hidden
          className="pointer-events-none absolute bottom-3 left-4 hidden max-w-[60%] text-2xs text-muted pointer-coarse:block"
        >
          Drag to move around · tap an object to open it
        </p>

        {/* Reads the cursor node out as it moves. */}
        <span aria-live="polite" className="sr-only">
          {cursorAnnouncement}
        </span>
      </div>

      {/*
        The room filter, floated opposite the page title rather than parked in
        a column beside the canvas. Four corners — title, rooms, help, zoom —
        leaves the middle of the window entirely to the graph. On a phone, where
        a column would cover most of it, it is a strip of chips under the title.

        `bg-surface/90` rather than a lighter tint on purpose: this panel sits
        over a canvas whose colour is whatever the graph put underneath it, and
        the axe pass in `e2e/a11y.spec.ts` measures its text against whatever
        composites through.
      */}
      <aside
        ref={roomsRef}
        aria-label="Rooms"
        className="absolute z-[var(--z-raised)] max-sm:inset-x-0 max-sm:top-15 max-sm:flex max-sm:gap-2 max-sm:overflow-x-auto max-sm:px-4 max-sm:pb-2 sm:top-5 sm:right-6 sm:max-h-[min(26rem,calc(100%-17rem))] sm:min-h-32 sm:w-56 sm:overflow-y-auto sm:rounded-xl sm:border sm:border-border-hair sm:bg-surface/90 sm:p-2 sm:backdrop-blur-md"
      >
        <h2 className="px-2.5 pt-1.5 pb-1 text-2xs font-medium tracking-[0.14em] text-muted uppercase max-sm:sr-only">
          Rooms
        </h2>
        <ul className="max-sm:flex max-sm:gap-2 sm:space-y-0.5">
          {rooms.map((room) => {
            const color = paletteColor(room.palette);
            const active = focusRooms.has(room.id);
            const count = objectCountByRoom.get(room.id) ?? 0;
            return (
              <li key={room.id}>
                <button
                  type="button"
                  onClick={() => toggleRoom(room.id)}
                  aria-pressed={active}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm transition-quiet max-sm:rounded-full max-sm:border max-sm:px-3.5 max-sm:whitespace-nowrap",
                    active
                      ? "bg-surface-2 text-text max-sm:border-accent"
                      : "text-muted hover:text-text max-sm:border-border-strong max-sm:bg-surface sm:hover:bg-surface-2/60",
                  )}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">{room.name}</span>
                  <span className="tabular shrink-0 text-xs text-muted">
                    {count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {focusRooms.size > 0 ? (
          <button
            type="button"
            onClick={() => setFocusRooms(new Set())}
            className="h-11 shrink-0 px-2.5 text-xs text-muted transition-quiet hover:text-text max-sm:whitespace-nowrap sm:mt-1"
          >
            Clear highlight
          </button>
        ) : null}
      </aside>
    </>
  );
}
