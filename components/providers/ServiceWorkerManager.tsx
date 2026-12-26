"use client";

import { useEffect } from "react";
import { warmReplacedCache } from "@/lib/offline";
import {
  isOutdatedWorker,
  stopWaitingForOutdatedTabs,
  WORKER_SCOPE,
  WORKER_URL,
} from "@/lib/outdated-tabs";
import { useToastStore } from "@/lib/toast-store";

/**
 * Registers the offline worker and offers the reader an update when one lands.
 *
 * The new worker is never activated behind the reader's back. It installs,
 * waits, and takes over only when they accept — a swap mid-session can leave a
 * page running code that no longer matches the chunks it will ask for next.
 *
 * Except once: a worker replacing a build that saves without checking for other
 * tabs' work takes over by itself. See `lib/outdated-tabs.ts`.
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

    const dismissPrompt = () => {
      if (promptId) useToastStore.getState().dismissToast(promptId);
      promptId = null;
    };

    const ask = (message: string, onReload: () => void) => {
      dismissPrompt();
      promptId = useToastStore.getState().addToast({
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
      // Reloaded only now, not on the click: the new worker has to be in
      // control before the page asks it for assets.
      if (accepted) {
        window.location.reload();
        return;
      }
      // This page's own build: it is already running the code it would reload
      // for. Only the cache is new. That can be so without a controller before
      // it: a page reloaded past the old worker has none.
      const { controller } = navigator.serviceWorker;
      if (controller?.scriptURL === new URL(WORKER_URL, location.href).href) {
        controlled = true;
        dismissPrompt();
        warmReplacedCache();
        return;
      }
      if (!controlled) {
        controlled = true;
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

    const onMessage = (event: MessageEvent) => {
      if (event.data === "DO_YOU_CHECK") event.ports[0]?.postMessage(true);
      if (event.data === "OUTDATED_TABS_RELOADED") stopWaitingForOutdatedTabs();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    navigator.serviceWorker
      .register(WORKER_URL, {
        scope: WORKER_SCOPE,
        // Never let the HTTP cache answer for the worker script itself.
        updateViaCache: "none",
      })
      .then((registration) => {
        if (cancelled) return;

        const next = registration.installing ?? registration.waiting;
        next?.postMessage("I_CHECK");

        // Nothing to update on a first visit, and nothing to ask when the
        // worker being replaced is one that has to go.
        const needsConsent = () =>
          registration.active !== null &&
          !isOutdatedWorker(registration.active);

        // Already waiting when this tab opened.
        if (
          registration.waiting &&
          needsConsent() &&
          navigator.serviceWorker.controller
        ) {
          promptToUpdate(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          // Decided now, not once it has installed: by the time Safari reports
          // that, a first worker may have claimed the page already, and was
          // offered as an update to itself.
          const isUpdate =
            navigator.serviceWorker.controller !== null && needsConsent();
          installing.addEventListener("statechange", () => {
            if (isUpdate && installing.state === "installed") {
              promptToUpdate(installing);
            }
          });
        });
      })
      .catch(() => {
        // Offline support is an enhancement; a browser that refuses the
        // registration still gets a fully working app.
        stopWaitingForOutdatedTabs();
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, []);

  return null;
}
