import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useDebouncedCommit } from "@/lib/hooks/use-debounced-commit";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useDebouncedCommit", () => {
  it("writes once after a pause", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDebouncedCommit(commit, 400));
    result.current.push("a");
    result.current.push("ab");
    vi.advanceTimersByTime(400);
    expect(commit.mock.calls).toEqual([["ab"]]);
  });

  it("does not let uninterrupted typing wait forever", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDebouncedCommit(commit, 400, 2000));
    for (let i = 0; i < 12; i += 1) {
      result.current.push(String(i));
      vi.advanceTimersByTime(200);
    }
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("writes what is pending on unmount", () => {
    const commit = vi.fn();
    const { result, unmount } = renderHook(() => useDebouncedCommit(commit));
    result.current.push("last words");
    unmount();
    expect(commit).toHaveBeenCalledWith("last words");
  });
});
