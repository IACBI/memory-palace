"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Plus,
  Package,
  Spline,
  X,
} from "lucide-react";
import { usePalaceStore } from "@/lib/store";
import { useToastStore } from "@/lib/toast-store";
import { RoomIcon } from "@/components/RoomIcon";
import { paletteColor, paletteTint } from "@/lib/palette";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ImmersiveToggle } from "@/components/shell/ImmersiveToggle";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { RoomDialog, type RoomDraft } from "@/components/palace/RoomDialog";
import { ObjectCard } from "@/components/room/ObjectCard";
import { ConnectionLayer } from "@/components/room/ConnectionLayer";
import { linkMidpoint, toPixels, type Point } from "@/lib/canvas-links";
import { useElementSize } from "@/lib/hooks/use-element-size";
import { useDismissable } from "@/lib/hooks/use-dismissable";
import { useDeleteRoom } from "@/lib/hooks/use-delete-room";
import type { KnowledgeObject } from "@/lib/types";

/** The header's buttons, which are icons where a row of labels would not fit. */
const COMPACT_BUTTON = "compact:w-11 compact:px-0";

/**
 * Keyed by room: going from one room to another changes only the query string,
 * and a link half-drawn in the first room would otherwise finish in the second.
 */
export function RoomView() {
  const roomId = useSearchParams().get("r") ?? "";
  return <RoomCanvas key={roomId} roomId={roomId} />;
}

function RoomCanvas({ roomId }: { roomId: string }) {
  const router = useRouter();

  const rooms = usePalaceStore((s) => s.rooms);
  const allObjects = usePalaceStore((s) => s.objects);
  const createObject = usePalaceStore((s) => s.createObject);
  const deleteObject = usePalaceStore((s) => s.deleteObject);
  const restoreObject = usePalaceStore((s) => s.restoreObject);
  const updateRoom = usePalaceStore((s) => s.updateRoom);
  const deleteRoom = useDeleteRoom();
  const openObject = usePalaceStore((s) => s.openObject);
  const connections = usePalaceStore((s) => s.connections);
  const addConnection = usePalaceStore((s) => s.addConnection);
  const removeConnection = usePalaceStore((s) => s.removeConnection);
  const addToast = useToastStore((s) => s.addToast);

  const {
    size: canvasSize,
    ref: canvasRef,
    node: canvas,
  } = useElementSize<HTMLDivElement>();
  const canvasHelpId = useId();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteRoomOpen, setDeleteRoomOpen] = useState(false);
  const [deleteObjTarget, setDeleteObjTarget] =
    useState<KnowledgeObject | null>(null);

  /** The object a new connection is being drawn from, if any. */
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);
  /** Where the pointer is, while dragging a link. Null for keyboard linking. */
  const [linkPointer, setLinkPointer] = useState<Point | null>(null);
  /** Whether the link is being dragged rather than driven from the keyboard. */
  const [draggingLink, setDraggingLink] = useState(false);
  const [selectedConnectionId, setSelectedConnectionId] = useState<
    string | null
  >(null);
  const [announcement, setAnnouncement] = useState("");

  const room = useMemo(
    () => rooms.find((r) => r.id === roomId),
    [rooms, roomId],
  );
  // Every room is one prerendered page called "Room", in the tab strip, in the
  // history and in what a screen reader says on arrival.
  const roomName = room?.name;
  useEffect(() => {
    if (roomName) document.title = `${roomName} · Memory Palace`;
  }, [roomName]);

  const objects = useMemo(
    () => (room ? allObjects.filter((o) => o.roomId === room.id) : []),
    [allObjects, room],
  );

  /**
   * Says where the reader has arrived. Next reads the page's title out as the
   * route changes, which is before the room is known unless it was already
   * fetched: that said "Room", or nothing at all.
   *
   * After a moment, because text a live region is born with is not announced.
   */
  const arrival = room
    ? `${room.name}, ${objects.length} ${objects.length === 1 ? "object" : "objects"}.`
    : "";
  const arrivalRef = useRef(arrival);
  useEffect(() => {
    arrivalRef.current = arrival;
  });
  const arrived = room !== undefined;
  const arrivalTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!arrived) return;
    arrivalTimer.current = setTimeout(
      () => setAnnouncement(arrivalRef.current),
      150,
    );
    return () => clearTimeout(arrivalTimer.current);
  }, [arrived]);

  /** Whatever the reader does next is newer than having arrived. */
  const announce = useCallback((message: string) => {
    clearTimeout(arrivalTimer.current);
    setAnnouncement(message);
  }, []);

  const objectsById = useMemo(
    () => new Map(objects.map((object) => [object.id, object])),
    [objects],
  );

  /** Connections with at least one end on this canvas. */
  const roomConnections = useMemo(
    () =>
      connections.filter(
        (connection) =>
          objectsById.has(connection.fromId) ||
          objectsById.has(connection.toId),
      ),
    [connections, objectsById],
  );

  const cancelLink = useCallback(() => {
    setLinkSourceId(null);
    setLinkPointer(null);
    setDraggingLink(false);
  }, []);

  /** A cancelled link, as opposed to a finished one, has to say so. */
  const abandonLink = useCallback(() => {
    cancelLink();
    announce("Connection cancelled.");
  }, [cancelLink, announce]);

  const startLink = useCallback(
    (id: string, pointer?: { x: number; y: number }) => {
      setLinkSourceId(id);
      const rect = canvas?.getBoundingClientRect();
      setDraggingLink(pointer !== undefined);
      setLinkPointer(
        pointer && rect
          ? { x: pointer.x - rect.left, y: pointer.y - rect.top }
          : null,
      );
      const title = objectsById.get(id)?.title ?? "this object";
      announce(
        `Connecting from ${title}. Focus another object and press Enter, or press Escape to cancel.`,
      );
    },
    [objectsById, canvas, announce],
  );

  const completeLink = useCallback(
    (targetId: string) => {
      const sourceId = linkSourceId;
      cancelLink();
      if (!sourceId || sourceId === targetId) return;

      const source = objectsById.get(sourceId);
      const target = objectsById.get(targetId);
      if (!source || !target) return;
      const created = addConnection(sourceId, targetId);

      // The toast says how it went, out loud as well as on screen.
      announce("");
      if (created) {
        addToast({
          message: `Connected “${source.title}” to “${target.title}”`,
          variant: "success",
        });
      } else {
        addToast({ message: "Those two are already connected." });
      }
    },
    [linkSourceId, objectsById, addConnection, addToast, cancelLink, announce],
  );

  // Escape cancels the link in progress, ahead of anything below it.
  useDismissable(linkSourceId !== null, abandonLink);
  useDismissable(selectedConnectionId !== null, () =>
    setSelectedConnectionId(null),
  );

  /**
   * Clicking bare canvas clears a selected curve.
   *
   * A native listener rather than an `onClick` on the canvas element: this is
   * a pointer convenience whose keyboard equivalent is Escape, above, and
   * attaching a click handler to a plain `div` would claim otherwise.
   */
  useEffect(() => {
    if (!canvas) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.target !== canvas) return;
      setSelectedConnectionId(null);
      cancelLink();
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    return () => canvas.removeEventListener("pointerdown", onPointerDown);
  }, [canvas, cancelLink]);

  /**
   * Pointer linking is tracked on the window rather than the canvas: releasing
   * outside the canvas has to cancel, and a pointer that leaves the element
   * stops delivering events to it.
   */
  useEffect(() => {
    if (linkSourceId === null || !draggingLink) return;

    const onMove = (event: PointerEvent) => {
      const rect = canvas?.getBoundingClientRect();
      if (!rect) return;
      setLinkPointer({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };

    const onUp = (event: PointerEvent) => {
      const element = document.elementFromPoint(event.clientX, event.clientY);
      const card = element?.closest<HTMLElement>("[data-object-id]");
      const targetId = card?.dataset.objectId;
      if (targetId) completeLink(targetId);
      else cancelLink();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", cancelLink);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", cancelLink);
    };
  }, [linkSourceId, draggingLink, canvas, completeLink, cancelLink]);

  // A connection can disappear from under the selection — undo, or the other
  // end being deleted in the editor.
  const selectedConnection =
    roomConnections.find(
      (connection) => connection.id === selectedConnectionId,
    ) ?? null;

  const linkSource = linkSourceId ? objectsById.get(linkSourceId) : undefined;
  const linkDraft =
    linkSource && linkPointer
      ? { from: toPixels(linkSource.position, canvasSize), to: linkPointer }
      : null;

  const selectedEnds = selectedConnection
    ? [
        objectsById.get(selectedConnection.fromId),
        objectsById.get(selectedConnection.toId),
      ]
    : [];
  const selectedMidpoint =
    selectedEnds[0] && selectedEnds[1]
      ? linkMidpoint(
          toPixels(selectedEnds[0].position, canvasSize),
          toPixels(selectedEnds[1].position, canvasSize),
        )
      : null;

  if (!room) {
    return (
      <div className="mx-auto max-w-3xl overflow-y-auto px-4 py-20 sm:px-8 sm:py-24">
        <div className="rounded-xl border border-border-hair bg-surface p-8 text-center sm:p-12">
          <h1 className="font-display text-3xl font-bold tracking-tight text-text sm:text-4xl">
            Room not found
          </h1>
          <p className="mt-4 text-sm text-pretty text-muted">
            There is no room with the id{" "}
            <code className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-xs text-text">
              {roomId}
            </code>
            . It may have been deleted.
          </p>
          <Link
            href="/palace"
            className="mt-7 inline-flex h-11 items-center gap-2 rounded-md border border-border-strong px-4 text-sm text-text transition-quiet hover:border-accent-dim hover:bg-surface-2"
          >
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
            Back to the palace
          </Link>
        </div>
      </div>
    );
  }

  const color = paletteColor(room.palette);

  const handleAddObject = () => {
    const created = createObject({
      roomId: room.id,
      type: "note",
      title: "New object",
      position: { x: 30 + Math.random() * 40, y: 30 + Math.random() * 40 },
    });
    openObject(created.id);
  };

  const handleEditRoom = (draft: RoomDraft) => {
    updateRoom(room.id, draft);
    addToast({ message: `Saved "${draft.name}"`, variant: "success" });
  };

  const handleDeleteRoom = () => {
    deleteRoom(room);
    router.push("/palace");
  };

  const handleDeleteObject = () => {
    if (!deleteObjTarget) return;
    const snapshot = deleteObjTarget;
    const related = connections.filter(
      (c) => c.fromId === snapshot.id || c.toId === snapshot.id,
    );
    deleteObject(snapshot.id);
    addToast({
      message: `Removed "${snapshot.title}"`,
      action: {
        label: "Undo",
        onClick: () => {
          if (restoreObject(snapshot, related)) return;
          addToast({
            message: `"${snapshot.title}" could not be restored — its room is gone.`,
            variant: "error",
          });
        },
      },
    });
  };

  return (
    <div className="absolute inset-0 flex flex-col">
      {/*
        Arrival. The room's own pigment washes the top of the screen, so
        entering one reads as walking into a differently lit space rather than
        as loading a page with a different title.

        Its own layer: the wash has to reach past the header's box and bleed
        into the top of the canvas, which it cannot do as that box's background.
      */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-56"
        style={{
          backgroundImage: `linear-gradient(to bottom, ${paletteTint(room.palette, "wash")}, transparent)`,
        }}
        aria-hidden
      />

      {/*
        The room's chrome. It takes what it needs and the canvas gets the rest,
        so nothing has to know how tall it is and a card can never start under
        it. What keeps the canvas useful is that this stays small: a name is cut
        after three lines, or after one where the window is short, and on a
        phone the buttons are icons beside the way back.
      */}
      <div className="relative z-[var(--z-raised)] flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6 sm:py-5 compact:items-center compact:gap-x-2 compact:gap-y-1 compact:pt-2 compact:pb-3 short:flex-nowrap short:gap-x-3 short:py-1.5">
        <div className="flex basis-full compact:basis-auto">
          <Link
            href="/palace"
            className="inline-flex h-9 items-center gap-2 text-sm text-muted transition-quiet hover:text-text compact:h-11 short:w-11 short:justify-center"
          >
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
            <span className="short:sr-only">Palace</span>
          </Link>
        </div>
        <div className="flex min-w-0 items-center gap-3.5 compact:order-1 compact:basis-full short:order-none short:flex-1 short:basis-0 short:gap-2.5">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg short:h-9 short:w-9"
            style={{
              backgroundColor: paletteTint(room.palette, "chip"),
              color,
            }}
          >
            <RoomIcon
              name={room.icon}
              size={22}
              strokeWidth={1.75}
              aria-hidden
            />
          </span>
          <div className="min-w-0">
            <h1 className="line-clamp-3 font-display text-2xl leading-tight font-bold tracking-tight text-balance wrap-break-word text-text sm:text-3xl short:line-clamp-1 short:text-2xl">
              {room.name}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted compact:flex-nowrap short:sr-only">
              <span className="max-w-full min-w-0 truncate sm:max-w-md">
                {room.description}
              </span>
              <span className="tabular shrink-0 text-2xs tracking-[0.18em] uppercase">
                {objects.length} {objects.length === 1 ? "object" : "objects"}
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 compact:shrink-0 compact:flex-nowrap">
          <Button
            variant="ghost"
            className={COMPACT_BUTTON}
            onClick={() => setEditOpen(true)}
          >
            <Pencil size={16} strokeWidth={1.75} aria-hidden />
            <span className="compact:sr-only">Edit</span>
          </Button>
          <Button
            variant="danger"
            className={COMPACT_BUTTON}
            onClick={() => setDeleteRoomOpen(true)}
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden />
            <span className="compact:sr-only">Delete</span>
          </Button>
          <Button
            variant="primary"
            className={COMPACT_BUTTON}
            onClick={handleAddObject}
          >
            <Plus size={16} strokeWidth={2} aria-hidden />
            <span className="compact:sr-only">Add object</span>
          </Button>
        </div>
      </div>

      {/* Tells a screen reader what changed, without moving focus. */}
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>

      {linkSource ? (
        <div className="motion-toast-in absolute inset-x-3 top-5 z-[var(--z-overlay)] mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-3 rounded-full border border-accent-dim bg-surface px-4 py-2 text-sm shadow-overlay">
          <Spline
            size={15}
            strokeWidth={1.75}
            className="shrink-0 text-accent"
            aria-hidden
          />
          <span className="min-w-0 truncate text-text">
            Connecting from{" "}
            <span className="text-accent">{linkSource.title}</span> — choose
            another object
          </span>
          <button
            type="button"
            onClick={abandonLink}
            className="h-8 shrink-0 rounded-md px-2 text-xs text-muted transition-quiet hover:bg-surface-2 hover:text-text"
          >
            Cancel
          </button>
        </div>
      ) : null}

      {/*
        Spatial canvas.

        Edge to edge on three sides: the lit floor is the screen, and an inset
        rectangle of it reads as a picture of a room rather than the room.

        Cards are positioned as a percentage of the *measured* canvas box, so
        the box can be any size without a coordinate conversion, and
        `ConnectionLayer`'s viewBox still matches it exactly.
      */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {objects.length === 0 ? (
          // Taller than a phone held sideways has room for, so it scrolls.
          <div className="h-full overflow-y-auto">
            <div className="flex min-h-full items-center justify-center px-4 py-3">
              <EmptyState
                icon={Package}
                title="This room is empty"
                hint="Add your first object and place it anywhere on the canvas."
                action={
                  <Button variant="primary" onClick={handleAddObject}>
                    <Plus size={16} strokeWidth={2} aria-hidden />
                    Add object
                  </Button>
                }
              />
            </div>
          </div>
        ) : (
          <div
            ref={canvasRef}
            className="room-canvas-grain relative h-full w-full"
            style={{
              backgroundColor: paletteTint(room.palette, "wash"),
              boxShadow: `inset 0 0 140px 10px ${paletteTint(room.palette, "wash")}`,
            }}
          >
            <ConnectionLayer
              connections={roomConnections}
              objectsById={objectsById}
              size={canvasSize}
              palette={room.palette}
              selectedId={selectedConnectionId}
              draft={linkDraft}
              onSelect={setSelectedConnectionId}
            />

            {objects.map((object) => (
              <ObjectCard
                key={object.id}
                object={object}
                palette={room.palette}
                canvas={canvas}
                instructionsId={canvasHelpId}
                linking={linkSource !== undefined}
                isLinkSource={linkSourceId === object.id}
                onOpen={openObject}
                onRequestDelete={setDeleteObjTarget}
                onStartLink={startLink}
                onLinkTo={completeLink}
                onCancelLink={abandonLink}
                onAnnounce={announce}
              />
            ))}

            {/* Actions for the selected curve, floating at its midpoint. The
                same connection can be relabelled and removed from the object
                editor, which is the keyboard path. */}
            {selectedConnection && selectedMidpoint ? (
              <div
                className="motion-menu-in absolute z-[var(--z-drawer)] flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-md border border-border-strong bg-surface px-1.5 py-1 shadow-overlay"
                style={{ left: selectedMidpoint.x, top: selectedMidpoint.y }}
              >
                <span className="max-w-40 truncate px-1.5 text-xs text-muted">
                  {selectedConnection.label || "Connection"}
                </span>
                <IconButton
                  label="Remove this connection"
                  className="hover:text-danger"
                  onClick={() => {
                    removeConnection(selectedConnection.id);
                    setSelectedConnectionId(null);
                    addToast({ message: "Connection removed." });
                  }}
                >
                  <Trash2 size={13} strokeWidth={1.75} aria-hidden />
                </IconButton>
                <IconButton
                  label="Dismiss"
                  onClick={() => setSelectedConnectionId(null)}
                >
                  <X size={13} strokeWidth={1.75} aria-hidden />
                </IconButton>
              </div>
            ) : null}

            {/* Described once for the whole canvas rather than repeated into
                every card's accessible name. */}
            <p id={canvasHelpId} className="sr-only">
              Press Enter to edit, arrow keys to move the object, Shift and an
              arrow key to move further, L to start a connection from it, Delete
              to remove it.
            </p>
          </div>
        )}
      </div>

      <div className="absolute right-3 bottom-3 z-[var(--z-raised)] rounded-md border border-border-hair bg-surface/90 p-1 backdrop-blur-md">
        <ImmersiveToggle />
      </div>

      <RoomDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSubmit={handleEditRoom}
        mode="edit"
        initial={{
          name: room.name,
          description: room.description,
          icon: room.icon,
          palette: room.palette,
        }}
      />

      <ConfirmDialog
        open={deleteRoomOpen}
        onClose={() => setDeleteRoomOpen(false)}
        onConfirm={handleDeleteRoom}
        title="Delete room?"
        description={`"${room.name}" and all ${objects.length} of its objects will be removed.`}
        confirmLabel="Delete room"
        danger
        note="You can undo this from the toast that follows."
      />

      <ConfirmDialog
        open={deleteObjTarget !== null}
        onClose={() => setDeleteObjTarget(null)}
        onConfirm={handleDeleteObject}
        title="Delete object?"
        description={
          deleteObjTarget
            ? `"${deleteObjTarget.title}" will be removed.`
            : undefined
        }
        confirmLabel="Delete"
        danger
        note="You can undo this from the toast that follows."
      />
    </div>
  );
}
