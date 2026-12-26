"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Download, Upload, RotateCcw, Trash2 } from "lucide-react";
import { usePalaceStore } from "@/lib/store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useRovingTabIndex } from "@/lib/hooks/use-roving-tabindex";
import { SettingsSkeleton } from "@/components/skeletons/RouteSkeletons";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { Kbd } from "@/components/ui/Kbd";
import { ShortcutList } from "@/components/shortcuts/ShortcutList";
import { InstallApp } from "@/components/settings/InstallApp";
import { Switch } from "@/components/ui/Switch";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { cn } from "@/lib/cn";
import {
  backupKeys,
  salvagePalaceData,
  type SalvageResult,
} from "@/lib/storage/local-storage";
import { downloadStored, downloadText } from "@/lib/storage/download";
import {
  ACCENTS,
  ACCENT_META,
  TEXT_SIZES,
  TEXT_SIZE_META,
  THEMES,
  THEME_META,
} from "@/lib/settings";
import { toast } from "@/lib/toast-store";

/**
 * Import ceilings, so an unusable file is refused before it freezes the tab.
 *
 * The two sizes are different units on purpose. A file is indented UTF-8, while
 * localStorage counts the UTF-16 units of the compact form — about five million
 * of them. Holding the file itself to that number refused palaces this app had
 * exported, first of all those written in non-Latin scripts.
 */
const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const MAX_STORED_LENGTH = 5 * 1024 * 1024;
const MAX_ROOMS = 500;
const MAX_OBJECTS = 20_000;
const MAX_CONNECTIONS = 50_000;

const PANEL = "rounded-lg border border-border-hair bg-surface";
const SEGMENTED =
  "flex items-center gap-1 rounded-md border border-border-hair bg-surface-2/50 p-1";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsBody() {
  const hydrated = useHydrated();
  const settings = usePalaceStore((s) => s.settings);
  const updateSettings = usePalaceStore((s) => s.updateSettings);
  const exportData = usePalaceStore((s) => s.exportData);
  const importData = usePalaceStore((s) => s.importData);
  const resetToSample = usePalaceStore((s) => s.resetToSample);
  const clearAll = usePalaceStore((s) => s.clearAll);

  const rooms = usePalaceStore((s) => s.rooms);
  const objects = usePalaceStore((s) => s.objects);
  const connections = usePalaceStore((s) => s.connections);
  const activity = usePalaceStore((s) => s.activity);

  // A radiogroup is one tab stop with arrow keys between the options, not one
  // tab stop per option. Both groups were the latter.
  const themeItem = useRovingTabIndex(
    THEMES.length,
    Math.max(0, THEMES.indexOf(settings.theme)),
    (index) => updateSettings({ theme: THEMES[index] }),
    { orientation: "horizontal" },
  );
  const accentItem = useRovingTabIndex(
    ACCENTS.length,
    Math.max(0, ACCENTS.indexOf(settings.accent)),
    (index) => updateSettings({ accent: ACCENTS[index] }),
    { orientation: "horizontal" },
  );
  const textSizeItem = useRovingTabIndex(
    TEXT_SIZES.length,
    Math.max(0, TEXT_SIZES.indexOf(settings.textSize)),
    (index) => updateSettings({ textSize: TEXT_SIZES[index] }),
    { orientation: "horizontal" },
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<SalvageResult | null>(
    null,
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [, setDiscarded] = useState(0);
  // Read per render, not once: a copy is made during hydration, after this
  // component has mounted.
  const keptCopies = hydrated ? backupKeys() : [];

  const storageSize = useMemo(() => {
    try {
      const payload = JSON.stringify({
        version: 1,
        rooms,
        objects,
        connections,
        activity,
        settings,
      });
      return formatBytes(new Blob([payload]).size);
    } catch {
      return "—";
    }
  }, [rooms, objects, connections, activity, settings]);

  const handleExport = () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      downloadText(
        JSON.stringify(exportData(), null, 2),
        `memory-palace-export-${today}.json`,
      );
      toast({ message: "Palace exported.", variant: "success" });
    } catch {
      toast({ message: "Export failed. Please try again.", variant: "error" });
    }
  };

  const handleFile = async (file: File) => {
    // Checked before reading: `file.text()` on a multi-hundred-megabyte file
    // pulls the whole thing into memory and freezes the tab.
    if (file.size > MAX_IMPORT_BYTES) {
      toast({
        message: `That file is ${formatBytes(file.size)}. Imports are limited to ${formatBytes(MAX_IMPORT_BYTES)}.`,
        variant: "error",
      });
      return;
    }
    if (file.type && file.type !== "application/json") {
      toast({
        message: "Choose a .json file exported from Memory Palace.",
        variant: "error",
      });
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      // Repaired rather than rejected: losing a whole palace over one bad
      // record is worse than fixing the record and saying so.
      const salvaged = salvagePalaceData(parsed);
      if (!salvaged) {
        toast({
          message: "That file isn't a valid Memory Palace export.",
          variant: "error",
        });
        return;
      }

      const counts = [
        ["rooms", salvaged.data.rooms.length, MAX_ROOMS],
        ["objects", salvaged.data.objects.length, MAX_OBJECTS],
        ["connections", salvaged.data.connections.length, MAX_CONNECTIONS],
      ] as const;
      const tooBig = counts.find(([, actual, cap]) => actual > cap);
      if (tooBig) {
        toast({
          message: `That palace has ${tooBig[1].toLocaleString()} ${tooBig[0]}; the limit is ${tooBig[2].toLocaleString()}.`,
          variant: "error",
        });
        return;
      }

      if (JSON.stringify(salvaged.data).length > MAX_STORED_LENGTH) {
        toast({
          message: "That palace is larger than this browser can store.",
          variant: "error",
        });
        return;
      }

      setPendingImport(salvaged);
    } catch {
      toast({
        message: "Couldn't read that file — is it valid JSON?",
        variant: "error",
      });
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = "";
  };

  const applyImport = () => {
    if (!pendingImport) return;
    importData(pendingImport.data);
    setPendingImport(null);
    toast({ message: "Palace imported.", variant: "success" });
  };

  if (!hydrated) return <SettingsSkeleton />;

  return (
    <>
      <section className="mt-8 space-y-3">
        <SectionLabel>Appearance</SectionLabel>
        <div className={cn("divide-y divide-border-hair", PANEL)}>
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div>
              <div className="text-sm text-text">Theme</div>
              <div className="text-xs text-muted">
                {THEME_META[settings.theme].hint}.
              </div>
            </div>
            <div role="radiogroup" aria-label="Theme" className={SEGMENTED}>
              {THEMES.map((theme) => {
                const active = settings.theme === theme;
                return (
                  <button
                    key={theme}
                    type="button"
                    role="radio"
                    {...themeItem(THEMES.indexOf(theme))}
                    aria-checked={active}
                    onClick={() => updateSettings({ theme })}
                    className={cn(
                      "h-9 rounded-sm px-3 text-sm transition-quiet",
                      active
                        ? "bg-surface-2 text-text"
                        : "text-muted hover:text-text",
                    )}
                  >
                    {THEME_META[theme].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div>
              <div className="text-sm text-text">Accent</div>
              <div className="text-xs text-muted">
                The palace&rsquo;s highlight colour.
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Accent colour"
              className="flex items-center gap-2.5"
            >
              {ACCENTS.map((key) => {
                const meta = ACCENT_META[key];
                const active = settings.accent === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    {...accentItem(ACCENTS.indexOf(key))}
                    aria-checked={active}
                    aria-label={meta.label}
                    title={meta.label}
                    onClick={() => updateSettings({ accent: key })}
                    className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                  >
                    {/*
                      The button is a real 44px; the swatch inside it is the
                      32px dot you see. Done this way rather than with
                      `.hit-area` because these sit in a row 10px apart — four
                      overlapping pseudo-element targets meant a tap between
                      two swatches selected the wrong accent.
                    */}
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110"
                      style={{
                        backgroundColor: meta.swatch,
                        boxShadow: active
                          ? `0 0 0 2px var(--palace-surface), 0 0 0 4px ${meta.swatch}`
                          : undefined,
                      }}
                      aria-hidden
                    >
                      {active ? (
                        // A literal, for the same reason `meta.swatch` is one:
                        // these dots always paint the *dark* theme's accent
                        // values, so the tick has to contrast against those
                        // rather than against the current theme. Using
                        // `--palace-on-accent` here put a near-white tick on
                        // pale gold as soon as Parchment was selected.
                        <Check size={16} strokeWidth={2.5} color="#17130d" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div>
              <div className="text-sm text-text">Text size</div>
              <div className="text-xs text-muted">
                Scale reading size across the whole palace.
              </div>
            </div>
            <div role="radiogroup" aria-label="Text size" className={SEGMENTED}>
              {TEXT_SIZES.map((size) => {
                const active = settings.textSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    role="radio"
                    {...textSizeItem(TEXT_SIZES.indexOf(size))}
                    aria-checked={active}
                    onClick={() => updateSettings({ textSize: size })}
                    className={cn(
                      "h-9 rounded-sm px-3 text-sm transition-quiet",
                      active
                        ? "bg-surface-2 text-text"
                        : "text-muted hover:text-text",
                    )}
                  >
                    {TEXT_SIZE_META[size].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div>
              <div className="text-sm text-text">Reduce motion</div>
              <div className="text-xs text-muted">
                Minimise animation and movement across the palace.
              </div>
            </div>
            <Switch
              label="Reduce motion"
              checked={settings.reduceMotion}
              onChange={(next) => updateSettings({ reduceMotion: next })}
            />
          </div>
        </div>
      </section>

      <section className="mt-10 space-y-3">
        <SectionLabel>Palace data</SectionLabel>

        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Rooms", value: rooms.length },
            { label: "Objects", value: objects.length },
            { label: "Connections", value: connections.length },
          ].map((stat) => (
            <div
              key={stat.label}
              className={cn("px-4 py-3 text-center", PANEL)}
            >
              <div className="tabular font-display text-2xl font-bold tracking-tight text-text">
                {stat.value}
              </div>
              <div className="text-xs text-muted">{stat.label}</div>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">
          Stored in this browser · about {storageSize} on disk.
        </p>

        <div className="flex flex-wrap gap-3 pt-1">
          <Button variant="primary" onClick={handleExport}>
            <Download size={15} strokeWidth={1.75} aria-hidden /> Export JSON
          </Button>
          <Button variant="ghost" onClick={() => fileInputRef.current?.click()}>
            <Upload size={15} strokeWidth={1.75} aria-hidden /> Import JSON
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={onFileChange}
            className="hidden"
            aria-hidden
          />
        </div>
      </section>

      <section className="mt-10 space-y-3">
        <SectionLabel>Offline</SectionLabel>
        <div className={cn("space-y-3 p-4 sm:p-5", PANEL)}>
          <p className="text-sm text-muted">
            Your palace never leaves this browser, so it works with no
            connection at all. Install it to open in its own window.
          </p>
          <InstallApp />
        </div>
      </section>

      {keptCopies.length > 0 ? (
        <section className="mt-10 space-y-3">
          <SectionLabel>Kept copies</SectionLabel>
          <div className={cn("space-y-3 p-4 sm:p-5", PANEL)}>
            <p className="text-sm text-muted">
              Made before a damaged palace was repaired or replaced, or when two
              tabs disagreed while one was closing.
            </p>
            {keptCopies.map((key, index) => (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <span className="text-sm text-text">Copy {index + 1}</span>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    aria-label={`Download copy ${index + 1}`}
                    onClick={() => downloadStored(key)}
                  >
                    <Download size={15} strokeWidth={1.75} aria-hidden />{" "}
                    Download
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Discard copy ${index + 1}`}
                    onClick={() => {
                      window.localStorage.removeItem(key);
                      setDiscarded((n) => n + 1);
                    }}
                  >
                    <Trash2 size={15} strokeWidth={1.75} aria-hidden /> Discard
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-10 space-y-3">
        <SectionLabel>Danger zone</SectionLabel>
        <div className={cn("space-y-3 p-4 sm:p-5", PANEL)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm text-text">Reset to sample palace</div>
              <div className="text-xs text-muted">
                Replace everything with the original demo data.
              </div>
            </div>
            <Button variant="ghost" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={15} strokeWidth={1.75} aria-hidden /> Reset
            </Button>
          </div>
          <div className="h-px bg-border-hair" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm text-text">Clear everything</div>
              <div className="text-xs text-muted">
                Delete all rooms, objects, and connections.
              </div>
            </div>
            <Button variant="danger" onClick={() => setConfirmClear(true)}>
              <Trash2 size={15} strokeWidth={1.75} aria-hidden /> Clear all
            </Button>
          </div>
        </div>
      </section>

      <section className="mt-10 space-y-3">
        <SectionLabel>About</SectionLabel>
        <div className={cn("p-4 sm:p-5", PANEL)}>
          <p className="text-sm text-muted">
            <span className="text-text">Memory Palace</span> is a spatial home
            for everything you know — organise knowledge as rooms and objects
            inside a visual mansion.
          </p>
          <div className="mt-5 border-t border-border-hair pt-5">
            <h3 className="mb-1 font-display text-base font-semibold tracking-tight text-text">
              Keyboard shortcuts
            </h3>
            <p className="mb-4 text-xs text-muted">
              Press <Kbd>?</Kbd> anywhere to bring this list up as a card.
            </p>
            <ShortcutList headingLevel="h4" />
          </div>
        </div>
      </section>

      <Dialog
        open={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        title="Import this palace?"
        description="This will replace your current palace with the imported data."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingImport(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={applyImport}>
              Replace &amp; import
            </Button>
          </>
        }
      >
        {pendingImport ? (
          <>
            <p className="text-sm text-muted">
              The file contains{" "}
              <span className="text-text">
                {pendingImport.data.rooms.length} rooms
              </span>
              ,{" "}
              <span className="text-text">
                {pendingImport.data.objects.length} objects
              </span>
              , and{" "}
              <span className="text-text">
                {pendingImport.data.connections.length} connections
              </span>
              .
            </p>

            {/* Everything that had to change is listed before the user
                commits, rather than applied silently or used as grounds to
                reject the whole file. */}
            {pendingImport.repairs.length > 0 ? (
              <div className="mt-4 rounded-md border border-border-hair bg-surface-2/60 p-3">
                <p className="text-xs text-text">
                  {pendingImport.repairs.length}{" "}
                  {pendingImport.repairs.length === 1 ? "thing" : "things"} will
                  be repaired on import:
                </p>
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
                  {pendingImport.repairs.slice(0, 20).map((repair, index) => (
                    <li key={index} className="flex gap-2">
                      <span aria-hidden>·</span>
                      <span>{repair}</span>
                    </li>
                  ))}
                  {pendingImport.repairs.length > 20 ? (
                    <li className="text-muted">
                      …and {pendingImport.repairs.length - 20} more.
                    </li>
                  ) : null}
                </ul>
              </div>
            ) : null}
          </>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          resetToSample();
          toast({ message: "Reset to the sample palace." });
        }}
        title="Reset to sample palace?"
        confirmLabel="Reset"
        note="Your current rooms and objects will be replaced with the demo data. You can undo this until you close or reload the app."
      />

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => {
          clearAll();
          toast({ message: "Palace cleared." });
        }}
        title="Clear everything?"
        confirmLabel="Clear all"
        danger
        note="Every room, object, and connection will be deleted, and your preferences return to their defaults. You can undo this until you close or reload the app."
      />
    </>
  );
}
