# User guide

Everything you need to use Memory Palace day to day. If you have not opened it
yet, start with the [live demo](https://iacbi.github.io/memory-palace/) and
choose **Explore a sample palace**.

- [How a palace is organised](#how-a-palace-is-organised)
- [Rooms](#rooms)
- [Objects and connections](#objects-and-connections)
- [Finding things](#finding-things)
- [Keyboard](#keyboard)
- [Making it yours](#making-it-yours)
- [Your data](#your-data)
- [Using it offline](#using-it-offline)
- [When something goes wrong](#when-something-goes-wrong)

## How a palace is organised

A **palace** is a floor plan of **rooms**. A room holds **objects**: notes,
links, ideas and files. Any two objects can be joined by a **connection**, even
when they are in different rooms.

A file object remembers a file's name and what you wrote about it. The file
itself stays where it is on your computer.

The app opens on the **Dashboard**, which lists your recent rooms and objects.

## Rooms

Choose **Add room** on the Palace screen. A room has a name, a description, an
icon and a colour, and you can change all of them later: point at the room and open the menu that appears in its corner.

**To move or resize rooms,** choose **Arrange** on the Palace screen, or **Move
or resize** in a room's menu.

- Drag a room to move it, or its corner to resize it. On a touch screen, hold
  the room for a moment first.
- Or select a room and use the arrow keys to move it, `Shift` + arrow keys to
  resize it.
- Two rooms cannot share a spot. Let go over a taken one, and the room lands on
  the last free spot it passed.
- The plan grows downward when you need more space.

Choose **Done** or press `Esc` when you are finished. Each drag is one step to
undo.

Deleting a room deletes the objects inside it. If you did not mean to, press `Ctrl` + `Z`. Undo reaches back 50 steps and lasts until you close or reload the app.

## Objects and connections

**Add object** puts a new object in the room and opens the editor beside it.
What you type is saved as you go; there is no save button.

To arrange a room, drag its cards. To connect two objects, point at one and drag from the dot on its right edge to the other, or press `L` with a card focused and choose the second one. Select a line to remove it.

To connect objects in different rooms, or to give a connection a label, open an object and use **Connections** in the editor. The label is set when you make the connection; to change it, remove the connection and add it again.

**Quick add** on the dashboard puts a new object into any room without
leaving the page.

## Finding things

Press `Ctrl` + `K` anywhere to search. Words can come in any order, accents and capitals do not matter, and a title still turns up if you leave out a letter or two. The same box
opens screens and runs commands.

**Library** lists every object. Filter it by room, type or tag, and sort it by date, title or room. Pinned objects stay at the top.

**Graph** shows how everything connects. Point at an object, or reach it with the arrow keys, to bring its neighbours forward; select it to open it.

## Keyboard

Press `?` for the complete list. The ones worth learning first:

| Keys                                 | What they do                                     |
| ------------------------------------ | ------------------------------------------------ |
| `Ctrl` + `K`                         | Search, or run a command                         |
| `Ctrl` + `Z`, `Ctrl` + `Shift` + `Z` | Undo, redo                                       |
| `F`                                  | Fill the screen with the palace, a room or graph |
| Arrow keys                           | Move the focused object                          |
| `L`                                  | Connect the focused object to another            |
| `Esc`                                | Close whatever opened last                       |

On a Mac, use `⌘` in place of `Ctrl`.

## Making it yours

Under **Appearance** in Settings:

- **Theme** sets the colours. Palace, Observatory and Grove are dark; Parchment,
  Porcelain and Blossom are light. **Auto** switches between Palace and
  Parchment with your system.
- **Accent** changes the colour of buttons and highlights.
- **Text size** makes everything smaller or larger.
- **Reduce motion** turns movement off. If your system already asks for less
  motion, the app follows it.

## Your data

Your palace is stored in this browser, on this device. Nobody else can see it,
and nobody else can recover it either.

**Make a backup.** In Settings, **Export JSON** downloads the whole palace as
one file. Do this now and then, and always before you:

- clear your browser's site data, which deletes the palace;
- switch to another browser or device, which starts with an empty one;
- leave the app unused in Safari, which can delete a site's data after seven
  days of browsing without a visit to it. Apps on the Home Screen are exempt.

**Restore a backup.** In Settings, choose **Import JSON** and pick the file. The
app shows what the file contains and anything it had to repair, and asks before
it replaces your palace. You can undo an import.

**Using several tabs** is fine. A change in one tab appears in the others. If
two tabs change the palace at the same moment, the app shows the version that
was saved first and offers you the other one. It never merges them for you.

## Using it offline

After your first visit the app opens without a connection. Give it a few seconds
online the first time, so that every screen can be stored.

To open it in its own window in Chrome or Edge, choose **Install app** under Offline in Settings.

On an iPhone or iPad, use **Share**, then **Add to Home Screen**. The installed
app keeps its data apart from Safari, so it opens as if for the first time. To
take your palace with you, export it in Safari and import it in the app.

When a new version is ready, the app offers to reload. It does not update while
you are working. There is one exception: a tab left open since before the app
could protect newer work from older tabs is reloaded once, without asking.

## When something goes wrong

**"We couldn't open your palace."** The saved data could not be read. Choose
**Download saved data** first, so that nothing is lost, and then **Start
fresh**. A copy of the damaged data also stays in Settings.

**The app says it repaired something.** Part of your palace was unreadable, and
the rest was kept. The original is in Settings, under **Kept copies**, where you
can download or discard it.

**Changes are not being saved.** The message says why. If the browser's storage
is full, export a backup and then remove what you no longer need. If storage is
blocked, allow it for this site; private windows often block it or forget it.

**Your palace looks empty.** Check that you are in the same browser and profile
as before, at the same address. Each one has its own palace.

For anything else, [open an issue](https://github.com/IACBI/memory-palace/issues)
and say which browser you use.
