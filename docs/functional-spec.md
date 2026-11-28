# Auto Lines — functional specification

What the mod delivers, independent of how the current code is organized. This is
the contract a rewrite must meet: every feature, rule, message and edge case the
player can observe today, plus the integrity guarantees that keep the player's save
healthy. Architecture, file layout and naming are free.

Companion documents that a rewrite should **keep as-is**, because they hold knowledge
that is expensive to rediscover:

- [`game-internals.md`](game-internals.md) — the reverse-engineered store, route,
  track, crossover, train and UI internals this spec relies on.
- [`inspecting-the-game.md`](inspecting-the-game.md) — how to drive the live game
  over CDP to verify behavior.

Section 9 lists behaviors of the current build that look like defects or leftovers;
they are recorded so the rewrite decides on them consciously instead of copying them.

---

## 1. Product summary

Auto Lines is a mod for the game **Subway Builder** (Electron, tested on 1.4.x–1.6.0)
that automates building metro lines on the track the player has already laid:

1. **Extend** an existing line outward along its corridor, at both ends, in one click.
2. **Create a new line** from a group of connected stations that no line serves.
3. **Run the line**: give it trains, a time-of-day schedule and the rolling stock to
   operate it, for free.
4. Let the player **tune that service** city-wide and per line.
5. Keep the game's **line list sorted** by name.

Every line it touches must be a valid, closed, reversible route that survives a save
reload, with no orphaned trains, ghost routes or broken tracks left behind — the game
autosaves, so any broken intermediate state becomes permanent.

## 2. Glossary

| Term | Meaning |
|---|---|
| **Line / route** | A game route: a closed loop of platform nodes (`stNodes[0] === stNodes[last]`) describing the out-and-back run. |
| **Station** | A stop on the map; owns **two platforms** (`stNodeIds = [a, b]`), one per direction. |
| **Platform (stNode)** | One directional half of a station; the unit a route is made of. |
| **Terminus** | A line end. Laid with **one** platform, so the train reverses there. |
| **Through-station** | An intermediate stop. Laid with **both** platforms. |
| **Adjacent stations** | Two stations joined by track with no other station between them. |
| **Corridor** | An ordered run of adjacent stations with no branching inside it. |
| **Fork / bifurcation** | A station with more than one way onward; the player picks a branch. |
| **Orphan station** | A station no line serves (`routeIds` empty). |
| **Orphan group** | A connected set (≥ 2) of orphan stations, linked only through other orphans. |
| **Crossover** | A reversible diagonal track joining a terminus' two platform tracks, so a train can turn around. |
| **Cycle** | A line's round-trip time in seconds (`stComboTimings[last].departureTime`). |
| **Headway** | Minutes between trains in a demand period. |
| **Demand period** | Time-of-day tier: peak (high), midday (medium), off-peak (low), night (veryLow). |
| **Temp route** | A preview/fragment route (`tempParentId != null`); never a real line. |

## 3. Host integration (non-negotiable constraints)

- **Single-file bundle.** The game loads one plain script (`index.js`) next to a
  `manifest.json`. React is supplied by the host (`SubwayBuilderAPI.utils.React`) and
  must never be bundled.
- **Two handles.** The public API (`window.SubwayBuilderAPI`) is used for the window,
  notifications, map, train types, lifecycle hooks and route listing. All line, track
  and train work goes through the **internal store**
  (`window.__subwayBuilder_storeCallbacks__.getState()`), always read fresh (the game
  mutates it between awaits).
- **Graceful self-disable.** If the public API is missing, log
  `[AutoLines] SubwayBuilderAPI not found!` and stop. If the store handle is missing,
  log `[AutoLines] internal store not found — mod disabled.` and stop. If
  `addFloatingPanel` or React is unavailable, log
  `[AutoLines] api.ui.addFloatingPanel / React unavailable — mod disabled.`. No
  exception may escape mod initialization.
- **Logging.** Every console message is prefixed `[AutoLines]`. On success:
  `[AutoLines] mod loaded.`
- **Compatibility.** Manifest dependency `subway-builder: ">=1.4.0"`. Version-unstable
  internals (coordinate key format, crossover auto-placement, route-edit guard) must be
  detected or tolerated at runtime, never hardcoded to one game version.
- **Styling.** The game serves a pre-built Tailwind stylesheet; only classes the game
  itself uses exist. Geometry (sizes, offsets) must be inline styles. Colors use the
  game tokens (`bg-primary`, `text-muted-foreground`, `border-border`, …) so the panel
  matches the game theme.

## 4. Feature catalogue

### F1 — Panel shell

**F1.1 Toolbar entry.** A button in the game's top-right mods strip, icon
`Waypoints`, tooltip and window title **"Auto Lines"**, opens the panel.

**F1.2 Floating window, map stays usable.** The panel is a draggable, resizable
floating window (`api.ui.addFloatingPanel`, id `autolines`), default **500 × 700**,
minimum **320 × 380**. It must not block the map: the player pans and zooms with the
panel open. (`addToolbarPanel` is forbidden — its full-screen backdrop swallows map
input.) The game persists position and size itself.

**F1.3 Survives city load.** The game wipes the top bar while loading a city, so the
panel is re-registered on `onGameInit`, `onCityLoad` and `onMapReady`, unregistering
first so there is always exactly one button. A hook that throws while being installed
is logged as a warning, not swallowed.

**F1.4 Always reachable.** A saved position that would put the window partly
off-screen (window resized, stray drag) is clamped back inside the viewport with an
8 px margin — both in the persisted geometry (`localStorage["floating-panel-autolines"]`,
at startup and on each lifecycle hook) and on the live element when the panel opens,
before first paint. An on-screen window is never moved.

**F1.5 Layout.** Top: four tabs — **Extend**, **New line**, **Per line**,
**Settings** — and a **↻ Reload options** button. Middle: the tab content, scrolling.
Bottom, separated by a rule: a one-line status message (when any) and one full-width
primary action button whose label and behavior depend on the tab.

**F1.6 Tab switching.** Switching tabs resets the selection, fork choices, color
override, success screen, status message and any unsaved per-line draft. Each tab
auto-selects its first option when the current selection does not belong to it, and
clears the selection when it has no options.

**F1.7 Reload.** ↻ re-scans the current tab against the live game (lines, groups,
plans, previews), clears the status, the color override and the success screen.
Disabled while an action is running. Needed because the player may edit the network
with the panel open.

**F1.8 Housekeeping on open.** Opening the panel, switching tab and reloading purge
orphaned trains (see F9.3).

**F1.9 Busy state.** While Extend/Create runs, the action button is disabled and the
status shows `Applying…` / `Creating…`. Before a create starts, the UI yields two
animation frames so the spinner paints before the (blocking) build.

### F2 — Extend a line

**Use case.** The player picks a line; the mod shows every station the line would
gain at each end, lets them resolve forks, and applies it in one click.

**F2.1 Line picker lists only growable lines.** The dropdown offers only real lines
(no temp routes) whose plan has at least one addition or fork (F2.3). Label:
`Line <bullet>`. Empty states:
- city has no lines → `No lines in this city.`
- lines exist but none can grow → `No line can be extended right now.`

**F2.2 Whole-line station list.** Below the picker, a vertical "route details" list
in the line's color (fallback `#3b82f6`): a rail segment through all rows, a dot per
station. Existing stations: muted text, hollow dot (8 px). Stations that would be
added: bold, filled larger dot (11 px), highlighted row, and a small **New** tag in the
line color. Additions are placed at the end they attach to: before the first station
for the start terminus (outermost first), after the station for the other end. The
list is keyed by station identity, never by name (two stations may share a name).
Long lines scroll.

**F2.3 Planning rules (per terminus, both ends at once).**
- A **terminus** is a line station with at most one neighbor inside the line.
- From each terminus, walk outward. At each step consider the adjacent stations not
  already visited (visited = the line's stations + those added so far), dropping any
  candidate that is adjacent to a visited station other than the current one (it would
  fold the line back over a triangle/loop).
- **Exactly one** candidate → add it automatically and continue from it (no length
  cap).
- **None** → stop (dead end).
- **Two or more** → stop and offer a **fork** at the current station (F2.4).
- A terminus with neither additions nor a fork is not an endpoint of the plan.

**F2.4 Fork resolution.** For each fork, a picker labeled `Fork after <station>:`
(prompt in amber `#f0c040`) with `— Don't extend —` (default) and one option per
branch, `→ <far terminus name>`. Branches are found by a spanning BFS from the fork
station over outward candidates (visited stations blocked): each leaf of that tree
is one branch, followed all the way to its end, so a loop splits into distinct arms.
Choosing a branch adds its whole path to the list and the map preview immediately.
`— Don't extend —` still applies the automatic chain up to the fork.

**F2.5 Platforms laid.** Each station passed through becomes a through-station (its
missing platform is added); each newly reached station gets only the platform facing
the line, so the new end is a single-platform terminus. The old terminus therefore
becomes a through-station. The train never doubles back.

**F2.6 Apply.** Button **Extend**, enabled when the plan has any addition or fork.
- Only a fork, no branch chosen → nothing to add → status `Pick a branch at the fork.`
- Otherwise: fabricate a crossover at each new terminus (F9.1), add the platforms
  through the game's preview flow (F9.2), commit, and verify the line actually grew.
- Grew → status `Line extended`, game notification `Line extended!` (success),
  provision service (F4) and sort lines (F7).
- Did not grow → status `Could not extend.`
- Threw → full cleanup (close preview, release guard, strip temp routes), status
  `Error: <message>`.
- Afterwards fork choices reset and the tab re-plans, so pressing **Extend** again
  continues where the last one stopped.
- `No extension possible for this line.` shows if a selected line has no action and
  there is no status message.

**F2.7 Map preview.** Draws, in the line's color, each endpoint's extension
(terminus → additions → chosen branch) along the real track geometry, with a dot per
station (F8).

### F3 — Create a new line

**Use case.** The player has laid track and stations with no line; the mod proposes
the best line through each such group and builds it in one click, numbered and
colored.

**F3.1 Group picker.** Lists every orphan group (≥ 2 connected orphan stations,
connected only through orphans), **largest first**. Label: `<A> ↔ <B>`, the end
stations of the corridor the preview would build (F3.2); fallback: the first two
station names joined by `, `. Empty state: `No stations without a line.`

**F3.2 Corridor planning.**
- Build adjacency inside the group, ignoring **detour hops**: two adjacent stations
  whose rail length exceeds **1.6 ×** their straight-line distance (a chord across a
  triangle).
- Take the **longest corridor**: start from every station whose degree ≠ 2, walk each
  neighbor while stations have exactly 2 neighbors, stop at a junction or dead end,
  never revisit a station. Keep the longest walk. A pure cycle (all degree 2) is
  broken at an arbitrary station.
- Then resolve each end of that corridor: compute the branches beyond it (spanning BFS
  over the group, corridor stations blocked, one branch per leaf), discarding steps
  that **bend back** — the rails leaving the junction toward the next station point
  the same way (positive dot product) as those toward the station it came from,
  sampled ~120 m along the track.
  - exactly one branch → fold it into the corridor silently;
  - two or more → a **fork** the player resolves (F3.3);
  - none → the end stays.

**F3.3 Fork resolution.** For each fork, a picker labeled
`Continue from <junction> to:` with `— Don't continue —` (default) and
`→ <branch end>` options. A branch at the start end is attached reversed so its far
end stays outermost. The resulting path is de-duplicated.

**F3.4 Preview.** Shows a **Change color** button with a swatch, the station list in
the line color (all rows highlighted, flat rows, no "New" tag), and
`<N> stations`. If the path has fewer than 2 stations: `Could not form a line.`
Browsing groups **must not create any route or game preview** — no ghost line appears
until the player commits; the only visible effect is the map overlay (F8).

**F3.5 Color.** On preview, a random color from a fixed 64-color palette
(maximally distinct Glasbey `bw_minc_20_minl_30`, readable on the dark map),
preferring colors no existing line uses (case-insensitive); if all are taken, any
palette color. **Change color** steps to the next palette color, wrapping (a color
outside the palette steps to the first). The previewed color is exactly the committed
line's color.

**F3.6 Create.** Button **Create line**, enabled when the path has ≥ 2 stations.
- Fabricate crossovers at both ends of the path (F9.1). They intentionally stay if the
  build later fails (they are harmless and reused next time).
- Create an empty route, then set on it: **bullet** = 1 + the highest numeric bullet
  among real lines (1, 2, 3…; never letters), **shape** square, **color** the preview
  color.
- Lay platforms: the bootstrap pair of the first two stations (a real adjacent
  platform pair), both platforms of every middle station, and only the facing
  platform of the last station (so no station appears three times). Add them one at a
  time (F9.2).
- Abort and fully delete the route if fewer than 2 distinct stations were laid, or if
  the commit did not take (fewer than 2 distinct platforms on the committed route —
  the game's commit can silently no-op).
- Success → strip temp routes, provision service (F4), sort lines (F7), notification
  `Line created!` (success), and switch to a **success screen** reading
  `Line created successfully!` with the button **Create another line** (returns to the
  group picker and re-scans). The success screen does not jump to the next group and
  keeps the map clear.
- Failure → status `Could not create the line.`; exception → `Error: <message>`,
  with the route deleted and temp routes stripped.

**F3.7 Leftovers stay available.** Stations of the group the line did not take remain
orphans and reappear as their own group(s) after a reload.

### F4 — Automatic service (trains, schedule, rolling stock)

Runs after every successful create and extend, and from F5/F6. Skipped entirely when
**Auto trains** is off, or when the game has not timed the line yet (cycle ≤ 0).

**F4.1 Service source.** The line's own service if it has one (F6), otherwise the
city-wide settings (F5).

**F4.2 Train length.** Set cars per train to the configured value clamped to the
line's train type `[minCars, maxCars]` (fallback heavy-metro: min 5, max 15). This
runs **before** the schedule, because a longer train dwells longer and the game
recomputes the cycle; the cycle is read back afterwards.

**F4.3 Schedule.** Train counts per period:
`count = max(1, round(cycleSeconds / (headwayMinutes × 60)))`, then forced
monotonic so the game's invariant `high ≥ medium ≥ low ≥ veryLow` holds (each quieter
period is capped at the busier one's count). Written to the route's `trainSchedule`.
Defaults: 5 / 15 / 30 / 60 minutes.

**F4.4 Free car inventory.** The game gates adding trains and lengthening them on
`ownedCarsByType[type]`. Target = peak over periods of
`Σ (trainSchedule[period] × carsPerTrain)` across lines of that type, counting **this
line at its type's `maxCars`** (so the player can lengthen it later without the
"Not enough train cars" toast). If short, buy the delta through the game's own
`buyTrains(delta, type)` after raising money just enough, and **always restore the
original money** (even if the purchase throws). Fallback when `buyTrains` is absent:
raise only the train cap.

**F4.5 Free fleet cap.** Raise `ownedTrainCount` (global) to at least
`max(trains currently running, peak over periods of Σ trainSchedule[period])` across
all lines. Never lowers it.

**F4.6 Spawn now.** Spawn the current period's train count (period from the game
clock: high 7–9 & 16–18; medium 6, 10–15, 19; low 3–5, 20–22; veryLow 0–2, 23)
spread evenly across the route's platforms, stopping at the train cap; a failed spawn
at one position is skipped. The game auto-spawns the rest as periods change.

**F4.7 Failure isolation.** Any error is logged as a warning and never aborts the
create/extend that triggered it.

### F5 — City-wide service settings (Settings tab)

**F5.1 Controls.**
- **Auto trains** toggle — on: `Every line the mod builds or extends gets trains, the
  cars they need, and the schedule below.`; off: `Lines are built and extended without
  trains — run them yourself from the game's line panel.`
- **Sort lines by name** toggle (F7) — on: `The game's line list is put back in name
  order whenever the mod changes the network. Lines sharing a colour stay grouped
  together, as the game groups them.`; off: `The line list keeps the order you gave it
  — the mod never reorders it.`
- **Trains** section: **Cars per train** (1–15), note `Capped at what the line's train
  type takes.`
- **Headways** section: **Peak**, **Midday**, **Off-peak**, **Night** in `min`
  (1–240), with an explanatory note.
- With Auto trains off, the number fields are disabled (greyed).
- **Reset to defaults** button, enabled only when anything differs from the defaults
  (including any per-line service existing).

**F5.2 Live saving.** Every valid change is saved immediately (no save button) and
applies to the next line built or extended. Saving or resetting also runs F7 at once
(so turning sorting on sorts immediately).

**F5.3 Number inputs.** Whole numbers only. The typed text is held locally; only an
in-range integer is reported. Clearing or half-typing a field doesn't change the
setting; leaving the field restores the last valid value.

**F5.4 Apply to every line.** Action button **Apply to every line**, enabled when
Auto trains is on and the city has lines. Runs F4 on every real line (each on its own
service if it has one), then F7. Status `Applied to 1 line` / `Applied to <N> lines`.

**F5.5 Persistence.** `localStorage["autolines-service-settings"]`, JSON:

```json
{
  "autoTrains": true,
  "carsPerTrain": 10,
  "headwayMinutes": { "peak": 5, "midday": 15, "offPeak": 30, "night": 60 },
  "serviceByRoute": { "<routeId>": { "carsPerTrain": 10, "headwayMinutes": { … } } },
  "sortLinesByName": true
}
```

Survives a game reload. Everything read back is **sanitized**: wrong types fall back
to defaults, numbers are rounded and clamped (cars 1–15, headways 1–240), malformed
per-line entries are dropped, missing per-line values fall back to the city-wide ones.
Storage failures are logged and never break the panel.

### F6 — Per-line service (Per line tab)

**F6.1 Picker.** Every real line, labeled `Line <bullet>`. Empty: `No lines in this
city.`

**F6.2 Fields.** Cars per train and the four headways, pre-filled with what the line
is **configured** to run (its own service, else the city-wide values). Edits are a
local draft until applied; changing line or tab discards the draft.

**F6.3 Explanations.**
- `This line runs on its own service — it keeps it when the line is extended.` or
  `This line follows the city-wide settings.`
- `Today it runs <cars>-car trains every <peak> / <midday> / <off-peak> / <night> min
  — a period is served by whole trains over the round trip, so it lands near the
  figure asked for.` — the **running** service, read back from the line itself:
  headway = round(cycle / count / 60), clamped 1–240, night falling back to off-peak's
  count; values the line lacks fall back to the configured ones. Reflects changes the
  player made in the game's own UI.

**F6.4 Apply.** Button **Apply to Line <bullet>**, enabled when a draft exists and
Auto trains is on.
- Saves the line's own service — **unless it equals the city-wide values**, in which
  case the line's entry is removed (it goes back to following the city). Entries of
  lines no longer in the city are pruned on the same save.
- If the line has been timed: run F4 on it, then F7, status
  `Line <bullet> rescheduled`. If not: the setting is still saved, status
  `The game has not timed this line yet.`
- A line's own service is kept when it is later extended (F4.1).

### F7 — Keep the line list sorted

When **Sort lines by name** is on (default), after every create, extend, either
service action, and every settings save/reset: reorder the routes array by display
name (`fullName`, else `bullet`) using a numeric, case- and accent-insensitive
collation (`Line 9` < `Line 10`), temp routes kept at the end, written back without
regenerating anything. No write when already in order. (The game groups its list by
color in first-appearance order, so lines sharing a color stay grouped.)

### F8 — Map preview overlay

- While previewing (Extend plan or New line path), draw on the game map a GeoJSON
  overlay: the path following the **real track geometry** (curves included; a straight
  hop when no track path is found), a white-stroked dot on each station (not on curve
  vertices), and a wide blurred **glow** underneath that pulses (width 3–6 × line
  width, opacity 0.15–0.6, 1.8 s period).
- Color: the line's own color on Extend, the preview color on New line; updates live
  when the color, the selection or a fork choice changes.
- Cleared on tab switch, deselection, success screen and panel close.
- Creates **no route** and touches no game state.
- Robust to the map: fetch the map instance on every call (it is replaced on city
  load); if the style is not ready, retry every 120 ms up to 25 times; never throw into
  the panel.

### F9 — Network integrity and safety

These are invisible when they work and catastrophic when they don't; each one exists
because the failure was observed live.

**F9.1 Terminus crossovers.** Without a turnaround crossover the game refuses the
route (`No valid path found between station tracks`); newer games ship automatic
crossovers **off**. Before building, at every new terminus: take the terminus' two
platform tracks, pick on each the endpoint farthest from the neighbor station, and join
them with a straight reversible diagonal (`type: "scissors-crossover"`,
`interactable: false`, constructed). Skip when impossible or when those two points are
already linked in the track graph (so it is a no-op where a crossover exists). **Every
fabricated track is written together with a track group that owns it** — otherwise the
next save load deletes the track and every line over it. Track graph is regenerated
without regenerating stations.

**F9.2 Building through the game's preview flow.** Routes are built only through the
game's own edit flow: open a preview of the route, automatic ordering on, then add
platforms **one at a time**, keeping each addition only if the preview grew (an
all-at-once batch fails; an empty route bootstraps only incrementally). Commit, then
**verify by reading the route back** (the commit can silently no-op). On any failure,
close the preview and release the edit guard.

**F9.3 No orphaned trains.** A train whose route no longer exists makes the game throw
every tick. Purge them after any route removal and whenever the panel opens or
refreshes. Never delete routes by writing a filtered routes array; use the game's
delete action.

**F9.4 No temp or ghost routes.** After every build/extend/discard, remove temp routes
and empty (0-platform) routes, then purge orphaned trains.

**F9.5 No "Unsaved Route Changes" modal.** Game 1.4.10+ pops that modal when a preview
is active outside its draw-line mode. Pair every preview with entering that UI mode and
leave it when the preview is committed or abandoned. Best effort: if it cannot be done,
nothing else breaks.

**F9.6 Repair saves broken by older builds.** Intercept the game's save loading and,
before the game reads the save, give every track no group owns a group of its own, so
lines that would have vanished load intact. Log
`adopted <N> orphan track(s) the save load would have deleted.` Install once (idempotent
across re-injections), before any city loads.

**F9.7 Coordinate key detection.** The track-graph key format changed across versions
(`"S"+lng+lat` vs `lng+"-"+lat`). Detect it by probing the live graph with a few
platform coordinates; default to the `"S"` form.

**F9.8 Station adjacency.** Two stations are adjacent when a BFS over the track graph
from a platform of one reaches a platform of the other without passing another station
platform. Rail geometry between adjacent stations comes from one BFS seeded with all of
A's platforms (so A→B and B→A agree).

### F10 — Distribution

- Release assets: a **flat ZIP** (`index.js` + `manifest.json` at the root) and the
  **standalone `manifest.json`**, both on the GitHub release tagged `vX.Y.Z`.
- Manifest: `id: "auto-lines"` (kebab-case, equals the Railyard id and the install
  folder), `name: "Auto Lines"`, `version`, `main: "index.js"`, `author.name`,
  `dependencies["subway-builder"]` semver range. Packaging refuses to produce assets
  that would fail those checks.
- Installed from Railyard or by unpacking into `<game data>/mods/auto-lines/`, then
  enabled in Settings → Mods.
- Releases are cut by Release Autopilot; `package.json` and `manifest.json` versions
  move together.

### F11 — Developer workflow (keep, macOS)

- Build to a single IIFE; install into the game's mods folder (`SB_DATA_DIR`
  override); relaunch the game with DevTools and a CDP port (`SB_APP`,
  `SB_DEBUG_PORT`, default 9222), force-killing every running instance first (a
  graceful quit leaves a hidden "Save progress?" dialog and a second instance);
  evaluate expressions or snippet files in the live renderer; re-inject the bundle in
  place (registration is idempotent).
- Unit tests fake every game surface; behavior is only proven by a live run.

## 5. Behavioral defaults and limits

| Setting | Default | Range |
|---|---|---|
| Auto trains | on | — |
| Sort lines by name | on | — |
| Cars per train | 10 | 1–15, then clamped to the train type's min/max |
| Peak headway | 5 min | 1–240 |
| Midday headway | 15 min | 1–240 |
| Off-peak headway | 30 min | 1–240 |
| Night headway | 60 min | 1–240 |
| Panel size | 500 × 700 | min 320 × 380 |
| Detour ratio (new line) | 1.6 | — |
| Bend-back sample distance | 120 m | — |
| Fallback train type | heavy-metro: min 5, max 15 cars, car cost 2.7 M | — |

## 6. User-facing text (current, English only)

| Where | Text |
|---|---|
| Tabs | Extend · New line · Per line · Settings |
| Reload | ↻ (tooltip/aria `Reload options`) |
| Extend empty | `No lines in this city.` / `No line can be extended right now.` |
| Extend no action | `No extension possible for this line.` |
| Extend fork | `Fork after <station>:` · `— Don't extend —` · `→ <terminus>` |
| Extend button | `Extend` |
| Extend status | `Applying…` · `Pick a branch at the fork.` · `Line extended` · `Could not extend.` · `Error: <msg>` |
| Extend toast | `Line extended!` |
| New empty | `No stations without a line.` |
| New fork | `Continue from <junction> to:` · `— Don't continue —` · `→ <end>` |
| New preview | `Change color` (tooltip `Change the line color`) · `<N> stations` · `Could not form a line.` |
| New busy | spinner `Creating line…` · status `Creating…` |
| New buttons | `Create line` · `Create another line` |
| New result | `Line created successfully!` · toast `Line created!` · `Could not create the line.` · `Error: <msg>` |
| Per line | `Apply to Line <bullet>` (or `Apply`) · `Line <bullet> rescheduled` · `The game has not timed this line yet.` |
| Settings | `Apply to every line` · `Applied to 1 line` / `Applied to <N> lines` · `Reset to defaults` |
| Line label | `Line <bullet>` |
| Group label | `<A> ↔ <B>` |

## 7. Key invariants (acceptance criteria for any build)

After any create or extend, verified live by reading `getState()`:

1. The route is a closed loop; intermediate stations appear exactly twice, termini
   once; **no station appears three times**.
2. `stComboTimings` is non-empty (the game could path and time it).
3. With Auto trains on: `carsPerTrain` and `trainSchedule` set as F4 describes,
   monotonic counts, trains running, and the player can lengthen trains to `maxCars`
   without the "Not enough train cars" toast. **Money unchanged.**
4. No temp routes, no empty routes, no train whose route is missing, no console errors.
5. Every track the mod added is owned by a track group; reopening the city keeps the
   line and its trains.
6. No "Unsaved Route Changes" modal appears.
7. Browsing groups/lines in the panel creates no route; closing the panel leaves the
   map clean.
8. A full app relaunch and a city reload both show exactly one Auto Lines button.

## 8. Out of scope today

Not implemented, listed so they are not mistaken for regressions: removing stations
from a line, shortening or deleting lines, merging lines, naming lines (`fullName`),
building track or stations, choosing train type, per-city settings, localization (the
UI is English only), any undo.

## 9. Quirks in the current build (decide, don't copy)

1. **Line labels ignore names.** Pickers show `Line <bullet>` even for lines the
   player named; the sorter uses `fullName`. A line the mod creates has no `fullName`.
2. **Settings are global, not per save.** `serviceByRoute` is keyed by route id in
   browser storage, shared across cities and saves; stale ids are pruned only when a
   per-line service is applied.
3. **Stale copy.** The headways note refers to a "Headways tab" that is the
   **Per line** tab; a code comment cites 5/10/15/30 headways (actual 5/15/30/60).
4. **Per-line fields aren't disabled** when Auto trains is off (only the button is),
   unlike the Settings tab.
5. **Apply on an untimed line** still saves the override while reporting it did
   nothing.
6. **Dead path.** A "discard new-line preview" step exists for previews that are no
   longer created; today it only serves as the cleanup after an Extend exception.
7. **Performance.** Opening Extend plans every line; New line re-scans orphan groups on
   every render. Fine on tested cities, worth caching on large ones.
8. **Cars 1–4 are accepted** in the fields but heavy-metro clamps them to 5 silently.
9. **Extend fork options** are identified by position, so a re-plan between render
   and click could pick a different branch.
10. **Branched existing lines** are listed in DFS order in the Extend station list,
    which can read oddly for a line with more than two termini.
11. **README drift.** It says a branched group "yields one valid line; the rest is
    reported" — the panel instead offers fork pickers and nothing is reported.
