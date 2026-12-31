"use client";

import { useCallback } from "react";
import { usePalaceStore } from "@/lib/store";
import { useToastStore } from "@/lib/toast-store";

/** Deletes an object and offers to bring it back, connections and all. */
export function useDeleteObject(): (id: string) => void {
  const addToast = useToastStore((s) => s.addToast);

  return useCallback(
    (id) => {
      // Read now, not when the question was asked: another tab may have changed
      // the object since, and this copy is what Undo puts back.
      const { objects, connections, deleteObject } = usePalaceStore.getState();
      const object = objects.find((o) => o.id === id);
      if (!object) return;
      const related = connections.filter(
        (c) => c.fromId === id || c.toId === id,
      );
      deleteObject(id);

      addToast({
        message: `Removed "${object.title}"`,
        action: {
          label: "Undo",
          onClick: () => {
            const { restoreObject } = usePalaceStore.getState();
            if (restoreObject(object, related)) return;
            addToast({
              message: `"${object.title}" can't come back — its room has been deleted.`,
              variant: "error",
            });
          },
        },
      });
    },
    [addToast],
  );
}
