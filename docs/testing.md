# Testing

How changes are checked, and how to run the checks yourself.

- [Before you open a pull request](#before-you-open-a-pull-request)
- [Unit tests](#unit-tests)
- [Browser tests](#browser-tests)
- [Checks only a person can do](#checks-only-a-person-can-do)

## Before you open a pull request

Run these in order. CI runs the same ones, and a pull request cannot be merged
until they pass.

| Command                | What it checks                                       |
| ---------------------- | ---------------------------------------------------- |
| `npm run format:check` | Formatting; `npm run format` fixes it                |
| `npm run lint`         | Common mistakes, including the rules for React hooks |
| `npm run typecheck`    | Types                                                |
| `npm run test:run`     | Logic, storage and colour contrast                   |
| `npm run build:export` | The static site builds                               |
| `npm run check-bundle` | The first load is within its budget                  |
| `npm run test:e2e`     | Both builds, in a real browser                       |

If a test fails, fix the code. If you believe the test is wrong, say why in the
pull request instead of loosening it. The same goes for lint rules.

## Unit tests

`npm test` watches files while you work. `test/lib` mirrors `lib`, and
`test/components` covers the components with logic of their own.

Two of them guard rules rather than features. `contrast.test.ts` reads the
colours of every theme out of the stylesheet and measures them. `palette.test.ts` searches the
source for a mistake that makes a colour vanish without an error.

## Browser tests

The browsers are installed once, with `npx playwright install`.

`npm run test:e2e` builds the static site, then the server version, and tests
both. **The order matters.** Both builds write to `.next`, and the server tests
need the one that ran last. If about thirty tests fail with odd addresses, the
builds ran the wrong way round.

If something else is using port 3000 or 4173, the tests would quietly run
against that. Choose other ports:

```bash
PW_SERVER_PORT=3100 PW_EXPORT_PORT=4200 npx playwright test
```

In PowerShell, set them first:

```powershell
$env:PW_SERVER_PORT = 3100; $env:PW_EXPORT_PORT = 4200; npx playwright test
```

### Other browsers and phones

`npm run test:browsers` runs the same tests on the static site in four more
browsers. CI does this in a second job, beside the first.

| Project           | What it is                                      |
| ----------------- | ----------------------------------------------- |
| `server`          | The server build in Chromium                    |
| `export`          | The static site in Chromium                     |
| `firefox`         | The static site in Firefox                      |
| `webkit`          | The static site in WebKit, the engine of Safari |
| `iphone`, `pixel` | The static site on an emulated phone            |

To run one test file in one browser:

```bash
npx playwright test search --project=firefox
```

A few tests are left out where a browser cannot run them. The reason stands next
to each one in the code.

### Writing tests

Shared helpers are in `e2e/helpers.ts`. `scan()` runs the accessibility check
after entrance animations have finished, so that a half-faded text is not
reported as low contrast.

## Checks only a person can do

Emulation has the right browser engine, window size and touch events. It has no
on-screen keyboard, no address bar that slides away, and no screen reader. The
accessibility tests check names, roles, focus and announcements, not what is
actually spoken.

Go through these lists before a larger release, or after a change to layout,
dialogs or dragging.

### On a phone

In Safari on an iPhone and in Chrome on Android:

1. Tap every kind of field. The page does not zoom, and the keyboard does not
   cover the buttons of a dialog.
2. Open a room with a long name, upright and sideways. The name and all three
   buttons are visible and can be tapped.
3. Turn the phone inside a room, and scroll until the address bar slides away.
   Nothing is cut off.
4. Move a card, and draw a connection from its dot.
5. Choose **Arrange**. Swiping scrolls the plan; holding a room and dragging
   moves it.
6. Open the site sideways in a private window. The welcome can be scrolled to
   its first line, and no update is offered.
7. Add the app to the Home Screen, turn on flight mode, and open the app, a room
   and the graph.

### With a screen reader

With VoiceOver, with NVDA in Firefox, and with TalkBack:

1. Move through each page by headings. There is one main heading, and no level
   is skipped.
2. Enter a room. Its name and the number of objects are spoken once.
3. Open and close a menu, the editor, the search and the shortcuts. The name is
   spoken, focus stays inside, and it returns to where it was.
4. Change a title. "Saved" is spoken.
5. Move a card with the arrow keys. In NVDA, switch to focus mode first.
6. Connect two cards with `L` and `Enter`, and cancel with `Esc`. Each step is
   spoken.
7. Choose **Arrange** and move a room with the arrow keys. Its new place is
   spoken, and so is a move that is not possible.
8. Search the library. The number of results is spoken.
