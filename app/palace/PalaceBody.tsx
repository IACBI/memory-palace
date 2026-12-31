"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import { Castle } from "lucide-react";
import { usePalaceStore } from "@/lib/store";
import { useToastStore } from "@/lib/toast-store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FloorPlan } from "@/components/palace/FloorPlan";
import { RoomDialog, type RoomDraft } from "@/components/palace/RoomDialog";
import { PalaceSkeleton } from "@/components/skeletons/RouteSkeletons";
import { PlanFullscreen } from "@/app/palace/PlanFullscreen";
import { useDeleteRoom } from "@/lib/hooks/use-delete-room";
import { findOpenSlot } from "@/lib/layout";
import type { Room } from "@/lib/types";

const NEW_ROOM_W = 2;
const NEW_ROOM_H = 2;

/**
 * Hands the floating header's height to the plan, which starts below it: the
 * title wraps on a narrow screen, and everything in it grows with the reader's
 * text size. Before the first paint, so the plan never moves.
 */
function useHeaderClearance() {
  useLayoutEffect(() => {
    const header = document.getElementById("palace-header");
    const stage = header?.parentElement;
    if (!header || !stage) return;
    // Computed, because `offsetHeight` is rounded.
    const measure = () =>
      stage.style.setProperty("--plan-header", getComputedStyle(header).height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
}

export function PalaceBody() {
  useHeaderClearance();
  const hydrated = useHydrated();
  const rooms = usePalaceStore((s) => s.rooms);
  const objects = usePalaceStore((s) => s.objects);
  const createRoom = usePalaceStore((s) => s.createRoom);
  const updateRoom = usePalaceStore((s) => s.updateRoom);
  const deleteRoom = useDeleteRoom();
  const newRoomRequested = usePalaceStore((s) => s.newRoomRequested);
  const clearNewRoomRequest = usePalaceStore((s) => s.clearNewRoomRequest);
  const addToast = useToastStore((s) => s.addToast);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editRoom, setEditRoom] = useState<Room | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Room | null>(null);
  const [seenRequest, setSeenRequest] = useState(false);

  // Open the create dialog when the header button or command palette asks for
  // a new room (adjust-during-render — no effect needed).
  if (newRoomRequested && !seenRequest) {
    setSeenRequest(true);
    setEditRoom(null);
    setDialogOpen(true);
  } else if (!newRoomRequested && seenRequest) {
    setSeenRequest(false);
  }

  const objectsByRoom = useMemo(() => {
    const map = new Map<string, typeof objects>();
    for (const o of objects) {
      const list = map.get(o.roomId);
      if (list) list.push(o);
      else map.set(o.roomId, [o]);
    }
    return map;
  }, [objects]);
  const objectsFor = (roomId: string) => objectsByRoom.get(roomId) ?? [];

  const openEdit = (room: Room) => {
    setEditRoom(room);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    // Left set, the next "Create a room" reopened the last room edited, and
    // saved to it even after it had been deleted.
    setEditRoom(null);
    if (newRoomRequested) clearNewRoomRequest();
  };

  const handleSubmit = (draft: RoomDraft, changes: Partial<RoomDraft>) => {
    if (editRoom) {
      if (!rooms.some((room) => room.id === editRoom.id)) {
        addToast({
          message: `"${editRoom.name}" has been deleted in another tab.`,
          variant: "error",
        });
        return;
      }
      updateRoom(editRoom.id, changes);
      addToast({ message: `Saved "${draft.name}"`, variant: "success" });
    } else {
      const position = findOpenSlot(rooms, NEW_ROOM_W, NEW_ROOM_H);
      createRoom({ ...draft, position });
      addToast({ message: `Created "${draft.name}"`, variant: "success" });
    }
  };

  const handleDelete = () => {
    if (deleteTarget) deleteRoom(deleteTarget);
  };

  if (!hydrated) return <PalaceSkeleton />;

  return (
    <>
      {rooms.length === 0 ? (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <EmptyState
            icon={Castle}
            title="An empty floor plan"
            hint="Rooms are how the palace holds what you know. Add your first chamber and give it a name."
            action={
              <Button variant="primary" onClick={() => setDialogOpen(true)}>
                Create a room
              </Button>
            }
          />
        </div>
      ) : (
        <FloorPlan
          rooms={rooms}
          objectsFor={objectsFor}
          onEdit={openEdit}
          onDelete={setDeleteTarget}
        />
      )}

      <PlanFullscreen place="corner" />

      <RoomDialog
        open={dialogOpen}
        onClose={closeDialog}
        onSubmit={handleSubmit}
        mode={editRoom ? "edit" : "create"}
        initial={
          editRoom
            ? {
                name: editRoom.name,
                description: editRoom.description,
                icon: editRoom.icon,
                palette: editRoom.palette,
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete room?"
        description={
          deleteTarget
            ? `"${deleteTarget.name}" and all ${objectsFor(deleteTarget.id).length} of its objects will be removed.`
            : undefined
        }
        confirmLabel="Delete room"
        danger
        note="You can undo this from the toast that follows."
      />
    </>
  );
}
