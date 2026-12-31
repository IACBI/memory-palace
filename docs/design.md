# Design

The visual language of Memory Palace and the parts it is built from. Read this
before adding a component or a colour.

- [The idea](#the-idea)
- [Colour](#colour)
- [Type](#type)
- [Motion](#motion)
- [The threshold](#the-threshold)
- [Shared components](#shared-components)
- [Accessibility](#accessibility)

## The idea

The interface is a room with one light in it. The ground is cool and neutral;
what matters stands out, because it is lit.

There are six themes, three for the evening and three for the day. Each is the
same room in another light:

- **Palace**: graphite, by lamplight. The one the app opens in.
- **Observatory**: night blue, by moonlight.
- **Grove**: deep green, under leaves.
- **Parchment**: warm plaster, with the shutters open.
- **Porcelain**: cool white, with cobalt.
- **Blossom**: pale rose, with dark berry.

None is an inversion or a tint of another. Grounds stay close to neutral and
only the accent is saturated, so that a long evening of reading is easy on the
eyes and the colours of the rooms still belong to the rooms.

**Auto** follows the system between Palace and Parchment.

## Colour

Every colour is a custom property in `app/globals.css`, declared for every
theme. `test/lib/contrast.test.ts` reads those declarations and fails if text
does not have enough contrast.

|             | Ground    | Surface   | Text      | Accent    |
| ----------- | --------- | --------- | --------- | --------- |
| Palace      | `#0f0f11` | `#17171a` | `#eeeae4` | `#f0b775` |
| Observatory | `#0e131c` | `#151b27` | `#e4e9f1` | `#a8c1ee` |
| Grove       | `#0e1310` | `#151c18` | `#e7ebe3` | `#bccf90` |
| Parchment   | `#f1ece3` | `#faf6ef` | `#1a1815` | `#8a4f16` |
| Porcelain   | `#ecf0f4` | `#f8fafc` | `#17202b` | `#2a5594` |
| Blossom     | `#f3eae8` | `#fbf5f3` | `#251a1c` | `#8a3352` |

The first accent in Settings is the theme's own. The other three, copper, sage
and slate, have one value for the dark themes and one for the light ones.

### Adding a theme

1. Add its key to `THEME_KEYS` in `lib/types.ts`. It is saved with a palace, so
   it cannot be renamed later.
2. Declare every `--palace-*` and `--palette-*` token for it in
   `app/globals.css`, along with `color-scheme`. A light theme also joins the
   lists of selectors for the light accents.
3. Give it a name and a line of description in `THEME_META`, and its four main
   colours in `THEME_PAINT`, both in `lib/settings.ts`.

The contrast test picks it up from there. It also reports a token you left out,
and a colour in `THEME_PAINT` that differs from the stylesheet.

### Two rules

Room colours come from `lib/palette.ts`, which returns finished CSS values:

```ts
paletteTint("brass", "chip");
// color-mix(in srgb, var(--palette-brass) 14%, transparent)
```

**Never add characters to one of these values.** Something like `${color}22` is
invalid CSS, and the browser shows nothing instead of reporting an error. A test
looks for the pattern across the source.

**Never give a colour the name of a text size** (`xs`, `sm`, `base`, `lg`).
Tailwind builds `text-*` classes from both, and the colour silently wins.

The prefix of a token says whether it depends on the theme. `--palace-*` and
`--palette-*` do, and are declared once per theme, shadows included. Sizes,
radii, layers and timings do not, and are declared once.

## Type

Titles are set in Syne, everything else in Instrument Sans. Both are hosted with
the app. Syne is wide and tiring in small sizes, so keep it for titles, the name
of the app and large numbers. The smallest step, `2xs`,
is 12 pixels at the medium text size; do not go below it.

Give numbers that line up in a column the `tabular` class, so that they do not
shift as they change.

## Motion

Use `transition-quiet` for hover and focus, and `transition-lift` for things
that rise. The timing of the whole interface is then set in one place. Screens
enter with `page-enter`, and short lists with `arrive-item`. Things that have a
place, such as the cards of a room, use `appear-item`: they fade in where they
are, because sliding would say that they had moved.

Both delay each item by its index, `--i`. Cap the index where you set it: a long
list otherwise keeps arriving for seconds, and the accessibility tests wait for
it.

**What opens also closes.** Put `LeaveMotion` directly inside a surface that is
mounted while it is open, and it plays its way out. What you see leaving is a
copy that cannot be clicked, focused or read aloud. The real surface is gone at
once, so nothing has to wait for the animation.

**Nothing repeats quickly.** Two things loop: the light that passes over the
name of the app every 18 seconds, and the slow breath of a placeholder while
something loads. Both only change opacity and position, which costs the browser
next to nothing.

When the user prefers less motion, in the system or in Settings, movement is
removed, both loops stop, and changes of colour and opacity stay.

## The threshold

A room drawn as a doorway is the one memorable thing in the interface. At rest
it shows a thin edge of the room's colour. When you approach it, the edge grows
and light falls across the room.

It is the `threshold` class, coloured by `thresholdVars()`. The dashboard and
the floor plan both use it. The light is drawn with pseudo-elements behind the
content, so it cannot catch a click or be read aloud.

Keep everything around it quiet. A second effect of the same weight would make
neither of them special.

## Shared components

Look in `components/ui/` before you build something new.

| Component       | Use it for                                                          |
| --------------- | ------------------------------------------------------------------- |
| `Button`        | Any action with a text label                                        |
| `IconButton`    | An action shown as an icon; it always has a name and a large target |
| `Card`          | A raised surface                                                    |
| `Menu`          | A button that opens a list of actions                               |
| `Dialog`        | A form, a question or reference text shown over the page            |
| `ConfirmDialog` | A yes-or-no question about something that will be lost              |
| `EmptyState`    | A screen or list with nothing in it yet                             |

`Menu` and `Dialog` already handle focus, `Esc` and clicks outside. A new layer
has to close through `lib/overlay-stack.ts`, which gives `Esc` to the topmost
one only. A separate key listener would close two things at once.

Join class names with `cn` from `lib/cn.ts`: the component's own classes first,
the caller's last.

Layers are ordered with the `--z-*` tokens, from `raised` to `toast`. Do not
write a number.

## Accessibility

- Every control has a visible or spoken name.
- New controls need a target of at least 44 pixels, which `Button` and `IconButton` already have. Some older, denser controls are still 36.
- Everything a pointer can do, the keyboard can do as well.
- Focus moves into a dialog when it opens, and back to where it was when it
  closes.
- Progress that only the eye would notice, such as drawing a connection or moving through the graph, is announced.
- Colour is never the only sign of anything.

How these are checked is described in [Testing](testing.md).
