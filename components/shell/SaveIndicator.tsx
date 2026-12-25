"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CloudOff } from "lucide-react";
import { useSaveStatus, type SaveFailure } from "@/lib/persistence";
import { useToastStore } from "@/lib/toast-store";
import { relativeTime } from "@/lib/activity-text";

const FAILURE_MESSAGE: Record<SaveFailure, string> = {
  quota:
    "Your palace could not be saved — browser storage is full. Export a backup from Settings to keep your work.",
  unavailable:
    "Your palace is not being saved — this browser is blocking storage for the site. Export a backup from Settings before you close it.",
  unknown:
    "Your palace could not be saved. Export a backup from Settings to keep your work.",
};

/**
 * Shows where the user's work stands.
 *
 * Matters most in its failure state: this app writes to localStorage, and a
 * full quota used to be swallowed silently, so people could keep editing an
 * app that had stopped saving. That now raises a toast that does not
 * auto-dismiss, plus a persistent chip here.
 */
export function SaveIndicator() {
  const status = useSaveStatus((s) => s.status);
  const lastSavedAt = useSaveStatus((s) => s.lastSavedAt);
  const failure = useSaveStatus((s) => s.failure);
  const addToast = useToastStore((s) => s.addToast);
  const dismissToast = useToastStore((s) => s.dismissToast);
  const warningRef = useRef<string | null>(null);

  // Re-render on a slow tick so "4s ago" does not go stale while idle.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (status !== "saved") return;
    const timer = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, [status]);

  // Keyed on the failure, which outlives the `pending` of the next attempt:
  // following the status would raise the same warning again on every edit.
  useEffect(() => {
    if (!failure) return;
    warningRef.current = addToast({
      message: FAILURE_MESSAGE[failure],
      variant: "error",
      duration: Number.POSITIVE_INFINITY,
    });
    return () => {
      if (warningRef.current) dismissToast(warningRef.current);
      warningRef.current = null;
    };
  }, [failure, addToast, dismissToast]);

  if (status === "idle") return null;

  if (status === "error") {
    return (
      <span className="flex shrink-0 items-center gap-1.5 rounded-sm border border-danger/40 px-2 py-1 text-2xs text-danger">
        <CloudOff size={13} strokeWidth={1.75} aria-hidden />
        Not saved
      </span>
    );
  }

  // Not a live region: this changes after every pause in typing and again on
  // each tick of the clock, and would talk over whatever is being written. The
  // one state worth interrupting for, not saving, is a toast.
  return (
    <span className="hidden shrink-0 items-center gap-1.5 text-2xs text-muted sm:flex">
      {status === "pending" ? (
        <>
          <span
            className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted"
            aria-hidden
          />
          Saving…
        </>
      ) : (
        <>
          <Check size={13} strokeWidth={2} aria-hidden />
          Saved
          {lastSavedAt
            ? ` ${relativeTime(new Date(lastSavedAt).toISOString())}`
            : ""}
        </>
      )}
    </span>
  );
}
