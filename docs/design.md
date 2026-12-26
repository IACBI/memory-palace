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
what matters is warm, because it is lit. This is why the dark theme is graphite
and not blue: a blue ground with a blue accent reads as a colour scheme, not as
an unlit room.

There are two themes. **Palace** is the room by lamplight. **Parchment** is the
same room with the shutters open, on warm plaster. It has its own colours; it is
not an inverted Palace.

## Colour

Every colour is a custom property in `app/globals.css`, declared for both
themes. `test/lib/contrast.test.ts` reads those declarations and fails if text
does not have enough contrast.

|         | Palace    | Parchment |
| ------- | --------- | --------- |
| Ground  | `#0f0f11` | `#f1ece3` |
| Surface | `#17171a` | `#faf6ef` |
| Text    | `#eeeae4` | `#1a1815` |
| Accent  | `#f0b775` | `#8a4f16` |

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
`--palette-*` do and are declared twice, shadows included. Sizes, radii, layers
and timings do not, and are declared once.

## Type

Titles are set in Syne, everything else in Instrument Sans. Both are hosted with
the app. Syne is wide and tiring in small sizes, so keep it for titles, the name
of the app and large numbers.

Give numbers that line up in a column the `tabular` class, so that they do not
shift as they change.

## Motion

Use `transition-quiet` for hover and focus, and `transition-lift` for things
that rise. The timing of the whole interface is then set in one place. Screens
enter with `page-enter`, and short lists with `arrive-item`.

`arrive-item` delays each item by its index, `--i`. Cap the index where you set
it: a long list otherwise keeps arriving for seconds, and the accessibility
tests wait for it.

When the user prefers less motion, in the system or in Settings, movement is
removed and changes of colour and opacity stay.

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
