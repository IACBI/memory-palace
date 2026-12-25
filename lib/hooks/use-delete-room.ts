"use client";

import { useCallback } from "react";
import { usePalaceStore } from "@/lib/store";
import { useToastStore } from "@/lib/toast-store";
import type { Room } from "@/lib/types";

/** Deletes a room and offers to bring it back, contents and all. */
export function useDeleteRoom(): (room: Room) => void {
  const deleteRoom = usePalaceStore((s) => s.deleteRoom);
  const addToast = useToastStore((s) => s.addToast);

  return useCallback(
    (room) => {
      deleteRoom(room.id);
      const step = usePalaceStore.getState().history.past[0];

      addToast({
        message: `Removed "${room.name}" and its objects`,
        action: {
          label: "Undo",
          onClick: () => {
            const store = usePalaceStore.getState();
            // Undo takes back the *latest* change. If that is no longer this
            // deletion, it would quietly revert something else instead.
            if (store.history.past[0] === step) store.undo();
            else
              addToast({
                message:
                  "Something else changed since. Undo step by step to get the room back.",
              });
          },
        },
      });
    },
    [deleteRoom, addToast],
  );
}
