import { create } from "zustand";

interface ArrangeState {
  arranging: boolean;
  /** The room to put focus on when arranging starts from its own menu. */
  startWith: string | null;
  startArranging: (roomId?: string) => void;
  stopArranging: () => void;
}

/**
 * Whether the floor plan's rooms are being moved and resized.
 *
 * Shared rather than local for the same reason as `newRoomRequested`: the
 * button lives in the server-rendered header and the plan in the body. Not in
 * the palace store, because it is neither saved nor undone.
 */
export const useArrangeStore = create<ArrangeState>((set) => ({
  arranging: false,
  startWith: null,
  startArranging: (roomId) =>
    set({ arranging: true, startWith: roomId ?? null }),
  stopArranging: () => set({ arranging: false, startWith: null }),
}));

/** The Arrange button's element id, so "Done" can hand focus back to it. */
export const ARRANGE_TOGGLE_ID = "arrange-toggle";
