"use client";

import { useEffect } from "react";
import { useToastStore } from "@/lib/toast-store";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

/**
 * Registers the offline worker and offers the reader an update when one lands.
 *
 * The new worker is never activated behind the reader's back. It installs,
 * waits, and takes over only when they accept — a swap mid-session can leave a
 * page running code that no longer matches the chunks it will ask for next.
 */
export function ServiceWorkerManager() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // A worker registered from a `file:` or insecure origin throws; and in dev
    // it would cache a build that changes on every keystroke.
    if (process.env.NODE_ENV !== "production") return;

    let cancelled = false;
    let accepted = false;
    let promptId: string | null = null;

    const ask = (message: string, onReload: () => void) => {
      const { addToast, dismissToast } = useToastStore.getState();
      if (promptId) dismissToast(promptId);
      promptId = addToast({
        message,
        duration: Infinity,
        action: { label: "Reload", onClick: onReload },
      });
    };

    const promptToUpdate = (waiting: ServiceWorker) =>
      ask("A new version of Memory Palace is ready.", () => {
        accepted = true;
        waiting.postMessage("SKIP_WAITING");
      });

    // The very first worker claims the page too; that is not an update.
    let controlled = Boolean(navigator.serviceWorker.controller);
    const onControllerChange = () => {
      if (!controlled) {
        controlled = true;
        return;
      }
      // Reloaded only now, not on the click: the new worker has to be in
      // control before the page asks it for assets.
      if (accepted) {
        window.location.reload();
        return;
      }
      // Accepted in another tab. This one still runs the old code, whose files
      // are gone from the cache, but it may have a half-filled form open.
      ask("Memory Palace was updated in another tab.", () =>
        window.location.reload(),
      );
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );

    navigator.serviceWorker
      .register(`${BASE_PATH}/sw.js?v=${BUILD_ID}`, {
        scope: `${BASE_PATH}/`,
        // Never let the HTTP cache answer for the worker script itself.
        updateViaCache: "none",
      })
      .then((registration) => {
        if (cancelled) return;

        // Already waiting when this tab opened.
        if (registration.waiting && navigator.serviceWorker.controller) {
          promptToUpdate(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          // A worker found with no controller is the very first one; there is
          // nothing to update from and nothing to say. Asked now, not once it
          // has installed: by the time Safari reports that, the worker may have
          // claimed the page already, and was offered as an update to itself.
          if (!installing || !navigator.serviceWorker.controller) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed") {
              promptToUpdate(installing);
            }
          });
        });
      })
      .catch(() => {
        // Offline support is an enhancement; a browser that refuses the
        // registration still gets a fully working app.
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
    };
  }, []);

  return null;
}
