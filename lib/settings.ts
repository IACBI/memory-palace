import {
  ACCENT_KEYS,
  TEXT_SIZE_KEYS,
  THEME_KEYS,
  type AccentKey,
  type PaintedTheme,
  type PalaceSettings,
  type TextSize,
  type ThemeKey,
} from "@/lib/types";

/** Accent themes, in display order. Each carries a button label at WCAG AA in
 *  every theme. */
export const ACCENTS = ACCENT_KEYS;

/** Reading sizes, in ascending order. */
export const TEXT_SIZES = TEXT_SIZE_KEYS;

/** Surface themes, in display order. */
export const THEMES = THEME_KEYS;

export const THEME_META: Record<ThemeKey, { label: string; hint: string }> = {
  auto: { label: "Auto", hint: "Palace or Parchment, as your system is set" },
  palace: { label: "Palace", hint: "Graphite, by lamplight" },
  observatory: { label: "Observatory", hint: "Night blue, by moonlight" },
  grove: { label: "Grove", hint: "Deep green, under leaves" },
  parchment: { label: "Parchment", hint: "Warm plaster in daylight" },
  porcelain: { label: "Porcelain", hint: "Cool white with cobalt" },
  blossom: { label: "Blossom", hint: "Pale rose with dark berry" },
};

/**
 * The few colours of each theme that are needed while another one is on: for
 * the miniatures in Settings, and for the browser's own bar.
 *
 * Copies of `--palace-base`, `-surface`, `-text` and `-accent`. A custom
 * property only holds the value of the current theme, so these cannot be read
 * from the page; `test/lib/contrast.test.ts` keeps them equal.
 */
export const THEME_PAINT: Record<
  PaintedTheme,
  {
    light: boolean;
    ground: string;
    surface: string;
    text: string;
    accent: string;
  }
> = {
  palace: {
    light: false,
    ground: "#0f0f11",
    surface: "#17171a",
    text: "#eeeae4",
    accent: "#f0b775",
  },
  observatory: {
    light: false,
    ground: "#0e131c",
    surface: "#151b27",
    text: "#e4e9f1",
    accent: "#a8c1ee",
  },
  grove: {
    light: false,
    ground: "#0e1310",
    surface: "#151c18",
    text: "#e7ebe3",
    accent: "#bccf90",
  },
  parchment: {
    light: true,
    ground: "#f1ece3",
    surface: "#faf6ef",
    text: "#1a1815",
    accent: "#8a4f16",
  },
  porcelain: {
    light: true,
    ground: "#ecf0f4",
    surface: "#f8fafc",
    text: "#17202b",
    accent: "#2a5594",
  },
  blossom: {
    light: true,
    ground: "#f3eae8",
    surface: "#fbf5f3",
    text: "#251a1c",
    accent: "#8a3352",
  },
};

/**
 * The accents' names, and the colour each has in a dark and in a light theme.
 *
 * The keys are storage identifiers and never change: they are persisted in
 * every saved palace. `brass`, the default, stands for the light a theme brings
 * with it, so it has no colour of its own here and is not called brass.
 *
 * The rest are copies of `--palace-accent`, for the reason given above, and
 * kept equal by the same test.
 */
const ACCENT_META: Record<
  AccentKey,
  { label: string; dark?: string; light?: string }
> = {
  brass: { label: "The theme's own" },
  copper: { label: "Copper", dark: "#f0a05e", light: "#8a4a17" },
  sage: { label: "Sage", dark: "#8fd3ba", light: "#1f5a4d" },
  slate: { label: "Slate", dark: "#b0bccd", light: "#3c4859" },
};

/** An accent as it looks in a theme, with a colour that is legible on it. */
export function accentPaint(
  accent: AccentKey,
  theme: PaintedTheme,
): { label: string; swatch: string; on: string } {
  const paint = THEME_PAINT[theme];
  const { label, dark, light } = ACCENT_META[accent];
  return {
    label,
    swatch: (paint.light ? light : dark) ?? paint.accent,
    on: paint.light ? paint.surface : "#17130d",
  };
}

export const TEXT_SIZE_META: Record<TextSize, { label: string }> = {
  small: { label: "Small" },
  medium: { label: "Medium" },
  large: { label: "Large" },
};

/** The settings a fresh palace starts with. Every option has a sensible
 *  default so the app looks and works great for someone who changes nothing. */
export const DEFAULT_SETTINGS: PalaceSettings = {
  theme: "palace",
  accent: "brass",
  textSize: "medium",
  reduceMotion: false,
};

function isTheme(value: unknown): value is ThemeKey {
  return (THEMES as readonly string[]).includes(value as string);
}

function isAccent(value: unknown): value is AccentKey {
  return (ACCENTS as readonly string[]).includes(value as string);
}

function isTextSize(value: unknown): value is TextSize {
  return (TEXT_SIZES as readonly string[]).includes(value as string);
}

/**
 * Fills any missing or unknown preference with its default.
 *
 * Builds a fresh object rather than spreading the input, so a key this version
 * no longer knows about — `lastView`, which was written and validated for a
 * year without anything ever reading it — is simply dropped. Older exports
 * stay importable either way.
 */
export function normalizeSettings(
  value: Partial<PalaceSettings> | null | undefined,
): PalaceSettings {
  return {
    theme: isTheme(value?.theme) ? value.theme : DEFAULT_SETTINGS.theme,
    accent: isAccent(value?.accent) ? value.accent : DEFAULT_SETTINGS.accent,
    textSize: isTextSize(value?.textSize)
      ? value.textSize
      : DEFAULT_SETTINGS.textSize,
    reduceMotion:
      typeof value?.reduceMotion === "boolean"
        ? value.reduceMotion
        : DEFAULT_SETTINGS.reduceMotion,
  };
}
