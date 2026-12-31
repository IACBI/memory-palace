# Architecture

How Memory Palace is put together, and why. Read this before changing how the
app stores data, renders or updates itself.

Author: 𝓐.𝓒.𝓑

- [Overview](#overview)
- [Two builds](#two-builds)
- [Rendering](#rendering)
- [State and saving](#state-and-saving)
- [Several tabs](#several-tabs)
- [Offline and updates](#offline-and-updates)
- [Security](#security)
- [Performance](#performance)

## Overview

Memory Palace runs entirely in the browser. The whole palace is one JSON
document in `localStorage`; there is no server to talk to, no account and no
telemetry. Most of the decisions below follow from that.

```
app/          routes: a server-rendered page around a client body
components/   shared primitives (ui), features, the shell, providers
lib/          types, store, storage, search, geometry, other pure logic
public/       the service worker and static files
e2e/          Playwright specs
test/         Vitest unit and component tests
```

The path of a change is short:

```
component  →  action in lib/store.ts  →  lib/persistence.ts  →  lib/storage/
              (records an undo step)     (waits 300 ms)         (writes the document)
```

## Two builds

The same source produces two builds, and every change has to work in both.

|                  | Server build    | Static export                     |
| ---------------- | --------------- | --------------------------------- |
| Command          | `npm run build` | `npm run build:export`            |
| Used for         | Self-hosting    | The live demo on GitHub Pages     |
| Address          | `/`             | `/memory-palace/`                 |
| Trailing slashes | No              | Yes                               |
| Security policy  | HTTP headers    | A `<meta>` tag, which can do less |

The server build only serves pages and headers. It never receives a palace.

Two mistakes only show up in the export. A root-relative URL written by hand
misses the base path and returns a 404; Next adds it only to the URLs it
generates. And anything configured through `headers()` is silently ignored.

## Rendering

**Pages are server-rendered, interaction is not.** Each route in `app/` is a
Server Component that renders the heading and metadata, with a client component
such as `PalaceBody` for the rest. `AppShell` is a Server Component too. The HTML therefore contains the real navigation and heading before any JavaScript runs. A room is the exception: its name is known only in the browser.

**Client bodies show a skeleton until the palace has been read.** It comes from
`localStorage`, so it is never available on the server. `useHydrated()` says
when it is.

**A room's address is a query string,** `/room?r=<id>`. Rooms are created by the
user, so a static export could not generate a page for each. One prerendered
page serves them all and reads the id in the browser.

**The palace, a room and the graph fill the window.** They are wrapped in
`CanvasStage`. The palace and the graph let their titles and controls float over
the canvas. A room has its header above it, so that no card can cover the name
or the buttons on a small screen. The height of the top bar is written once, as
`--shell-header`; the stages subtract it. The floor plan also has to clear its
own title, so it reads that title's measured height from `--plan-header`.
Heights use `svh`, because on a phone `100vh` reaches behind the browser's own
bar.

**Full screen is an attribute,** `data-immersive` on the document element. CSS
hides the shell and sets `--shell-header` to zero, so `AppShell` does not need
to become a client component to react to it.

## State and saving

`lib/store.ts` holds the document and the interface state in one Zustand store.
Every action that changes the document goes through `withHistory`, which is what
makes it undoable. An action that skips it is a change the user cannot take
back.

**Undo** keeps the last 50 versions of the document. They share every part that
did not change, so this costs little. Edits to the same thing within 800 ms
count as one step. Preferences such as the theme are left alone unless the step
itself replaced them, as an import does.

**Saving** happens 300 ms after the last change, and at once when the page is
hidden. It listens for `pagehide` and `visibilitychange`, not `beforeunload`,
which mobile browsers do not reliably send. A text field in the editor waits for
a pause before it reaches the store, but never more than three seconds.

**Loading** never throws away what it can read:

1. A valid document opens as it is.
2. In a damaged one, `salvagePalaceData` keeps each record it can read and
   reports the rest. The original is copied aside first. If there is no room for
   the copy, the app stops and asks instead.
3. Something that is not a palace at all opens the recovery screen. It is never
   treated as an empty palace, because the next save would then destroy it.

Copies are stored under `memory-palace-data:v1:backup`, numbered, and listed in
Settings. An import is repaired in the same way, without a copy, because it can be undone.

**Stored names are permanent.** Room colours (`brass`, `oxblood`, `forest`,
`ink`, `plum`, `umber`) and accents (`brass`, `copper`, `sage`, `slate`) are
saved in every palace. The colour behind a name may change; the name may not.

`StorageAdapter` in `lib/storage/adapter.ts` is the only thing the store knows
about storage, so another backend can replace `localStorage` behind it. Kept copies, downloads and display preferences still use `localStorage` directly.

## Several tabs

Each save writes the whole document, so a tab with an old copy could erase what
another tab had added. Two mechanisms prevent this:

- **A save checks first.** The adapter remembers the exact text it last read or
  wrote. If storage holds anything else, the save is refused. This also protects
  against tabs the browser had frozen, which receive no events.
- **An idle tab follows.** It listens for `storage` events and shows the newer
  document.

In both cases the tab takes the stored version and clears its undo history. The
older steps predate the other tab's work, and going back to one would erase it.
Text being typed in an open editor stays and is applied on top. If this tab had
changes of its own that the new version lacks, a message offers them back.

If the stored version cannot be read, the tab stops saving and asks what to do.
Until someone decides, nothing is written over it, and the tab's own version is
set aside as a copy.

Versions are never merged. One person cannot edit in two places at the same
moment, and a wrong merge is harder to notice than a question.

### Tabs of older builds

Builds up to August 2026 save without checking, and a tab of one can stay open
for weeks. The first service worker of a newer build therefore takes over at
once and reloads every tab that does not say it checks (`lib/outdated-tabs.ts`,
`public/sw.js`).

A reload makes the old code save one last time. So that this cannot erase
anything, a new tab waits before it reads the palace if an older worker is
installed or old tabs are being reloaded. It gives up after ten seconds if the
takeover has not begun, and after thirty in total if the reloads do not finish.

While the reloads run, the worker keeps an empty cache as a sign to new tabs. Its
name has to be the same in both files.

The reload has a price, paid once: whatever an old tab held only in memory is
gone. That is a half-filled dialog, its undo history, a change it could not save
because storage was full, and a version it was still offering back. The old
offline copy goes too, so on a slow line the app cannot open offline for the few
seconds until the new one is stored.

An old tab can still overwrite newer work if:

- the takeover or the reloads outlast that wait;
- the browser has no service worker, or refuses to reload the tab;
- the site is rolled back to an old build;
- both tabs write within the same few milliseconds.

The up-to-date tab then notices the loss and offers its version back.

The `safe-` prefix in the worker's address and in the cache names is how a newer
build recognises an older one. Do not remove it.

## Offline and updates

`public/sw.js` is written by hand. A caching mistake on a static host can leave
users on an old version with no way out, so the policy has to be something a
person can read in full.

- **One cache per build.** The page registers `/sw.js?v=safe-<build id>`, so a new
  build installs a new worker with its own cache.
- **Installation is quick.** Only the start page is cached at first. When the
  page is idle it asks the worker to store the rest, including the parts loaded
  on demand. Doing this during `activate` would hold up every navigation.
- **Documents come from the network when there is one,** and from the cache
  otherwise. Files with a hash in their name come from the cache at once and are
  refreshed in the background.
- **A page load ignores the query string** when it falls back to the cache, so
  one stored room page answers for every room. Data requests must not do this:
  for them the query is the whole difference.
- **An update waits for consent.** The app offers to reload; other open tabs are
  told, not reloaded, since one of them may hold a half-filled form. The one
  exception is described under
  [Tabs of older builds](#tabs-of-older-builds).
- **Page loads skip the browser's own cache.** GitHub Pages allows it to keep a
  page for ten minutes, which would bring an old build back after a release.

## Security

Text the user writes is never rendered as HTML, and links are limited to safe
schemes both when they are stored and when they are shown (`lib/storage/url.ts`).

The content security policy is defined once, in `lib/security-headers.ts`. How
much of it applies depends on the build:

|                      | Server build | Static export |
| -------------------- | ------------ | ------------- |
| Content policy       | Yes          | Yes           |
| Clickjacking defence | Yes          | No            |
| Other headers        | Yes          | No            |

**The live demo has two limits** that come from GitHub Pages:

- Another site can put it in a frame, because a `<meta>` tag cannot forbid it.
- It shares its origin with every other project under `iacbi.github.io`, and
  those can read its storage. A custom domain would solve this.

The policy allows inline scripts. Next writes its page data in them, and the
theme has to be set before the first paint. Nonces would avoid that, but they
need a server to render each request.

## Performance

**The start page has a budget,** 235,000 bytes of compressed JavaScript, checked
by `npm run check-bundle`. If a change needs more, raise the number in
`bundle-budget.json` and say in the same commit what grew.

**Code that most visits never use is loaded on demand.** The command palette, the object
editor and the shortcuts dialog arrive after the page, and so does the graph,
which keeps `d3-force` out of the other screens. The listeners for `Ctrl` + `K`
and `?` stay in the main bundle, so the first key press always works. All of
these go through `components/shell/lazy-chunks.ts`; a second `import()` elsewhere
would produce a second copy, and the offline cache would miss it.

**The graph renders on every animation frame** while it settles. Anything it
reads during a render has to be constant time. Its layout runs again only when
the structure changes (`lib/graph-key.ts`), not when an object is renamed or the
window is resized. For the latter, `fitToView` has to keep a stable identity,
because the layout depends on it.

The layout is worked out in short slices, so that the page keeps answering while
a thousand objects find their place. The nodes and links are in `GraphScene`,
which knows nothing about the view. Moving around and zooming therefore change
one attribute instead of drawing everything again; keep it that way when you add
something to a node.

**Icons are listed one by one** in `lib/icon-set.ts`. Importing the full set
would add about 150 KB to every page.
