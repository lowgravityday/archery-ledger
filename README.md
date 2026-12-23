# Archery Ledger

An archery pattern book. Photograph each end, however many arrows you shoot, and it shows
how far each arrow landed from the nearest bullseye. Patterns are shown
per end, per session, and across every session as a heat map, with flags
marking when you moved your sight pins.

It's a Progressive Web App: plain HTML, CSS and JavaScript modules with no build step.

## Run it on this Mac

```bash
python3 tools/serve.py 8420
```

Then open http://localhost:8420. The tests are at http://localhost:8420/tests/.
(`tools/serve.py` is a plain file server that tells the browser not to cache,
so edits show up on reload. The offline service worker is skipped on localhost.)

## Put it on an iPhone

The same way as the Bullseye Club: push it to a GitHub repo with Pages
turned on, open the Pages address in Safari, tap Share → Add to Home Screen.
After the first visit it works offline. When you push changes, bump
`VERSION` in `sw.js`.

## Using it

1. **Targets:** pick a layout (five-spot with four corners + center, NFAA
   5-spot, four corners, single face, Vegas 3-spot, vertical 3-spot) and
   enter its real size. Also set how many arrows of an end go at each spot
   (five-spot: one per corner, two in the center).
2. **Begin a session**, then for each end: **Photograph an end**.
3. **Line up the paper:** drag the four gold pins onto the paper's corners
   (or the four corner spot centers). Roughly is fine: the app then finds the
   printed spots and tightens the alignment itself.
4. **Mark the arrows:** with *Auto-suggest* on (Settings), the arrows it found
   appear dashed for you to check. Tap to add, drag to fix, tap an arrow to
   **call it a flyer**.
   Each end is saved automatically as you mark it, and **↶ Undo** takes back
   the last change.
5. **⚑ Set pins** marks a sight adjustment at that moment. Flags show on the
   session list and trend charts; Patterns can filter to "since set pins".

## Staying up to date

The app works offline (`sw.js` keeps a copy of every file), but always asks
the server first when online. Each time the app is opened or brought back
it checks for a new version and reloads to it, waiting if you're lining up
a photo or marking an end. Settings shows the version you're running. Bump
`VERSION` in `sw.js` (and `APP_VERSION` in `js/app.js`) with every release.

## Looks

Settings → **Look** switches between four themes; everything else stays the same.

- **Sherwood** (default): old forest and gilded parchment, in plain archery language.
- **Glass**: bright, clean and modern, with frosted bars and big bold numbers.
- **Night Ops**: dark heads-up display, cyan readouts, scope-style plots, wireframe target.
- **Treestand**: woodland camo, olive canvas cards, blaze orange, stenciled type.

Each theme is a stylesheet (`css/glass.css`, `css/nightops.css`, `css/treestand.css`) applied
by `<body data-theme>`, plus its chart colors in `THEMES` in `js/plots.js` and
its wording in `COPY` in `js/app.js`. Until a look is picked, the app shows
the default (`themeChosen` in settings). `tools/make_camo.py` redraws `css/camo.svg`.

## How it's built

- `js/targets.js`: the target layouts, their sizes and ring colors. All
  measurements are inches internally; centimeters are converted for display.
- `js/geometry.js`: the homography (perspective) maths and the warp that
  turns an angled photo into a flat, square-on picture of the paper.
- `js/photo.js`: loading photos, flattening, and `flattenTight`, which
  re-aligns on the corner spots it finds so imprecise pins don't matter.
- `js/detect.js`: auto-suggest. Finds each spot's true center from how
  even its rings are, models the expected color at each distance from the
  center, and picks out small patches that match no nearby ring (nocks,
  shafts, holes). Holes from earlier ends in the session count for less.
- `js/assign.js`: picks the bullseye each arrow is measured from: the nearest one.
- `js/stats.js`: misses, group center ("bias"), group size, clock directions.
- `js/stage.js`: the pinch-zoom, drag and tap canvas, with a magnifier.
- `js/plots.js`: arrow marks, pattern plots, heat map and trend charts.
- `js/store.js`: IndexedDB. Sessions (with their ends and arrows), pin
  marks, targets, settings and photos. Each end keeps its flattened photo and
  a smaller copy of the original so it can be re-aligned later.
- `js/app.js`: the screens and everything that wires them together.
- `tests/`: unit tests plus auto-suggest runs on synthetic angled photos
  (`tests/fake.js`). `tests/seed.js` fills a *test* browser with made-up
  sessions for previewing screens. It erases what's there first, so never
  run it against the copy you use for real.
- `tools/make_icons.swift`: redraws the home-screen icons from the shield in `js/app.js`.

## Stats

- **Miss:** distance from the arrow to the nearest bullseye. Flyers are left out.
- **Group sits:** the average of the misses as arrows (direction and size):
  where the group is centered relative to the aim point. Steady, sizeable
  "sits" numbers are what a sight adjustment fixes.
- **Group size:** the average distance of the arrows from the group's own
  center. That's your consistency, which no sight can fix.
- Flyers are shown but left out of all three.
