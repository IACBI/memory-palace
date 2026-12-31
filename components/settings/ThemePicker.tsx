"use client";

import { useRovingTabIndex } from "@/lib/hooks/use-roving-tabindex";
import { THEMES, THEME_META, THEME_PAINT } from "@/lib/settings";
import type { ThemeKey } from "@/lib/types";
import { cn } from "@/lib/cn";

/** A theme in miniature: its ground, a lit surface, two lines and its light. */
function Miniature({ theme }: { theme: Exclude<ThemeKey, "auto"> }) {
  const { ground, surface, text, accent } = THEME_PAINT[theme];
  return (
    <span className="flex h-full flex-1 p-2" style={{ background: ground }}>
      <span
        className="flex flex-1 flex-col justify-center gap-1.5 rounded-sm px-2"
        style={{ background: surface }}
      >
        <span
          className="h-1 w-3/4 rounded-full"
          style={{ background: text, opacity: 0.85 }}
        />
        <span
          className="h-1 w-1/2 rounded-full"
          style={{ background: text, opacity: 0.4 }}
        />
        <span
          className="mt-0.5 h-1.5 w-4 rounded-full"
          style={{ background: accent }}
        />
      </span>
    </span>
  );
}

/**
 * The themes, each shown in its own colours.
 *
 * The miniatures are painted from `THEME_PAINT` rather than from the custom
 * properties, which only ever hold the values of the theme that is on.
 */
export function ThemePicker({
  value,
  onChange,
}: {
  value: ThemeKey;
  onChange: (theme: ThemeKey) => void;
}) {
  const item = useRovingTabIndex(
    THEMES.length,
    Math.max(0, THEMES.indexOf(value)),
    (index) => onChange(THEMES[index]),
  );

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="grid grid-cols-3 gap-2 sm:grid-cols-7"
    >
      {THEMES.map((theme, index) => {
        const active = value === theme;
        return (
          <button
            key={theme}
            type="button"
            role="radio"
            {...item(index)}
            aria-checked={active}
            onClick={() => onChange(theme)}
            className={cn(
              "group flex min-w-0 flex-col gap-1.5 rounded-md text-center text-2xs transition-quiet",
              // Auto takes a row of its own on a phone, which leaves one row
              // for the dark themes and one for the light.
              theme === "auto" && "max-sm:col-span-3",
              active ? "text-text" : "text-muted hover:text-text",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "flex h-14 w-full overflow-hidden rounded-md border transition-quiet",
                active
                  ? "border-accent ring-1 ring-accent"
                  : "border-border-strong group-hover:border-accent-dim",
              )}
            >
              {theme === "auto" ? (
                <>
                  <Miniature theme="palace" />
                  <Miniature theme="parchment" />
                </>
              ) : (
                <Miniature theme={theme} />
              )}
            </span>
            <span className="truncate pb-0.5">{THEME_META[theme].label}</span>
          </button>
        );
      })}
    </div>
  );
}
