import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectEditor } from "@/components/editor/ObjectEditor";
import { EMPTY_HISTORY } from "@/lib/history";
import { backupKeys, STORAGE_KEY } from "@/lib/storage/local-storage";
import { usePalaceStore } from "@/lib/store";
import { useToastStore } from "@/lib/toast-store";
import type { PalaceData } from "@/lib/types";
import { makeObject, makePalaceData, makeRoom } from "../factories";

const store = () => usePalaceStore.getState();
const room = makeRoom();
const note = makeObject({ roomId: room.id, title: "Old", content: "base" });
const content = () => screen.getByLabelText<HTMLTextAreaElement>("Content");
const title = () => screen.getByLabelText<HTMLInputElement>("Title");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function adopt(data: PalaceData) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  await act(() => store().adoptExternalChange());
}

beforeEach(async () => {
  vi.useFakeTimers();
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(makePalaceData({ rooms: [room], objects: [note] })),
  );
  usePalaceStore.setState({ history: EMPTY_HISTORY });
  useToastStore.setState({ toasts: [] });
  await store().hydrate();
  store().openObject(note.id);
  render(<ObjectEditor />);
});

afterEach(async () => {
  await wait(1000);
  act(() => store().closeObject());
  vi.useRealTimers();
});

describe("another tab saving under an open editor", () => {
  it("keeps the words being typed, the focus, and the other tab's title", async () => {
    content().focus();
    fireEvent.change(content(), { target: { value: "base plus my words" } });
    await adopt(
      makePalaceData({
        rooms: [room],
        objects: [{ ...note, title: "Theirs" }],
      }),
    );

    expect(content().value).toBe("base plus my words");
    expect(title().value).toBe("Theirs");
    expect(document.activeElement).toBe(content());

    fireEvent.change(content(), { target: { value: "base plus my words!" } });
    await wait(400);
    expect(store().objects[0]).toMatchObject({
      title: "Theirs",
      content: "base plus my words!",
    });
  });

  it("offers the draft back when the other tab deleted the object", async () => {
    fireEvent.change(content(), { target: { value: "base plus my words" } });
    await adopt(makePalaceData({ rooms: [room] }));

    expect(store().activeObjectId).toBeNull();
    expect(useToastStore.getState().toasts).toHaveLength(1);
    act(() => void store().undo());
    expect(store().objects[0].content).toBe("base plus my words");
  });

  it("does not write over the other tab's palace from a hidden page", async () => {
    fireEvent.change(content(), { target: { value: "base plus my words" } });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await adopt(
      makePalaceData({ rooms: [room, makeRoom({ name: "Their room" })] }),
    );
    vi.restoreAllMocks();
    await wait(400);

    expect(store().rooms).toHaveLength(2);
    expect(localStorage.getItem(STORAGE_KEY)).toContain("Their room");
    const copies = backupKeys().map((key) => localStorage.getItem(key));
    expect(copies.join()).toContain("base plus my words");
  });
});

describe("deleting from an editor", () => {
  it("puts back the object as it was last, not as it was opened", async () => {
    await adopt(
      makePalaceData({
        rooms: [room],
        objects: [{ ...note, content: "newer words" }],
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const question = screen.getByRole("dialog", { name: "Delete object?" });
    fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
    expect(store().objects).toEqual([]);

    act(() => useToastStore.getState().toasts[0].action!.onClick());
    expect(store().objects[0].content).toBe("newer words");
  });
});

describe("the tag field", () => {
  const field = () => screen.getByLabelText<HTMLInputElement>("Add a tag");

  it("lets a suggestion be reached with Tab before adding what was typed", () => {
    act(() => {
      store().createObject({ roomId: room.id, type: "note", title: "Other" });
      const other = store().objects.find(({ title }) => title === "Other")!;
      store().updateObject(other.id, { tags: ["architecture"] });
      store().openObject(note.id);
    });
    field().focus();
    fireEvent.change(field(), { target: { value: "arch" } });

    const suggestion = screen.getByRole("button", { name: "+ architecture" });
    act(() => suggestion.focus());
    fireEvent.click(suggestion);
    expect(store().objects.find(({ id }) => id === note.id)!.tags).toEqual([
      "architecture",
    ]);
  });

  it("keeps a half-typed tag when Escape closes the editor", () => {
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "history" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(store().activeObjectId).toBeNull();
    expect(store().objects[0].tags).toEqual(["history"]);
  });
});
