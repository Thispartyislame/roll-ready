# Roll Ready — handoff notes

Local-first Electron app for tabletop GMs (5E compatible, SRD 5.2). Phases 1 and 2 are
complete and were tested end to end on Linux. Remaining: smoke-test on Windows and macOS (see the
end of this file). The Phase 2 spec is in `docs/phase2-build-prompt.md`.

**Before any UI work, read `PRODUCT.md` and `DESIGN.md`** (who the app is for, how it should feel,
the visual rules). Where they conflict with this file, this file wins.

## Stack and conventions (do not re-choose)

- Electron + `node:sqlite` (built into Electron's Node; no native modules) + Preact/htm vendored at
  `renderer/vendor/htm-preact.js`. No bundler, no build step. `npm install && npm start`.
- `main.js` (windows, IPC) · `preload.js` (GM window: `dm.call(method, ...args)`) ·
  `preload-player.js` (player window: read-only public state) · `src/schema.js` (append-only
  migrations) · `src/db.js` (entity registry `ENT`, load/save/remove, seeding).
- Renderer keeps everything in memory in `S` (`renderer/js/lib.js`); `edit(type, obj, patch)`
  autosaves after 300 ms; `create`, `del`, `go(screen, id)`, `toast`, `setKv`.
- UI copy says "GM", never "DM"; no D&D / Wizards branding anywhere in the UI. The CC-BY
  attribution text in Settings → About must stay verbatim.
- Built-in rules data is SRD 5.2 only (`data/srd.json`, built by `tools/build-srd.py`).
  Generator content in `data/generators.json` is original and must stay original.
- Known pitfall already fixed once: Preact effects run after first paint, so `useStore()` catches
  up if the store changed before it subscribed. Keep that.

## Phase 2: what was built

- Schema v2 + `db.js`: party, thresholds, timers, generator tables, encounter lines with custom
  name / HP override, roll-log links. Upgrades a Phase 1 database in place.
- `main.js`: player window (send to display, remembered bounds, F11/Esc, theme) relaying only the
  sanitized `publicState()` from `combat.js`. `renderer/player.html` + `js/player.js` + `player.css`.
- `dice.js` (parser, quick roll, history), `timers.js` (seconds / rounds), `combat.js`, `tracker.js`
  (keys, reminder banners, end-combat dialog, pins), `monsters.js`, `world.js` (encounter builder,
  party), `lookup.js` (`EntryView`, pins, SRD-gap → homebrew).
- `generators.js`: roll-table engine and Generators screen. `npcgen.js`: Emergency NPC overlay;
  `generateNpc()` returns a plain object of named fields. Emergency tables are the `enpc_*` keys
  in `data/generators.json`; filters are discovered by key prefix.
- **Soundboard** (added after Phase 2, schema v3): `soundboard.js` (buttons, playback, editor),
  `board.html` + `js/board.js` + `preload-board.js` (always-on-top pop-out; a remote that reports
  presses, the GM window does the playing). Media is copied to `roll-ready-media/` beside the
  database and served through the `rrmedia:` scheme; unused files are swept at startup.
- **Scenes, pictures, recording, backup** (schema v4): soundboard buttons have a `channel`
  (effect / music / scene), `fade`, and for scenes a `members` list; two master volumes live in kv
  `sbVolume`. Pictures attached to NPCs, locations and monsters are kv `img:<type>:<id>` (so SRD
  monsters work) and are shown with `reveal()` in `soundboard.js`. `recording.js` records the
  microphone to `roll-ready-recordings/` in chunks via `recStart/recAppend/recStop`. `src/zip.js`
  is a dependency-free ZIP writer/reader; `backupSave` / `backupRestore` in `main.js` pack and
  unpack the database snapshot plus both folders, and restore reopens the store and reloads the page.
- `tools.js`: stopwatch, command palette with actions, shortcut overlay (`?`), Settings with the
  editable thresholds grid. `app.js`: nav, header, global hotkeys.
- **Licensing finding:** the "XP Budget per Character" table IS in SRD 5.2 (Gameplay Toolbox →
  Combat Encounters), per the markdown conversion of the SRD used for the bundled data and
  corroborated by SRD mirrors; not checked against the official PDF. Shipped as editable defaults.

## Demo campaign

`data/demo/demo.json` (plus its sounds and map in the same folder) describes "Demo: The Saltwind
Coast"; `renderer/js/demo.js` builds it through the normal `create()` calls, as a new campaign next
to the GM's own (never over them). `demoData` / `demoMedia` in `main.js` read the JSON and copy a
bundled file into `roll-ready-media/`. When the schema or a feature changes, update the demo too.
All its content, sounds and the map are original. Its sounds are MP3, which every iPad plays (older
iPads can't play Ogg/Opus). Deleting the demo campaign leaves no files behind:
the startup sweep drops pictures whose NPC, location or monster no longer exists.

## Campaign files, dice pop-out, launchers

- `renderer/js/demo.js` `buildCampaign(d, { media })` builds any campaign file (the demo's JSON
  format) as a new campaign; `importCampaign()` reads one through `campaignFileOpen` in `main.js`
  (a file dialog; only the parsed JSON reaches the page). Every field is coerced and unresolved refs
  dropped, since the file comes from outside. Imports carry no media. When the format changes,
  keep the demo and imports working (test: scratchpad `t10.js`).
- **Sheetkeeper link** (schema v5): Sheetkeeper is Steve's separate character sheet app for players; the two stay
  separate and share a file. `partyfile.js` loads a party file (`docs/party-files.md`, sample beside it) into the
  Party screen: matched by `sheet_id`, then name; never removes anyone; Undo. The format is a contract with the other
  app, so changing it needs a matching change there.
- The dice roller can pop out: `renderer/dice.html` + `js/dicewin.js` + `preload-dice.js` (a remote,
  like the soundboard board: it asks the GM window to roll; `DiceSync` / `onDiceEvent` in `dice.js`).
  `DicePanel` in `dice.js` is shared by the in-app panel and the pop-out.
- App icon: `build/icon.png` / `build/icon.ico`. `Make desktop shortcut.vbs` (Windows) and
  `Make desktop shortcut (Mac).command` make a desktop launcher for a source checkout; the Windows
  installer (NSIS, assisted) makes desktop and Start menu shortcuts. New preload files must be added
  to `build.files` in `package.json`.

## Web version (iPad / iPhone)

A PWA built from the same renderer, published to GitHub Pages (`.github/workflows/web.yml`, on push
to `main`; Pages source must be "GitHub Actions"). `tools/build-web.js [outdir]` (`npm run
build:web`, default `dist-web/`) copies the renderer and data, adds `web/*` as `js/web/`, wraps
`src/schema.js` + `src/db.js` unchanged into `js/web/store.js`, writes `index.html` (web CSP),
`player.html` and `sw.js` (cache list + version hash). The build never deletes files.

- iOS: the audio session is `playback` (ignores the silent switch) except while recording
  (`play-and-record`, set in `recording.js`). Player-view clips get their volume through the GM
  page's AudioContext (`clipAudio`), since iOS ignores a video's `volume`.
- Recording chunks are stored one per key in the `chunks` store and joined on stop (or at the next
  start-up if the app died mid-recording). A restore runs in one IndexedDB transaction and keeps the
  previous data as a zip under `files/before-restore` (Settings → Your data).
- `web/platform.js` stands in for `main.js` + `preload.js`: it defines `window.dm` (with
  `web: true`) over the same method names. SQLite is sql.js (WASM, pinned devDependency 1.13.0)
  through the `DatabaseSync` shim in `web/env.js`; the database bytes, media and recordings live in
  IndexedDB (`web/idb.js`). Saves are debounced and flushed when the page is hidden.
  `sql.js export()` reopens the db, so `PRAGMA foreign_keys` is re-run after it.
- Backups are the same ZIP as the desktop's (`web/zip.js` reads deflate via DecompressionStream),
  so a backup moves data both ways. One tab at a time (Web Locks).
- The player view is a full-screen layer holding `player.html` in an iframe; `web/player-shim.js`
  gives it `window.table` over postMessage. Same rule: only publicState and playerMedia reach it.
- In the renderer, `WEB` from `lib.js` hides pop-outs and changes wording; `mediaUrl()` gives a
  blob: URL on web. Pickers must open inside the user's tap (iOS), so `platform.js` calls them
  without awaiting anything first.
- Responsive CSS at the end of `styles.css`: ≤999px nav becomes a drawer (☰), ≤640px phone layout
  (one pane at a time via `.two.picked` + Back button, two-line tracker rows, bottom sheets).
  The desktop window is never under 1000px wide, so these never apply there.
- Tests: scratchpad `w3.js` (functional, emulated iPad, needs a web build served on :8765),
  `w5.js` (edits survive the app being hidden then killed), `w6.js` and `w7.js` (sweep regressions) and
  `w2.js` (phone walkthrough + screenshots). Only emulated Chromium was tested, not real Safari.

## User guide

`docs/USER-GUIDE.md` (screenshots in `docs/images/`, 1440×900, dark theme, demo campaign
"The Saltwind Coast") describes every feature for end users. Update it whenever UI wording,
shortcuts or behaviour change.

## Conventions worth keeping

- Overlays use the `.overlay` class; the tracker's single-key shortcuts are disabled while one is
  open, so any new modal should use it too.
- Focus for anything typed into immediately after a hotkey goes in a layout effect (see `Palette`).
- The player window sees only two things, both sent by the GM window: `publicState()` from
  `combat.js` (the tracker) and a picture or clip the GM fires from the soundboard (`playerMedia`).
  Nothing else may be sent to it.
- No `confirm()` for undoable actions: `del()` hides the entry and shows a toast with Undo (the row
  is removed from the file when the toast goes, on window blur, or on a campaign switch);
  `withUndo()` in `combat.js` does the same for tracker changes. Only things with no way back ask:
  deleting a campaign, deleting a recording file, and restoring a backup.
- Colours are tokens only (`renderer/styles.css`, `renderer/player.css`), defined for dark and
  `:root[data-theme="light"]`. `js/theme.js` sets `data-theme` before the app loads.
- Icons come from `renderer/js/icons.js` (`<Icon n="…" />`, one stroke set; no emoji as icons). Each kind
  of entry has a tone and a `<Badge>` (picture or initials); see DESIGN.md "Icons, kinds of entry, and depth".

## Still to do

- Smoke-test on Windows and macOS: launch, player view on a second display, full screen, installers.
- Confirm the XP budget table against the official SRD 5.2 PDF.
- Try the web version on a real iPad and iPhone in Safari (install, audio on silent, recording,
  the share sheet for backups).

## Multi-agent setup

`.claude/agents/` holds the sweep team: six area hunters (`bug-hunter-main`, `-data`, `-combat`,
`-ui`, `-media`, `-web`) and a skeptical `bug-verifier` that tries to refute each finding. They only read and
run things; fixes are made afterwards, outside the sweep. `.claude/workflows/bug-sweep.js` runs the
whole sweep (hunters in parallel, each hunter's list handed to the verifier); start it by asking for
"the bug-sweep workflow"; `args.hunters` (a list of agent names) narrows it to some areas and `args.focus` (text) tells
every hunter what to concentrate on. When a new file or area is added, give it to one hunter's role file.
The first sweep (36 confirmed bugs, all fixed) has a regression test: scratchpad `t12.js`.
The second sweep (web, UI, media and combat hunters: 28 confirmed, all fixed) has `w6.js`.
The third sweep (same hunters, iPad/iPhone focus: 25 confirmed, 23 distinct, all fixed) has `w7.js`.
