<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

## Memory Palace

A local-first spatial notebook. There is no server, no account and no network
call: a user's whole palace lives in their browser.

These are the rules that get broken by someone who has not read the longer
documents. Read those before a change in their area:

- [`docs/architecture.md`](docs/architecture.md): builds, rendering, saving,
  tabs, offline, security, performance
- [`docs/design.md`](docs/design.md): colour, type, motion, shared components
- [`docs/testing.md`](docs/testing.md): the gates and how to run them

### Two builds, always both

`npm run build` is the server build. `npm run build:export` is the static site
under `/memory-palace`, and it is what the live demo runs.

- `headers()` does nothing in the export. Its CSP travels in a `<meta>` tag.
- A root-relative URL written by hand returns 404 there. Next adds the base path
  to the URLs it generates, except the link tag of `app/icon.tsx`, which is why
  the root layout declares `metadata.icons`.
- Build the export first and the server second before running Playwright.
  `npm run test:e2e` does. In the other order about thirty tests fail with odd
  addresses.
- `npm run test:browsers` runs Firefox, WebKit and two emulated phones on the
  export. It is a second job in CI, and a deploy waits for it too.
- If port 3000 or 4173 is taken, the tests silently run against whatever holds
  it. Set `PW_SERVER_PORT` and `PW_EXPORT_PORT`.

### Server shell, client islands

- Routes and `AppShell` are Server Components. Interaction lives in
  `app/<route>/<Name>Body.tsx`, which shows a skeleton until the palace is read.
  `/room` uses `components/room/RoomView.tsx` instead, and is the only one with a `<Suspense>` boundary, for `useSearchParams()`.
- Every route shows a real, visible `h1`. All but `/room` have it in the HTML, with JavaScript off as well.
- Overlays and the graph load on demand through
  `components/shell/lazy-chunks.ts`. The listeners for Ctrl/Cmd+K and `?` stay
  in the always-loaded part of `Overlays.tsx`, or the first key press is lost.
  Split a new global overlay the same way.

### Canvas routes

- `/palace`, `/room` and `/graph` fill the window through `CanvasStage`. The
  first and last float their titles and controls over the canvas; a room has its
  header above it, so that cards cannot cover the buttons.
- `--shell-header` is the only place the height of the top bar is written. Do
  not type `4rem` or `h-16` for it. Use `svh`, never `vh`.
- Full screen is `data-immersive` on the document element. Only
  `lib/immersive.ts` writes it.

### Interface

- Use the primitives in `components/ui/`. A hand-made dropdown will miss
  something `Menu` already does.
- Escape goes through `lib/overlay-stack.ts`. A `window` keydown listener for it
  makes one press close two things.
- Hover and focus use `transition-quiet` or `transition-lift`, never a bare
  Tailwind duration.
- Join classes with `cn`. Fix an ordering problem at the call site; do not add a
  merge library.
- `.threshold` is the one bold element. Colour it with `thresholdVars()` and do
  not rebuild it with real elements: its light would catch clicks.
- Cap `--i` on `.arrive-item` and `.appear-item` where you set it.
- A surface that opens and closes gets `LeaveMotion` as a direct child. Do not
  keep it mounted to animate it: focus and Escape would wait for the animation.

### Colour and tokens

- `lib/palette.ts` returns finished CSS values. Never append to one:
  `` `${color}22` `` is invalid and renders transparent without an error.
- Never give a `--color-*` token the name of a `--text-*` step. The colour wins
  and nothing warns you.
- `--palace-*` and `--palette-*` tokens are declared in every theme, shadows
  included. Sizes, radii, layers and timings are declared once.
- Palette keys (`brass`, `oxblood`, `forest`, `ink`, `plum`, `umber`), accent
  keys (`brass`, `copper`, `sage`, `slate`) and theme keys are saved in every
  palace. Change the
  colour behind a key freely; never rename the key.

### Data

- Every change to the palace goes through `withHistory` in `lib/store.ts`, or it
  cannot be undone. `updateSettings` is the one deliberate exception.
- A room's position changes only through `placeRoom`, which refuses a taken spot.
- `lib/persistence.ts` flushes on `pagehide` and `visibilitychange`, never
  `beforeunload`. Removing that loses work on phones.
- `LocalStorageAdapter.save` refuses to write over a document this tab has not
  seen. That check is what keeps two tabs from erasing each other. Nothing else
  may write to `STORAGE_KEY`.
- Read the comments in `public/sw.js` before touching it. A mistake there leaves
  users on an old version with no way to tell.

### Gates

`format:check`, `lint`, `typecheck`, `test:run`, `build:export`, `check-bundle`,
`build`, `test:e2e`, in this order. CI runs them all, and nothing deploys until
they pass.

Do not weaken a test to make it pass, and do not suppress a lint rule. Fix the
code, or restructure it.
