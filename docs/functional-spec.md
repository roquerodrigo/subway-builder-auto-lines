# Auto Lines — functional specification

The contract a rewrite of the mod must meet: every feature, rule, message and edge
case the player can observe, the exact game calls behind each action, and the
integrity guarantees that keep the player's save healthy. Architecture, file layout and
naming are free.

**Target: Subway Builder 1.8.0** (released 2026-11-19). The current build of the mod was
written against 1.4.x–1.6.0; everything here about the game was re-derived from the
1.8.0 bundle (see [`game-internals.md`](game-internals.md)) by static reading. Facts that
still need a live confirmation are listed in §12.5 and tagged **⟨Vn⟩** where they are used.

Companion documents, kept by a rewrite (they hold knowledge that is expensive to
rediscover; this spec references them instead of repeating them):

- [`game-internals.md`](game-internals.md) — the 1.8.0 store, route, track, crossover,
  train, save and mod-API internals.
- [`inspecting-the-game.md`](inspecting-the-game.md) — how to read the shipped bundle and
  drive the live game over CDP.

## 0. How to read this document

- **MUST / MUST NOT** are requirements. Everything else is description.
- Rules describe what the rebuild does on 1.8.0. Where the current build behaves
  differently — a defect, an open product choice, or a 1.4–1.6 mechanism that 1.8.0 broke
  — the rule carries **⟨Dn⟩**, pointing to §13, which states the current behavior and the
  **rebuild default**. A rebuild implements the rebuild default; nothing in §13 is open.
- "Store" means `window.__subwayBuilder_storeCallbacks__.getState()`, always read
  **fresh** at each use. "API" means `window.SubwayBuilderAPI`.
- "Real line" = a route with `tempParentId == null`.
- Iteration orders matter: wherever a rule says "in order", the order is the one stated,
  and it decides tie-breaks and option order.

---

## 1. Product summary

Auto Lines is a mod for **Subway Builder** (Electron, single-player) that automates
building metro lines on track the player has already laid:

1. **Extend** an existing line outward along its corridor, both ends at once (F2).
2. **Create** a line from a group of connected stations no line serves (F3).
3. **Run** the line: a time-of-day schedule and free rolling stock (F4).
4. **Tune** that service for the whole save (F5) and per line (F6).
5. Keep the game's **line list sorted** by name (F7).

Every line it touches MUST be a valid, closed, reversible route that survives a save
reload. Everything the mod remembers belongs to **one save**: a new game starts from the
defaults and never sees another game's settings (F5.4).

## 2. Glossary

| Term                     | Meaning                                                                                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Line / route**         | A store route. Closed loop: `stNodes[0].id === stNodes[last].id`.                                                                                                                                                          |
| **Station**              | `{ id, name, stNodeIds, routeIds, noBoarding?, maxCars?, … }`. Owns **one or more platforms** (`stNodeIds`; their order carries no direction meaning). Yard berths are not in `stNodeIds`.                                 |
| **Platform (stNode)**    | `{ id, center: [lng, lat], trackIds: [two track ids], buildType, isYard? }` — where two station tracks meet.                                                                                                               |
| **Pocket station**       | A station with `noBoarding: true` (turnaround tracks, nobody boards).                                                                                                                                                      |
| **Terminus**             | A line end, laid with **one** platform so the train reverses there. Structurally: a line station with ≤ 1 neighbor inside the line (F2.3).                                                                                 |
| **Plan endpoint**        | A terminus that has something to offer in an Extend plan (gains a station or has a fork).                                                                                                                                  |
| **Through-station**      | An intermediate stop, laid once in each direction (two entries in the sequence, normally on two platforms).                                                                                                                |
| **Orphan station**       | `routeIds` absent or empty.                                                                                                                                                                                                |
| **Free platform**        | A platform no real route stops at.                                                                                                                                                                                         |
| **Orphan group**         | A connected set of ≥ 2 open stations, at least one of them orphan, joined over free platforms (F3.1).                                                                                                                      |
| **Adjacent stations**    | Stations whose platforms reach each other over track without crossing another station's platform (§4.3).                                                                                                                   |
| **Corridor**             | An ordered run of adjacent stations.                                                                                                                                                                                       |
| **Fork**                 | A station with ≥ 2 ways onward that the player must choose between.                                                                                                                                                        |
| **Crossover**            | A `scissors-crossover` track group that lets trains change track and turn at a terminus. The player draws it, or the game places it while stations are drawn with **Auto crossovers** on; the mod never draws one (§4.11). |
| **Cycle**                | A line's round trip in seconds: `stComboTimings[last].departureTime`; 0 when the array is missing or empty ("untimed").                                                                                                    |
| **Headway**              | Minutes between trains in a demand period.                                                                                                                                                                                 |
| **Demand period**        | peak = `highDemand`, midday = `mediumDemand`, off-peak = `lowDemand`, night = `veryLowDemand`.                                                                                                                             |
| **Temp route**           | `tempParentId != null`: a redirect (`"<bullet> (temp)"`) or a yard put-in/pull-out (`yardDeadhead`). Owned by the game; never a real line.                                                                                 |
| **Session**              | One playthrough, identified by `API.gameState.getGameSessionId()`: a fresh UUID for every new game, written into every save of it and restored on load.                                                                    |
| **Line label**           | `fullName` when it is a non-empty string, else `Line <bullet>` (`?` when no bullet) — rebuild ⟨D1⟩; today always `Line <bullet>`.                                                                                          |
| **Station multiplicity** | For a route, count how many entries of `stNodes[0 … last-1]` (closing duplicate excluded) belong to each station. A line the mod builds or extends shows `{1: 2, 2: N}`.                                                   |

## 3. Host integration

### 3.1 Bundle and load

- One classic-script file `index.js` beside `manifest.json` (F10). The game runs it once
  per renderer, at app boot, through `new Function` in strict mode at global scope; no
  `import`. React comes from `API.utils.React` and MUST NOT be bundled; JSX compiles to
  that React's `createElement`. Reading React MUST NOT throw at module init. API
  namespaces are frozen (assigning to them throws).
- The renderer is **not** reloaded between games started from the main menu, so module
  state survives from one game into the next; only an escape-menu load or a save import
  reloads the page. Nothing a game needs may live in module state across sessions (F5.4).
- Startup order (MUST): (1) `API` missing → `console.error("[AutoLines]",
"SubwayBuilderAPI not found!")`, stop. (2) store handle or its `getState` missing →
  `[AutoLines] internal store not found — mod disabled.`, stop. (3) capture
  `storage = API.storage.scoped()` (it binds the mod id; plain `API.storage.*` calls made
  later from UI code run outside the mod context and silently do nothing); when the API
  offers no storage, warn `[AutoLines] mod storage unavailable — settings will not be kept
across restarts.` and keep the settings in memory. (4) clamp the
  stored panel geometry (F1.4). (5) register the panel (F1.3). (6) subscribe to the
  lifecycle hooks (F1.3, F5.4). (7) log `[AutoLines] mod loaded.`
- Every console message is prefixed `[AutoLines]`. Levels: `console.error` for the three
  "disabled"/"not found" messages; `console.log` for `mod loaded.`; `console.warn
("[AutoLines]", "<context>", error)` for every swallowed error (contexts: `could not
install the <name> hook:`, `provisionService`, `ensureCarInventory`,
  `ensureTrainCapacity`, `applyLineService`, `saveServiceSettings`, `loadServiceSettings`,
  and `sortLines` in the rebuild ⟨D20⟩).

### 3.2 Everything the mod calls

Public API (`window.SubwayBuilderAPI`, version string `"1.0.0"`) — feature-detect every
member:

| Member                                                                                                                     | Used for                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `utils.React`                                                                                                              | The host React (`useState/useEffect/useLayoutEffect/useMemo/useRef`).                                                                                                                                              |
| `utils.getConstants().COORD_PRECISION`                                                                                     | Decimal places of track coordinates (default 6) for §4.1.                                                                                                                                                          |
| `utils.getMap()`                                                                                                           | The live maplibre-gl map for the overlay (F8); fetch on every use (replaced on city load).                                                                                                                         |
| `ui.addFloatingPanel({ id, icon, tooltip, title, defaultWidth, defaultHeight, minWidth, minHeight, render })`              | The window. Upserts by id; a second call replaces the component (and remounts it, closing an open panel). `render` receives `{ width, height }` (height = window height − 50) inside an `overflow-hidden p-2` box. |
| `ui.showNotification(message, "success" \| "info" \| "warning" \| "error", title?)`                                        | Toasts (default title "Mod Notification", 5 s).                                                                                                                                                                    |
| `hooks.onGameInit(cb)`                                                                                                     | A **new** game is ready (never fires for a loaded save). Returns an unsubscribe function, like every hook.                                                                                                         |
| `hooks.onGameLoaded(cb(saveName))`                                                                                         | A save finished loading; replays immediately on subscription when a save is already loaded.                                                                                                                        |
| `hooks.onGameEnd(cb)`                                                                                                      | The player left the game (exit to menu, quit, escape-menu load before its reload). The game then **clears every mod's UI registrations**.                                                                          |
| `hooks.onCityLoad(cb(cityCode))`                                                                                           | City data loaded (new game and save load alike). During a save load the session id is not yet the saved one here.                                                                                                  |
| `gameState.getGameSessionId()`                                                                                             | The session id (F5.4).                                                                                                                                                                                             |
| `gameState.getRoutes({ includeTempRoutes: false })`                                                                        | Real lines for the pickers (temp routes are included by default).                                                                                                                                                  |
| `trains.getTrainType(id)` → `{ stats: { minCars, defaultCars, maxCars, carsPerCarSet, carCost, tphLimit, carLength, … } }` | Train-type limits; fallback in §11.                                                                                                                                                                                |
| `storage.scoped()` → `{ get, set, delete, keys }`                                                                          | Async per-mod persistence (one file per mod, shared by all saves; the mod partitions it by session, F5.4).                                                                                                         |
| `actions.setPause(paused)`                                                                                                 | Only for the fallback build flow (§7.6).                                                                                                                                                                           |

Store fields read: `stations`, `stNodes`, `routes`, `tracks`, `trackGroups`, `trackGraph`
(`Map<key, edge[]>`, edge `{ coordsString, trackId, trackLength, trackIsReversed,
trackIsCrossover, trackIsYard, … }`), `trains` (parked ones included), `ownedTrainCount`,
`ownedCarsByType`, `money`, `previewRoute`, `trackEditSession`, `yardsEnabled`.

Store actions called:

| Action                                                                                                          | Effect relied on                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `generateRoute({ customBullet, customColor, customShape })` → route                                             | Appends an empty real route and returns it. `customBullet` is honored only together with `customColor`. `carsPerTrain` = the type's `defaultCars ?? minCars`; no schedule.                                                                                                                                                                                                                                               |
| `applyRouteStNodesChange(routeId, stNodes, { clampSchedule: true, dryRun? })` → `{ success, scheduleClamped? }` | Rebuilds the route over the given **closed** sequence of platform objects (paths, timings, train re-anchoring), clamps its schedule to its trains-per-hour limit, commits with `setRoutes(…, true)`. `dryRun` validates without committing. On failure: a red "Can't confirm route change" toast and `{ success: false }`. Behind a licence gate that returns `{ success: true }` without committing — always read back. |
| `setRoutes(routes, regen)`                                                                                      | Replaces the routes array; always relinks `station.routeIds`, track usage and fires `onScheduleChange` for schedule changes; drops temp routes whose parent is gone; `regen` only rebuilds route geojsons.                                                                                                                                                                                                               |
| `deleteRoute(id)`                                                                                               | Removes a route and its temp children (and their trains). It does **not** remove the route's own trains — used only on the mod's own brand-new, train-less route.                                                                                                                                                                                                                                                        |
| `setTracks({ newTracks, newTrackGroups?, regenRoutesWithTrackIDs: [], regenStations: false })`                  | Replaces tracks (and groups; omitted → kept), re-derives platforms (ids kept by coordinate), track graph, signals, costs.                                                                                                                                                                                                                                                                                                |
| `buyTrains(count, type)`                                                                                        | `+count` to `ownedCarsByType[type]` **and** `ownedTrainCount`; charges `count × carCost` (refused when unaffordable, even in sandbox); records a `trainPurchase` expense.                                                                                                                                                                                                                                                |
| `setMoney(amount)` (store, synchronous)                                                                         | Sets the balance. The public `actions.setMoney` is deferred to a microtask and MUST NOT be used for F4.5.                                                                                                                                                                                                                                                                                                                |
| `setOwnedTrainCount(n)`                                                                                         | Sets the global train cap.                                                                                                                                                                                                                                                                                                                                                                                               |

UI-context action (not in the store): `setUserAction("draw-line-track" | "none")`,
reached through the React fiber tree — only for the fallback build flow (F9.5, §7.6).

### 3.3 Styling

The game serves a pre-built Tailwind stylesheet: only classes the game itself uses
exist. Geometry (sizes, offsets) MUST be inline styles; colors use game tokens
(`bg-primary`, `bg-primary/5|10|20`, `text-primary-foreground`, `text-muted-foreground`,
`border-border`). Verify any other class live (game-internals §10).

---

## 4. Network model (shared algorithms)

All planning is a **pure read** of one store snapshot. Fixed constants are in §11.

### 4.1 Coordinate key

`trackGraph` keys are built by the game's `strCoords`: round `[lng, lat]` to `P` decimals
(`P = API.utils.getConstants().COORD_PRECISION`, default 6; `round(x × 10^P) / 10^P`),
then `(lat < 0 ? "S" : "") + lng + "-" + |lat|` with JS default number→string conversion.
(The "two formats" of older notes are the two hemispheres.) Platform centers already carry
rounded coordinates. As a safeguard, if none of the first ≤ 8 platforms' keys is in the
graph, log a warning; planning then finds no adjacency and offers nothing.

### 4.2 Station index

From the snapshot: platform by id; platform by coordinate key (a later platform with the
same key overwrites); station by id; station of each platform (from `stNodeIds`).
Station **position** = mean of its platforms' centers. Station **name** = `name`, or
`?` when the station is unknown. Pocket stations (`noBoarding`) are indexed but excluded
from planning (F2.3, F3.1) ⟨D28⟩.

### 4.3 Platform adjacency

`adjacentPlatforms(p)`: BFS over coordinate keys starting at `key(p.center)`, following
`trackGraph.get(key)` edges **in stored order and in stored direction** (the graph holds a
reverse edge only for reversable tracks, and only constructed, non-yard tracks) to
`edge.coordsString`, never revisiting a key. A reached key that is the center of a
platform other than `p` is **recorded and not expanded**; any other key is expanded.
Result: recorded platform ids, de-duplicated, in discovery order.

`forward(p, S)` = the first platform of station `S` in `adjacentPlatforms(p)` order, or
none.

### 4.4 Neighbor stations and the facing platform

`neighbors(S)`: an ordered map _neighbor station → facing platform_. For each platform of
`S` in `stNodeIds` order, for each platform in `adjacentPlatforms` order, take its
station `N`; skip `N = S`; the **first** platform recorded for `N` is `N`'s platform
**facing S**. Map order = first-recorded order.
`neighborsWithin(S, set)` = the keys of `neighbors(S)` that are in `set`, same order.

### 4.5 Distance

Planar meters: `dx = Δlng × 102 000`, `dy = Δlat × 111 000`, `√(dx² + dy²)`.

### 4.6 Rail geometry between adjacent stations

`rail(A, B)`: one BFS seeded with the keys of **all** of A's platforms; succeed at the
first key that belongs to a B platform and is not a seed; never expand from a station
platform key that is not a seed; follow edges as in §4.3. Rebuild the key path, then the
polyline: for each consecutive key pair, the coordinates of the track whose first and
last coordinates have exactly that key pair (reversed when traversed end→start; if
several tracks share the pair, the last in `store.tracks` wins; a pair with no track
contributes nothing), joined without repeating the shared vertex. No path → none.

`railPath([s1 … sn])`: concatenation of `rail(si, si+1)`; when a pair has no rail (or
fewer than 2 points), a straight segment between the two station positions.

### 4.7 Detour hop

`isDetour(A, B)`: false when `rail(A, B)` is missing or has < 2 points; otherwise
`length` = sum of §4.5 distances along the polyline, `direct` = distance between its
first and last points, detour ⇔ `direct > 0` and `length > 1.6 × direct`.
`directNeighborsWithin(S, set)` = `neighborsWithin(S, set)` minus detour hops, same order.

### 4.8 Bend-back

`direction(from, to)`: `rail(from, to)`; none if < 2 points. Origin = first point; far =
the first later point whose distance from origin is ≥ 120 m, else the last point; unit
vector of (far − origin) in §4.5 meters; none if zero length.
`bendsBack(j, base, next)` ⇔ both directions exist and
`direction(j, base) · direction(j, next) > 0`.

### 4.9 Branch exploration

`leafPaths(root, neighborsOf, blocked, folds?)`: BFS from `root` with a parent map. For
the dequeued `current`, for each `n` of `neighborsOf(current)` in order: skip if `n` is
the root, blocked, already discovered, or `folds(parent(current) or null, current, n)` is
true; otherwise record parent, enqueue, append to discovery order. **Leaves** = discovered
stations that are nobody's parent, in discovery order. Each leaf yields the path
root-adjacent → leaf (root excluded). Output order = leaf discovery order.

### 4.10 Longest corridor

`longest(ids, adjacency)` where `degree(s) = |adjacency(s)|`:

- **Walk(start, first)**: corridor `[start]`, seen `{start}`, `prev = start`, `cur = first`;
  while `cur` exists and is unseen: append, mark; if `degree(cur) ≠ 2` stop (the junction
  or dead end **is included**); else `next` = the **last** neighbor of `cur`, in order,
  that is not `prev` (adjacency can be asymmetric); advance.
- For each `s` of `ids` in order with `degree(s) ≠ 2`, for each neighbor in order, walk;
  keep a walk only if **strictly longer** (station count) than the best so far.
- If no walk exists and `|ids| ≥ 2` (pure cycle or no links): corridor `[ids[0]]`, first
  step = its **last** neighbor in order; while the step exists, is not `ids[0]` and fewer
  than `|ids| + 2` steps were taken: append it and move to its last neighbor that is not
  the previous station. `ids[0]` is not appended again. With no neighbor the result is
  `[ids[0]]`.
- Fewer than 2 ids → `[]`.

### 4.11 Terminus turnaround check

`turnsBack(T)` for a terminus station `T` of the line about to be built — the rule of the
game's own "line terminus without crossover" hint (`deriveTerminusCrossoverGaps`):

1. True when `T` has no `coords` (unknown position; the game decides at commit).
2. True when `T`'s station group (`trackGroups` entry with `id = T.trackGroupId`) has
   `trackLanesType: "single"`.
3. Otherwise true ⇔ some track group with `type: "scissors-crossover"` has a `centerLine`
   point within **250 m** (great-circle distance) of `T.coords`.

`stranded(ids)` = the distinct stations among `ids` (unknown ids dropped, order kept) for
which `turnsBack` is false. It only **explains** a build the game refused (F9.1): it is a
heuristic, and a terminus can turn trains without a crossover nearby (a station fan or
loop, an express layout), so it never blocks a build. The mod never draws track to fix
one ⟨D30⟩.

---

## 5. Features

### F1 — Panel shell

**F1.1 Entry.** A button in the top-right mods strip (rendered by the game as
`<div title="Auto Lines">`), icon `Waypoints`, tooltip and title **Auto Lines**.

**F1.2 Window.** `addFloatingPanel` with id `autolines`, default 500 × 700, minimum
320 × 380. The map MUST stay pannable/zoomable with the panel open (the floating window
captures input only on its own rectangle); `addToolbarPanel` MUST NOT be used (its
full-screen backdrop swallows map input). The panel root fills the height it is given and
scrolls its own content area (the game's box around it does not scroll). If
`addFloatingPanel` or React is missing: `[AutoLines] api.ui.addFloatingPanel / React
unavailable — mod disabled.` and no registration.

**F1.3 Registration lifecycle** ⟨V6⟩. Registration upserts by id, and the game clears every
mod's UI on `onGameEnd`. So: register at startup and in `onGameInit`, `onGameLoaded` and
`onCityLoad`, but only when not already registered since the last `onGameEnd` (keep a
flag, cleared in `onGameEnd`) — registering again replaces the component and would close
an open panel. Each of those hooks also re-runs the stored geometry clamp (F1.4) when the
panel is closed. Hook subscriptions are made once per app start (they survive game ends);
a hook whose subscription throws logs `[AutoLines] could not install the <name> hook:
<error>`; a missing hook is skipped.

**F1.4 Always reachable.** The game persists the window in
`localStorage["floating-panel-autolines"]` as `{ "x", "y", "width", "height" }` (numbers,
px), writes it only while the panel is open and never clamps it when reading. Margin 8 px.

- _Stored clamp_ (startup and every lifecycle hook): read and parse; skip on any error,
  or when `x`/`y` are not numbers. width/height default to 500/700 when missing.
  `x ∈ [8, max(8, innerWidth − width − 8)]`, `y ∈ [8, max(8, innerHeight − height − 8)]`.
  Write back `{x, y, width, height}` only if x or y changed.
- _Live clamp_ (once, on panel mount, before paint): from the panel's root element walk
  up to the first ancestor whose computed `position` is `fixed`; clamp its bounding
  rect the same way; if either edge moves by ≥ 1 px, set its inline `left`/`top`
  (rounded px) and persist the rounded rect. Size is never changed (a window larger than
  the viewport pins to 8, 8). Storage errors are ignored.

**F1.5 Layout.** Column, `text-sm`, full height:

1. Header row: a tab bar (four equal tabs **Extend**, **New line**, **Per line**,
   **Settings**; active = `bg-primary text-primary-foreground`, inactive =
   `bg-primary/10 text-muted-foreground`) and a **↻** button (`aria-label` and `title`
   `Reload options`).
2. Content area, scrolling.
3. Footer separated by a top border: the status line (only when non-empty,
   `text-xs text-muted-foreground`) above one full-width primary **action button**
   (`opacity-50` and inert when disabled).

**F1.6 Panel state.** Initial tab **Extend**; selection none; all choices empty; no color
override; no success screen; status empty; not busy; the bound save's settings (F5.4); no
per-line draft. Switching to a **different** tab resets selection, both fork-choice maps,
color override, success screen, status and draft ⟨D8⟩. Selecting the current tab does
nothing.

**F1.7 Auto-selection** (re-evaluated after every render; converges):

- Settings tab: leave the selection alone.
- Per line: if the city has lines and the selection is not one of them → first line; no
  lines → none.
- New line while the success screen is shown: leave it.
- Extend: if growable lines exist and the selection is not one → first, and clear fork
  choices; none → none.
- New line: if groups exist and the selection is not one → first group; none → none.

**F1.8 Reload (↻).** Clears color override, success screen and status, then re-scans the
current tab against the live store (lines, groups, plans, previews, colors). Disabled
while busy. Today it keeps both fork-choice maps and the per-line draft; an Extend choice
then points at an option of the previous plan (its select shows no match while the old
option's stations would still be applied) ⟨D19⟩.

**F1.8a Choice state.** Extend fork choices are keyed by the **plan endpoint's station id**
(the terminus being extended), New-line choices by the **junction station id**. Choosing
another line in the Extend picker clears the Extend choices and the status; choosing
another group clears the New-line choices, the color override, the success screen and the
status; choosing another line in Per line clears the draft and the status. A fork choice
never clears the status.

**F1.9 Housekeeping.** None: the game removes orphaned trains and empty temp routes by
itself, and the mod MUST NOT ⟨D21⟩.

**F1.10 Busy.** While Extend or Create runs: busy = true, action button disabled, ↻
disabled. Tabs, pickers and fork selects stay interactive today ⟨D8⟩. Create waits two
animation frames before starting, so its spinner paints before the blocking build. If the
panel is closed mid-run the pipeline still completes (toasts still show; the status is
lost with the unmounted panel).

### F2 — Extend a line

**F2.1 Picker.** A native select of the **growable** lines: real lines from
`API.gameState.getRoutes({ includeTempRoutes: false })`, in that order, kept when their plan (F2.3) has an action.
One station index is shared across all of them. Label `Line <bullet>` (`?` when no
bullet) ⟨D1⟩. Recomputed on entering the tab and on every refresh only.
Empty states (no select shown): city has no real lines → `No lines in this city.`;
otherwise → `No line can be extended right now.`

**F2.2 Station list.** Below the picker, the whole line plus its additions:

- _Base order_: `order(line stations)` — let _line stations_ be the stations of
  `route.stNodes` in first-occurrence order followed by the stations it passes without
  stopping (§7.3a, first-pass order); neighbors = `neighborsWithin(s, line
stations)`; start = the first station with ≤ 1 such neighbor (else the first station);
  depth-first preorder visiting neighbors in order; then any unreached station in order,
  each with its own DFS ⟨D13⟩.
- _Additions_: for each endpoint (F2.3), its automatic stations then the chosen branch's
  stations. For the first station of the base order, its additions are listed **before**
  it, outermost first (i.e. reversed); for any other station, **right after** it. A
  station already listed as an addition is not listed again (identity by station id,
  never by name). A station passed without stopping keeps its place in the base order and
  is shown as an addition ⟨D33⟩.
- _Rendering_ — the game's own route station list (Route Details), with its markup and
  classes so it scales the same under the player's UI scale: each row `flex w-full text-xs
relative` > `flex gap-2 h-10`; the gutter `flex` holds a `w-5 h-5 flex items-center
justify-center aspect-square z-20` box with the dot `aspect-square rounded-full flex
items-center justify-center w-3` in the line color, and the rail `absolute bottom-0 h-full
w-5 flex flex-col items-center z-0` of `w-1` segments in the line color — first row
  `[h-full hidden, h-full, h-full]`, middle rows `[h-full, h-full]`, last row `[h-2.5
flex-none, h-full hidden]` (hidden = `opacity-0`), none for a single station. Every
  station but the first and last adds `absolute w-1.5 aspect-square rounded-full
bg-secondary` inside its dot. Name: `pt-0.5 font-mta font-bold` inside `flex flex-col
h-full justify-start gap-0.5`. Existing stations of an Extend list add
  `text-muted-foreground`; an addition keeps the full color and is followed by a `New` tag
  (9 px, line color, 6 px left margin). Line color = route `color`, fallback `#3b82f6`.

**F2.3 Planning** (per line; pure; station level):

- _Line stations_ as in F2.2 (stops and stations passed without stopping).
- _Passed stations_: the stations of §7.3a, listed in base order. Each is offered back in
  place: it needs no choice and is always part of the build ⟨D33⟩.
- _Endpoints_: each **stop** station, in order, with `|neighborsWithin(s, line stations)|
≤ 1`, that exists in the index.
- Endpoints are walked in order with one shared `visited`, initially the line stations;
  after an endpoint is planned, its automatic stations and every station of its fork
  options are added to `visited` for the endpoints after it ⟨D5⟩:
  - _Candidates from `c`_: keys of `neighbors(c)` that are not in `visited` and not pocket
    stations ⟨D28⟩, **minus** any candidate `x` such that some station adjacent to the
    platforms the line reaches at `x` (all of `neighbors(x)` when those are unknown), other
    than `c`, is in `visited` (taking `x` would fold the line back over a triangle or
    loop; a parallel line through the same stations does not count ⟨D38⟩), **minus** any candidate not reachable from the platforms the line can be on at
    `c` ⟨D36⟩: at the endpoint, the route's platforms of that station; for a candidate
    taken, the platforms of it in `adjacentPlatforms` of those (accumulated; a station
    with no known platforms filters nothing). Detour and bend-back filters (§4.7–4.8) are
    **not** applied in Extend.
    Candidates are not restricted to orphans: stations of other lines can be absorbed
    ⟨D3⟩.
  - 0 candidates → stop. ≥ 2 → **fork** at `c` (F2.4), stop. Exactly 1 (`x`): record `x`
    as an automatic station, add it to `visited`, `c = x`; repeat. No length cap.
  - An endpoint is part of the plan only if it gained at least one station or has a fork.
- _Has action_ ⇔ some station is passed without stopping, or some endpoint gained a
  station or has a fork.
- _Chain_ of an endpoint for given choices = its automatic stations, then the chosen
  branch's stations. The closed sequence the plan produces is the route with its passed
  platforms filled in (§7.3a), then the splice of §7.3 applied for every endpoint with a
  non-empty chain ⟨D6⟩.

**F2.4 Forks.** Branches = `leafPaths(c, s ↦ candidates(s), visited)` with the endpoint's
`visited` at the fork and the same platform reach, no fold test. Each branch → an option `{ terminus name and id,
station ids (fork-adjacent → terminus) }`, identified by its terminus station id ⟨D12⟩. A
fork with no options is dropped. Branch count is unbounded ⟨D16⟩.

UI: one picker per forked endpoint, in endpoint order, below the station list: label
`Fork after <fork station name>:` in `#f0c040` (text-xs), a select with `— Don't extend —`
(value empty, default) then `→ <terminus name>` per option in option order. Choosing
updates the list and the map at once. `— Don't extend —` keeps the automatic chain up to
the fork.

**F2.5 Apply.** Action button **Extend**, enabled when not busy and the plan has an
action. Pipeline P1 (§6). Messages:

| Outcome                                                                         | Status                                                                                                                  | Toast            |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Refused: the player has a route or track edit open ⟨D7⟩                         | `Finish or discard your route or track edit first.`                                                                     | —                |
| The network changed since the plan was shown ⟨D12⟩                              | `The network changed — check the plan and try again.`                                                                   | —                |
| Nothing to add (no passed station, fork left unresolved, no automatic stations) | `Pick a branch at the fork.`                                                                                            | —                |
| A new terminus cannot turn trains back (F9.1); fork choices kept                | `Trains can't turn back at <stations>. Add a crossover next to it, or draw it with Auto crossovers on, then try again.` | —                |
| Committed and grew                                                              | `Line extended`                                                                                                         | `Line extended!` |
| Did not grow                                                                    | `Could not extend.`                                                                                                     | —                |
| Exception                                                                       | `Error: <message>` (`error.message`, else `String(error)`)                                                              | —                |

During the run the status is `Applying…`. Afterwards (every outcome): busy off, fork
choices cleared, refresh. The line is re-planned, so pressing **Extend** again continues
from the new termini; if the line can no longer grow it leaves the picker and the
selection moves to the first remaining line (the status stays).
`No extension possible for this line.` is shown when a selected line's plan has no
action and the status is empty ⟨D15⟩.

**F2.6 Map.** F8 with the line's color, one polyline per planned endpoint: `railPath(
[endpoint, automatic stations…, chosen branch stations…])` and a dot on each of those
stations, both only when that list has ≥ 2 stations. Then, for every run of passed
stations in the base order, `railPath([stop before, passed…, stop after])` and a dot on
each passed station. The rest of the existing line is not drawn.

**F2.7 Staleness.** The plan is computed when the line is selected (or on refresh) and is
the one applied ⟨D12⟩.

### F3 — Create a new line

**F3.1 Group discovery** (today: on every render of the tab; rebuild: once per tab entry
and refresh — see §13 non-functional. Either way the preview and its random color are
recomputed only on the triggers in F3.5):

- New-line planning (F3.1–F3.6, P2) runs on the **free-platform network** ⟨D37⟩: the
  station index lists only free platforms (platforms of real routes are reserved; they
  still stop the adjacency search, §4.3, but belong to no station), so adjacency, corridors,
  forks and platform choice only ever use free platforms.
- Open stations, in `store.stations` order, not pocket stations ⟨D28⟩: an orphan station
  with ≥ 1 free platform, or a station a line serves with ≥ 2 free platforms (one per
  direction — a terminus with one spare platform does not qualify).
- Groups = connected components over `neighborsWithin(s, open)` (plain adjacency, no
  detour filter), BFS from each unvisited open station in order; keep components of ≥ 2
  that contain at least one orphan station.
  Component order = BFS discovery order.
- Sort by size descending; ties keep discovery order.
- Group identity (`key`) = its station ids sorted and joined with `|`.
- Label = `<A> ↔ <B>` where A, B = first and last station names of the group's **base
  corridor**: the F3.2 result including its silently attached single branches, before any
  fork choice. If that corridor has < 2 stations: the first
  two station names in component order joined by `, `.
- Empty (no select shown): `No stations without a line.`

**F3.2 Corridor.** For a group (station ids in component order):

1. `adjacency(s) = directNeighborsWithin(s, group)`.
2. `path = longest(ids, adjacency)` (§4.10).
3. If `|path| ≥ 2`, resolve the **start** end, then the **end** end. For an end with
   junction `j` and base neighbor `b` (its neighbor inside the path):
   `options = leafPaths(j, s ↦ directNeighborsWithin(s, group), set(path), folds)` with
   `folds(prev, cur, next)`: the incoming station is `b` when `cur = j`, otherwise `prev`;
   the result is `bendsBack(cur, incoming, next)`, and false only when `incoming` is null.
   Each option is identified and named by its last station (key = that station's id,
   label = its name).
   - 1 option → attach it silently (start: reversed and prepended; end: appended) and
     continue with the extended path.
   - ≥ 2 → record a fork `{ junction, end: start|end, options }`.
   - 0 → leave the end.

**F3.3 Effective path.** Start from the base path; for each fork in record order whose
junction has a chosen option, attach it (start: reversed and prepended so the far
terminus is outermost; end: appended); then drop repeated stations keeping the first
occurrence. A repeat is possible when the start end forks (its options are not part of
the path the end end is blocked by), so an end option can reach a start option's
stations; dropping the repeat can leave two consecutive stations that are not adjacent,
whose platforms §7.1 then tries and skips if the game can't path them ⟨D18⟩.

UI: per fork, in record order, above the list: label `Continue from <junction name> to:`
(`#f0c040`), select with `— Don't continue —` (empty, default) then `→ <leaf name>` per
option in order, identified by leaf id.

**F3.4 Preview content.**

- Effective path < 2 stations → `Could not form a line.`
- Otherwise: the fork pickers, then a **Change color** button (tooltip `Change the line
color`; 14 × 14 px swatch, 3 px radius, `1px solid rgba(255,255,255,.25)` border),
  the station list (F2.2 rendering, every row an addition — bold name, 11 px dot, row
  background — but with square row corners and no `New` tag, in the preview color), and
  `<N> stations`.
- While creating: the content is replaced by a centered spinner — a 48 × 48 px ring with
  a 4 px border in the text color and a transparent top edge, spinning (`animate-spin`,
  verify the class exists live or animate inline) — above `Creating line…` (text-sm,
  muted).
- Browsing MUST NOT create a route, open a game preview or change any store state; the
  only visible effect is the map overlay (F8).

**F3.5 Color.** The palette is exactly these 25 named colors, in this order ⟨D31⟩ — distinct
on the dark map, each with a plain name the line is called by (F3.6):

| #   | Color     | Name      |
| --- | --------- | --------- |
| 1   | `#2f6fe4` | Blue      |
| 2   | `#028800` | Green     |
| 3   | `#d70000` | Red       |
| 4   | `#ffce03` | Yellow    |
| 5   | `#b600ff` | Purple    |
| 6   | `#ff6200` | Orange    |
| 7   | `#ae093f` | Ruby      |
| 8   | `#06acc6` | Turquoise |
| 9   | `#00c946` | Emerald   |
| 10  | `#ff9171` | Coral     |
| 11  | `#009f7d` | Jade      |
| 12  | `#8d9bb2` | Silver    |
| 13  | `#b99600` | Gold      |
| 14  | `#72b9ff` | Sky       |
| 15  | `#ff4ab1` | Pink      |
| 16  | `#9a6900` | Bronze    |
| 17  | `#98ff00` | Lime      |
| 18  | `#ff28fd` | Magenta   |
| 19  | `#b0a5ff` | Lilac     |
| 20  | `#963f1f` | Brown     |
| 21  | `#829126` | Olive     |
| 22  | `#00fecf` | Aqua      |
| 23  | `#ffa530` | Amber     |
| 24  | `#ff3465` | Rose      |
| 25  | `#91318f` | Plum      |

Color names compare case-insensitively; a color outside the palette has no name.

- _Pick_: pool = palette colors not used (case-insensitive) by any route in the store
  (temp routes included); empty pool → whole palette; index =
  `min(|pool| − 1, floor(Math.random() × |pool|))`. A pick happens whenever the preview is
  computed: entering the tab, selecting a group, reload, and after a create.
- _Change color_: the next palette color after the current one, wrapping; a color not in
  the palette → the first. Used colors are not skipped. The override is cleared on group
  change, reload, tab change and after a successful create.
- The committed line gets exactly the shown color. `textColor` is not set.

**F3.6 Create.** Action button **Create line**, enabled when not busy and the effective
path has ≥ 2 stations. Pipeline P2 (§6). Status `Creating…` during the run.

| Outcome                                                            | UI                                                                                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Refused (route/track edit open ⟨D7⟩, or the network changed ⟨D12⟩) | the P1 statuses of F2.5                                                                                                                                |
| Created                                                            | toast `Line created!`; status cleared; success screen; fork choices and color override cleared                                                         |
| No turnaround at a terminus (F9.1)                                 | status `Trains can't turn back at <stations>. Add a crossover next to it, or draw it with Auto crossovers on, then try again.`; choices and color kept |
| Not created                                                        | status `Could not create the line.`                                                                                                                    |
| Exception                                                          | status `Error: <message>`                                                                                                                              |

Then busy off and refresh.

**F3.7 Success screen.** Content replaced by centered `Line created successfully!`
(semibold). The action button reads **Create another line** (always enabled while not
busy): it hides the screen, clears the selection and refreshes (auto-selection then picks
the first group). The screen does not jump to the next group and the map stays clear.

**F3.8 Leftovers.** Group stations not taken stay orphans and appear as group(s) after
the refresh.

### F4 — Automatic service

Pipeline P3 (§6), run after a successful create/extend and by F5.3/F6.4. The game spawns
and withdraws trains by itself to follow a route's schedule while the game runs; the mod
only writes the schedule and makes sure the stock exists ⟨D4⟩ ⟨V4⟩.

**F4.1 Gates.** Nothing happens when **Auto trains** is off, when the route is not in the
store, or when its cycle ≤ 0. Any exception is logged (`provisionService`) and swallowed;
it never fails the action that called it.

**F4.2 Service** = the route's own service (F6) if any, else the save-wide settings.

**F4.3 Train length.** Type stats: the object `getTrainType(type).stats` (missing
`trainType` → `heavy-metro`); the §11 fallback replaces it only when the API is missing,
throws or returns no `stats`; a missing field counts as 0. Allowed maximum =
`maxCars`, further limited by the smallest `maxCars` of the route's stations that define
one ⟨D27⟩. Length = the service's cars clamped to `[minCars, allowed maximum]` (a bound
that is 0 is not applied), then lowered to a multiple of `carsPerCarSet` when that is

> 1 (not below `minCars`). Changing the length does not change the cycle (the game only
> re-times a route when its stops or tracks change).

**F4.4 Schedule.** `count(h) = max(1, ceil(cycle / (max(1, h) × 60)))` ⟨D23⟩;
`cap = floor(tphLimit × cycle / 3600)` when `tphLimit > 0`, else unbounded, and each count
is lowered to `max(1, cap)` ⟨D24⟩; then `high = count(peak)`, `medium = min(high,
count(midday))`, `low = min(medium, count(offPeak))`, `veryLow = min(low, count(night))`.
When the route is in timetable mode (`timetableSchedule.mode === "timetable"`), also set
each period's `headwaySeconds` from the matching headway × 60 — `am-peak`, `pm-peak` →
peak; `midday` → midday; `early-morning`, `early-night` → off-peak; `night` → night;
any other id → off-peak ⟨D26⟩.

**F4.5 Write.** One `setRoutes(routes', false)` where `routes'` is the fresh routes array
with this route replaced by `{ …route, carsPerTrain, trainSchedule, timetableSchedule? }`
⟨D27⟩.

**F4.6 Free cars.** Type T; `carSet = carsPerCarSet || 1`; `cars_r` = this route's allowed
maximum (F4.3) for this route, `carsPerTrain || carSet` for the others.

- Without yards: `need = ceil(max over periods of Σ_{store routes r of type T} schedule_r
[period] × cars_r)` (temp routes included; night = `veryLowDemand ?? lowDemand`; no
  schedule counts 0).
- With `yardsEnabled`: `need = ceil(Σ_{real routes r of type T} max-period count_r ×
cars_r)` ⟨D25⟩.
  `have = ownedCarsByType[T] || 0`. If `need > have`, `δ = need − have`:
  `m = money`; store `setMoney(m + δ × (carCost || 2 700 000) + 1)`; `buyTrains(δ, T)`;
  **always** (even if it throws) store `setMoney(m)` ⟨V3⟩. The purchase still appears as a
  `trainPurchase` expense in the game's finances ⟨D29⟩. Errors logged as
  `ensureCarInventory`.

**F4.7 Free fleet cap.** `required = max(|store.trains|, ceil(max over periods of Σ_{store
routes} schedule[period]))` (with yards: `Σ_{real routes} max-period count`); if
`ownedTrainCount < required`, `setOwnedTrainCount(required)`. Never lowers it. Errors
logged as `ensureTrainCapacity`.

**F4.8 Yards.** When `yardsEnabled` and the route has neither `yardId` nor a non-empty
`yardAssignments`, the game runs no train on it. The mod does not assign yards; the
calling action adds `<label> has no yard — assign one in the line panel for its trains to
run.` to its status ⟨D25⟩.

### F5 — Service settings (Settings tab, per save)

**F5.1 Controls**, top to bottom:

1. Toggle **Auto trains** + note (on/off texts in §8).
2. Toggle **Sort lines by name** + note (§8).
3. Section heading **Trains** (uppercase, tracking-wide, muted): number field **Cars per
   train** (1–15) + note §8 ⟨D11⟩.
4. Section heading **Headways**: number fields **Peak**, **Midday**, **Off-peak**,
   **Night** (1–240, suffix `min`) + note §8 ⟨D17⟩.
5. Button **Reset to defaults**, full width, enabled only when the settings differ from
   the defaults in any field, or any per-line service exists.
   With Auto trains off, the five number fields are disabled (`opacity-50`).

_Toggle_: a row (`bg-primary/5`, bordered) with the label on the left (semibold) and a
switch on the right: track 36 × 20 px, knob 16 px inset 2 px, knob slides with
`left 150ms ease`; `role="switch"`, `aria-checked`, `aria-label` = label. On = `bg-primary`,
off = `bg-primary/20`.

_Number field_: label left, right-aligned numeric input (step 1, `min`/`max` set) and an
optional suffix. The typed text is local; **on every keystroke** whose trimmed text is non-empty and `Number(text)` is an
integer within range, the value is reported (so typing `15` reports `1` then `15`). Other
text is held without reporting. Leaving the field restores the last reported value. An
external value change replaces the text.

**F5.2 Saving.** Every reported change saves immediately (sanitized, F5.5) and then runs
F7. **Reset to defaults** saves the defaults for this save (clearing its per-line services)
without confirmation, then runs F7.

**F5.3 Apply to every line.** Action button **Apply to every line**, enabled when not busy,
Auto trains is on and the city has real lines. Pipeline P4. Status `Applied to 1 line` or
`Applied to <N> lines` (N = real lines in the store, untimed ones included). Then refresh.

**F5.4 Persistence — per save** ⟨D2⟩ ⟨V5⟩.

- _Where_: the API's per-mod storage, through the `storage = API.storage.scoped()` handle
  captured at startup. Keys:
  - `session:<sessionId>` → the settings object below;
  - `sessions` → `{ "<sessionId>": <last used, epoch ms> }`; when it holds more than 100
    sessions, the least recently used are deleted together with their `session:` keys.
- _Shape_:

```json
{
  "autoTrains": true,
  "carsPerTrain": 10,
  "headwayMinutes": { "peak": 5, "midday": 15, "offPeak": 30, "night": 60 },
  "serviceByRoute": {
    "<routeId>": {
      "carsPerTrain": 8,
      "headwayMinutes": { "peak": 4, "midday": 10, "offPeak": 20, "night": 40 }
    }
  },
  "sortLinesByName": true
}
```

- _Binding_: `bind()` reads `sessionId = API.gameState.getGameSessionId()`; null → stay
  unbound. If it differs from the bound id: the in-memory settings become the defaults,
  then `storage.get("session:" + sessionId)` replaces them (sanitized) when present, and
  the `sessions` index is touched. Called from `onGameInit` (new game: nothing is found,
  so the defaults apply) and `onGameLoaded` (save: the restored id), and lazily before any
  read or write whose current session id differs from the bound one. **Never** bind in
  `onCityLoad` (during a load it still carries a throwaway id).
- `onGameEnd`: finish the pending write, then unbind and drop the in-memory settings.
- Every change is written to `session:<bound id>` right away (fire and forget; failures
  logged as `saveServiceSettings`; read failures as `loadServiceSettings`, then defaults).
- While unbound or loading, the Settings and Per-line tabs show `Loading this save's
settings…` in place of their content and every action button is disabled.
- A new game therefore never sees another game's settings, and the legacy
  `localStorage["autolines-service-settings"]` of older builds is never read.
- Limits (game behavior): "Save as" and autosaves of one playthrough share its session id,
  so they share the settings; a save written by a game version without session ids gets a
  new id on every load until it is saved again.

**F5.5 Sanitizing** (on read, and on every save):

- Not an object → all defaults.
- Booleans: kept only if boolean, else default.
- A number field: kept only if a finite number, then rounded and clamped (cars 1–15,
  headways 1–240), else default (for per-line values the default is the sanitized
  save-wide value).
- `serviceByRoute`: not an object → `{}`; entries with an empty key or a non-object value
  dropped.

### F6 — Per-line service (Per line tab)

**F6.1 Picker.** All real lines from `API.gameState.getRoutes({ includeTempRoutes: false })`, label `Line <bullet>`
⟨D1⟩. Empty: `No lines in this city.` Changing the line clears the draft and the status.

**F6.2 Fields.** **Cars per train** (1–15) and the four headways (1–240, `min`), showing
the draft if any, else the line's configured service (own, else save-wide). Every
reported change replaces the draft. A draft exists after any reported change, even back
to the same value ⟨D9⟩.

**F6.3 Notes** (below the fields):

- `This line runs on its own service — it keeps it when the line is extended.` or
  `This line follows the save-wide settings.`
- `Today it runs <c>-car trains every <p> / <m> / <o> / <n> min — a period is served by
whole trains over the round trip, so it lands near the figure asked for.` where
  `c = route.carsPerTrain ?? configured cars` and each headway =
  `clamp(round(cycle / count / 60), 1, 240)` from the route's own schedule (night count =
  `veryLowDemand ?? lowDemand`), falling back to the configured headway when the count is
  missing or 0; all fall back when cycle ≤ 0 or there is no schedule. It reflects changes
  made in the game's own UI.

**F6.4 Apply.** Action button **Apply to Line <bullet>** (rebuild: `Apply to <line
label>` ⟨D1⟩; `Apply` when no line is selected), enabled when not busy, a line is selected, a draft exists and Auto trains is on.
Pipeline P5. Status `Line <bullet> rescheduled` on success, otherwise `The game has not
timed this line yet.` ⟨D10⟩. Then the draft is cleared, the displayed settings reloaded
and the tab refreshed.

### F7 — Keep the line list sorted

Pipeline P6, run when **Sort lines by name** is on, after: a successful create, a
committed extend, P4, a successful P5, and every settings save or reset. The game's line
list is the routes array grouped by color in first-appearance order, so sorting the array
sorts it; lines sharing a color stay grouped.

### F8 — Map preview overlay

- One GeoJSON source `autolines-preview` (FeatureCollection: a `LineString` per polyline
  with ≥ 2 points, a `Point` per station) and three layers, created on the first draw and
  never removed:
  - `autolines-preview-glow` (line, LineString only, round cap/join, blur 8): width and
    opacity pulse as `w = 13.5 + 13.5 × k`, `o = 0.15 + 0.45 × k`,
    `k = (sin(2π t / 1800 ms) + 1) / 2`, driven by `requestAnimationFrame` timestamps;
  - `autolines-preview-line` (line, LineString only, round cap/join, width 4.5, opacity
    0.95);
  - `autolines-preview-dots` (circle, `Point` only, radius 5, white stroke 2).
    Layers are added on top of the style in the order glow, line, dots (dots on top). Colors of
    all three are set to the preview color on every draw. An existing dots layer gets its
    Point filter re-applied.
- _Show_: replace the pending drawing and draw. If reading the source throws, or the style
  isn't loaded for a first draw, or adding throws, retry after 120 ms, at most 25 times
  per show. The map instance is fetched on every attempt (it is replaced on city load); when
  `getMap()` returns nothing the attempt ends silently, without a retry.
- _Clear_: drop the pending drawing, stop the pulse, set the source to an empty collection
  (ignoring errors). The pulse also stops by itself when nothing is pending or the glow
  layer is gone.
- Shown for the Extend plan (F2.6) and the New-line effective path (F3.4, preview color;
  only when ≥ 2 stations). Cleared on any change of tab, selection, plan, choices, color
  or success screen before redrawing, when nothing is drawable, on the success screen,
  and on panel close.
- MUST NOT create a route or change store state.

### F9 — Integrity and safety

**F9.1 Turnarounds** ⟨D30⟩. The mod never draws track. The game decides whether trains can
turn: the build always goes to the dry run (F9.2). When the dry run fails and some new
terminus fails §4.11, the result is _no turnaround_ — nothing is committed, a generated
route is deleted — with the status `Trains can't turn back at <stations>. Add a crossover next to it, or draw it with Auto crossovers on, then try again.` (`<stations>` = the station names joined as
`A`, `A and B`, `A, B and C`; `it` becomes `them` for more than one). Otherwise a failed
dry run is the plain failure of the pipeline, with the game's own toast. A player with
**Auto crossovers** on gets the crossovers from the game while drawing the stations; one
with it off places them where they want. Each new terminus is laid on a platform trains
can turn back from (§7.1 `terminus`).

**F9.2 Build by explicit sequence** ⟨V1⟩ (§7.2, §7.3) through `applyRouteStNodesChange`: a dry
run first, then the commit, both with `clampSchedule: true`, then a **read-back** (the
licence gate reports success without committing) ⟨D6⟩. No preview is opened, so the game
is not paused, no "Unsaved Route Changes" modal can appear and no temp route is made by
the mod.

**F9.3 Temp routes and trains belong to the game** ⟨D21⟩. The mod MUST NOT remove temp
routes or trains: temp routes now also link yard-parked trains, and the game itself drops
empty temp routes, temp routes whose parent is gone, and trains whose route is missing.
`deleteRoute` is used only on the mod's own new route, which has no trains.

**F9.4 Saves.** The mod writes no track (F9.1). 1.8.0 keeps group-less
tracks that a route still uses and no longer drops routes with missing tracks (it marks
them disrupted), so the mod installs no save-load hook ⟨D22⟩.

**F9.5 Fallback flow guard.** Only for the fallback build flow (§7.6): game 1.8.0 shows
the "Unsaved Route Changes" dialog while a preview is open and the UI's `userAction` is not
`draw-line-track`. `userAction` lives in a React context: from the element `[title="Auto
Lines"]` (fallback `document.body`) read its React fiber (own property starting with
`__reactFiber`), walk `.return` up to 500 steps to a fiber whose `memoizedProps.value` has
a function `setUserAction` and a `userAction` key; call `setUserAction(value)` —
`"draw-line-track"` before opening the preview, `"none"` after it is committed or
discarded. Best effort.

**F9.6 Version tolerance.** Coordinate keys computed as the game does (§4.1); every API
and store member feature-detected; the turnaround check follows the game's own hint rule
(§4.11).

**F9.7 Concurrent edits** ⟨D7⟩. Extend and Create are refused while the player has a route
edit (`store.previewRoute` non-null) or a track edit session (`store.trackEditSession`
non-null) open. A build in progress completes even if the panel closes.

**F9.8 Pause.** The primary flow never pauses. The fallback flow restores the pause state
the game had before it ⟨D14⟩.

**F9.9 One save at a time.** Settings are bound to the session (F5.4); a panel opened in a
new game shows that game's state only.

### F10 — Distribution

- Manifest (`manifest.json`): `id: "auto-lines"`, `name: "Auto Lines"`, `description`,
  `version` (X.Y.Z), `author: { name }`, `main: "index.js"`,
  `dependencies: { "subway-builder": ">=1.4.0" }`.
- Release assets on the GitHub release tagged `vX.Y.Z`: `auto-lines-<version>.zip` (flat:
  `index.js` and `manifest.json` at the archive root, no folder, no macOS extras) and the
  standalone `manifest.json`.
- Packaging MUST refuse to produce assets unless: `id`, `name`, `version`, `main` are
  non-empty strings; `author.name` is a non-empty string; `dependencies["subway-builder"]`
  is a string; `id` matches `^[a-z0-9]+(-[a-z0-9]+)*$`; `version` matches
  `^v?\d+\.\d+\.\d+`; `main` equals the bundle file name.
- Install: Railyard, or unpack into `<game data>/mods/auto-lines/`, then enable in
  Settings → Mods and restart. The game itself requires only `id`, `name`, `version`
  (`main` defaults to `index.js`) and does not check `dependencies` — Railyard does.
- Releases: Release Autopilot keeps a release PR on `main`; merging it bumps
  `package.json` and `manifest.json` together, tags and publishes; a publish job builds and
  uploads both assets.

### F11 — Developer workflow (macOS)

| Command                                              | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| build                                                | Bundle to `dist/index.js` (IIFE, ES2022, browser, not minified, first line `//# sourceURL=auto-lines`); `--watch` rebuilds.                                                                                                                                                                                                                                                                                                                    |
| install-mod                                          | Build, then copy `index.js` + `manifest.json` into `$SB_DATA_DIR/mods/auto-lines/` (default `~/Library/Application Support/metro-maker4`); fail if the data dir or build is missing.                                                                                                                                                                                                                                                           |
| debug                                                | `pkill -9` every instance of `$SB_APP/Contents/MacOS/<name>` (default `/Applications/Subway Builder.app`), wait (≤ 25 × 0.2 s) until `pgrep` finds none, launch the binary directly with `DEBUG_PROD=true`, `SB_CONTROL=1`, `--control` and `--remote-debugging-port=$SB_DEBUG_PORT` (default 9222), log to `logs/debug-<timestamp>.log`. A graceful quit MUST NOT be used (it leaves a hidden "Save progress?" dialog and a second instance). |
| inspect `'<expr>'`                                   | Over CDP, evaluate `JSON.stringify(<expr>)` in the page target whose URL contains `index.html` (else the first page), awaiting promises; print the value or `ERR: <message>`. `--file <path>` evaluates the file verbatim. Requires Node 22+.                                                                                                                                                                                                  |
| package                                              | Build, validate the manifest (F10), write the two assets to `dist/release/`.                                                                                                                                                                                                                                                                                                                                                                   |
| play                                                 | install-mod then debug.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| control `--status` \| `--tools` \| `<tool> '<json>'` | Call the game's agent-control server (port and token from `control.json`; `debug` launches the game with `--control`).                                                                                                                                                                                                                                                                                                                         |

Live iteration: install-mod, then `API.reloadMods()` (it clears every mod's hooks and UI,
re-runs the enabled mods and replays the lifecycle hooks). Re-injecting the bundle with
`inspect --file dist/index.js` re-registers the panel in place but **adds a second set of
hook subscriptions**; use it only for quick UI checks and restart the game afterwards.
Unit tests fake every game surface; behavior is only proven live (§12).

---

## 6. Pipelines

Steps run in order; each failure branch is named.

### P1 — Extend (`route`, `plan`, `choices`)

1. `store.previewRoute` or `store.trackEditSession` non-null → status `Finish or discard
your route or track edit first.`, stop ⟨D7⟩.
2. Re-plan from the fresh store; if the plan differs from the one shown (F2.7), refresh and
   stop ⟨D12⟩.
3. No station is passed without stopping and no endpoint has a non-empty chain → result
   _nothing to add_.
4. `seq` = the platform ids of the route's fresh `stNodes`, filled in (§7.3a), with every
   endpoint's chain spliced in (§7.3); remember `before` = its current distinct platform ids.
5. Map `seq` to platform objects from the fresh `store.stNodes`;
   `applyRouteStNodesChange(route.id, seq, { clampSchedule: true, dryRun: true })`;
   `success` false → result _no turnaround_ when `stranded(last station of every non-empty
chain)` (§4.11) is non-empty (F9.1), else _did not grow_ (the game has shown its reason).
6. Same call without `dryRun`; `success` false → _did not grow_.
7. Read the route back: grew ⇔ it exists and has more distinct platform ids than `before`
   → _committed_, else _did not grow_ (licence gate ⟨V7⟩).
8. If committed: P3 for the route, then P6.
   A throw in 4–8 reaches the UI as `Error: <message>`.

### P2 — Create (`path`, `color`)

1. `|path| < 2` → false. Step 1 of P1 (same status); re-scan the group and re-plan: if the
   group is gone or its effective path changed, refresh and stop ⟨D12⟩.
2. `seq` = the platform ids of the new-line sequence (§7.2).
3. `route = generateRoute({ customBullet: next bullet (§7.4), customColor: color,
customShape: "square", customFullName: "Line <bullet> - <color name>" })` — the name
   from F3.5; no `customFullName` when the color has none ⟨D31⟩; missing action or no result → throw `generateRoute is
unavailable`. Map `seq` to platform objects from the fresh `store.stNodes`.
4. Dry run as P1 step 5; failure → `deleteRoute(route.id)`, then _no turnaround_ when
   `stranded([path[0], path[last]])` (§4.11) is non-empty (F9.1), else false.
5. Commit as P1 step 6; failure → `deleteRoute(route.id)`, false.
6. Read back: fewer than 2 distinct stations → `deleteRoute(route.id)`, false.
7. P3; P6 (never throws ⟨D20⟩); true.
   A throw in 4–7 → `deleteRoute(route.id)` (ignoring errors) and rethrow.

### P3 — Provision service (`routeId`) — F4

1. Auto trains off → stop. 2. Route missing or cycle ≤ 0 → stop. 3. Service (F4.2).
2. Length (F4.3). 5. Schedule (F4.4). 6. Write (F4.5). 7. Free cars (F4.6).
3. Free fleet cap (F4.7). 9. Yard note (F4.8). Exceptions: log, stop.

### P4 — Apply to every line

Real routes from the **store**, in array order: P3 for each (each swallows its own errors;
untimed lines are skipped by P3); then P6; return the count of real routes.

### P5 — Apply per-line service (`routeId`, `service`)

1. Route missing from the store → _failed_.
2. `next` = this save's settings with this route's service set — or **removed** when
   `service` equals the save-wide cars and all four headways.
3. Prune `serviceByRoute` to ids present in the store's routes (temp included); save.
4. Cycle ≤ 0 → _saved, untimed_.
5. P3; P6; _applied_. Any exception → log `applyLineService`, _failed_.
   Statuses: `<label> rescheduled` · `Saved — it applies once the game has timed this line.` ·
   `Could not apply the service to <label>.` ⟨D10⟩

### P6 — Sort lines

1. Sorting off → stop.
2. `sorted` = real routes sorted by display key (`fullName` when non-empty, else `bullet`, else `""`) with
   `Intl.Collator(undefined, { numeric: true, sensitivity: "base" })` (stable), followed
   by temp routes in their current order.
3. Same ids in the same order → stop. Else `setRoutes(sorted, false)`.
   Any exception is caught and logged as `sortLines` ⟨D20⟩.

## 7. Primitives

### 7.1 Platform choice

- `next(p, T)` = `forward(p, T)`; else the first platform of `T`.
- `back(S, keep, T, from)` — the return platform at `S`, coming from platform `from`, going
  on to station `T`: among the platforms `q ≠ keep` of `S`, the first in
  `adjacentPlatforms(from)` with `forward(q, T)` defined; else the first with `forward(q, T)`
  defined; else the first in `adjacentPlatforms(from)`; else the first platform `≠ keep`;
  else `keep` (single-platform station). Without `from`, the reachability filters are
  skipped ⟨D35⟩.
- `terminus(p, T, r)` — the platform a line ends on at station `T`, reached from `p`, whose
  trains must then get back to the return platform `r(t)` computed from each candidate `t`:
  the first platform `t` of `T` in `adjacentPlatforms(p)` order whose own
  `adjacentPlatforms` contains `r(t)`; else `next(p, T)`. A platform that is reachable but a dead end (a one-way lane into an express or quad
  station) is skipped ⟨D34⟩.
- `starts(S, T)` = every platform `p` of `S` with `forward(p, T)` defined, in order; else
  the first platform of `S` alone.
  "Else" fallbacks let the game decide: an unpathable choice makes the dry run fail with the
  game's own explanation.

### 7.2 New-line sequence (`path = s1 … sn`, n ≥ 2)

For a start platform `o1`: outbound `o(i+1) = next(oi, s(i+1))` up to `o(n−1)`, then the
terminus `on = terminus(o(n−1), sn, t ↦ back(s(n−1), o(n−1), s(n−2), t))` (`o1` when n = 2);
return `ri = back(si, oi, s(i−1), from)` for `i = n−1 … 2`, where `from` is `on` for the first
return platform and the previous return platform after it. Sequence: `[o1, o2, …, on, r(n−1), …, r2, o1]` (n = 2: `[o1,
o2, o1]`). Try every `o1` of `starts(s1, s2)` in order and take the first sequence whose
platform before the closing `o1` has `o1` in its `adjacentPlatforms` (trains can turn back
at `s1` too); when none does, the first sequence built.
Every middle station appears twice and each terminus once.

### 7.3a Stations passed without stopping (`route`)

For each leg `i` (`0 … |stNodes| − 2`) whose `route.stCombos[i]` has `startStNodeId =
stNodes[i].id` and `endStNodeId = stNodes[i+1].id` (other legs, and routes without
`stCombos`, contribute nothing): walk `stCombos[i].path` in order, map each edge's
`trackId` to the platform listing it in its `trackIds`, and keep the platforms whose
station is not a stop of the route, not a pocket station and whose platform is not a yard
(`isYard`); per leg keep only the first platform of each station. Those are the platforms
the trains already run through on that leg. _Filled-in route_ = `stNodes` with each leg's
kept platforms inserted after `stNodes[i]`, in path order; the build uses exactly those
platforms, so both directions keep their own tracks.

### 7.3 Splice (`route`, terminus `T`, chain `c1 … ck`)

On the open cycle `L = stNodes[0 … last−1]`:

1. `R` = the maximal run of consecutive entries (cyclically) that belong to `T`. Rotate `L`
   so that `R` does not wrap. `x` = the station of the entry just before `R`.
2. `in` = the first entry of `R`.
3. Outbound: `a1 = next(in, c1)`, `a(j+1) = next(aj, c(j+1))`, except the last: `ak =
terminus(a(k−1), ck, t ↦ b(k−1) from t)` (`terminus(in, c1, t ↦ out from t)` when k = 1).
4. Return: `bj = back(cj, aj, c(j−1), from)` for `j = k−1 … 1` (with `c0 = T`), where `from` is
   `ak` for `b(k−1)` and the previous return platform after it.
5. `out` = the last entry of `R` when `|R| ≥ 2`, else `back(T, in, x, b1)` (`ak` when k = 1).
6. Replace `R` with `[in, a1, …, ak, b(k−1), …, b1, out]` and close the cycle again
   (append its first entry).
   The new terminus `ck` appears once; `T` becomes a through-station. With two plan endpoints,
   splice them one after the other, in endpoint order. The new terminus `ck` is the station
   §4.11 checks.

### 7.4 Next bullet

The smallest positive integer that no real route's `parseInt(bullet, 10)` equals
(`"10X"` counts as 10; unparseable bullets are ignored) ⟨D32⟩: a deleted line's number is
reused before the count grows. Passed to `generateRoute` with the color, so it is honored.

### 7.5 Pruning per-line services

Only `serviceByRoute` of the bound session is pruned (P5 step 3).

### 7.6 Fallback build flow (game's own route editor)

Used only if `applyRouteStNodesChange` is unavailable. Record `paused = API.gameState
.isPaused()`; guard _begin_ (F9.5); `setManualRouteOrdering(true)`; `setPreviewRoute({
…route })`; `clearPendingStNodeChanges()`; for each platform of `seq` (closing duplicate
excluded) that is not already in the route, `changePreviewRoute({ stNodeId, action:
"add" })`; `await batchPreviewRouteUpdates()` once (it never throws; failures show a red
"Can't change route" toast and leave the preview unchanged); `confirmRouteChange({
clampSchedule: true })`; on `success` false call `discardPreviewRoute()`; guard _end_;
`API.actions.setPause(paused)` ⟨D14⟩; read back as P1 step 7. Manual ordering appends the
added platforms at the end of the loop, so this flow can only express a whole new sequence
for a **new** route; for an extension it removes every platform (`action: "remove"`) and
adds `seq` in order, as the game's own route-stops tool does.

## 8. User-facing text (authoritative)

The first table is today's text. A rebuild uses it with the replacements of §8.1 applied.

| Where                     | Text                                                                                                                                                                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Window                    | title/tooltip `Auto Lines`                                                                                                                                                                                                                                                                   |
| Tabs                      | `Extend` · `New line` · `Per line` · `Settings`                                                                                                                                                                                                                                              |
| Reload                    | `↻` (aria-label/title `Reload options`)                                                                                                                                                                                                                                                      |
| Extend empty              | `No lines in this city.` / `No line can be extended right now.`                                                                                                                                                                                                                              |
| Extend no action          | `No extension possible for this line.` ⟨D15⟩                                                                                                                                                                                                                                                 |
| Extend fork               | `Fork after <station>:` · `— Don't extend —` · `→ <terminus>`                                                                                                                                                                                                                                |
| Extend list tag           | `New`                                                                                                                                                                                                                                                                                        |
| Extend button             | `Extend`                                                                                                                                                                                                                                                                                     |
| Extend status             | `Applying…` · `Pick a branch at the fork.` · `Line extended` · `Could not extend.` · `Trains can't turn back at <stations>. Add a crossover next to it, or draw it with Auto crossovers on, then try again.` · `Error: <msg>`                                                                |
| Extend toast              | `Line extended!`                                                                                                                                                                                                                                                                             |
| New empty                 | `No stations without a line.`                                                                                                                                                                                                                                                                |
| New fork                  | `Continue from <junction> to:` · `— Don't continue —` · `→ <end>`                                                                                                                                                                                                                            |
| New preview               | `Change color` (title `Change the line color`) · `<N> stations` · `Could not form a line.`                                                                                                                                                                                                   |
| New busy                  | spinner `Creating line…` · status `Creating…`                                                                                                                                                                                                                                                |
| New buttons               | `Create line` · `Create another line`                                                                                                                                                                                                                                                        |
| New result                | `Line created successfully!` · toast `Line created!` · `Could not create the line.` · `Trains can't turn back at <stations>. Add a crossover next to it, or draw it with Auto crossovers on, then try again.` · `Error: <msg>`                                                               |
| Per line empty            | `No lines in this city.`                                                                                                                                                                                                                                                                     |
| Per line fields           | `Cars per train` · `Peak` · `Midday` · `Off-peak` · `Night` · suffix `min`                                                                                                                                                                                                                   |
| Per line notes            | `This line runs on its own service — it keeps it when the line is extended.` · `This line follows the save-wide settings.` · `Today it runs <c>-car trains every <p> / <m> / <o> / <n> min — a period is served by whole trains over the round trip, so it lands near the figure asked for.` |
| Per line button / status  | `Apply to Line <bullet>` (`Apply`) · `Line <bullet> rescheduled` · `The game has not timed this line yet.` ⟨D1⟩ ⟨D10⟩                                                                                                                                                                        |
| Settings toggles          | `Auto trains` · `Sort lines by name`                                                                                                                                                                                                                                                         |
| Auto trains note          | on: `Every line the mod builds or extends gets trains, the cars they need, and the schedule below.` off: `Lines are built and extended without trains — run them yourself from the game's line panel.`                                                                                       |
| Sort note                 | on: `The game's line list is put back in name order whenever the mod changes the network. Lines sharing a colour stay grouped together, as the game groups them.` off: `The line list keeps the order you gave it — the mod never reorders it.`                                              |
| Settings headings         | `Trains` · `Headways`                                                                                                                                                                                                                                                                        |
| Cars note                 | `Capped at what the line's train type takes.` ⟨D11⟩                                                                                                                                                                                                                                          |
| Headways note             | `How often a train runs in each period. The trains needed follow from the line's round trip, so a longer line gets more of them. A line given its own headways in the Headways tab keeps them.` ⟨D17⟩                                                                                        |
| Settings buttons / status | `Reset to defaults` · `Apply to every line` · `Applied to 1 line` / `Applied to <N> lines`                                                                                                                                                                                                   |
| Line label                | `Line <bullet>` ⟨D1⟩                                                                                                                                                                                                                                                                         |
| Group label               | `<A> ↔ <B>` (fallback `<name1>, <name2>`)                                                                                                                                                                                                                                                    |
| Console                   | `SubwayBuilderAPI not found!` · `internal store not found — mod disabled.` · `api.ui.addFloatingPanel / React unavailable — mod disabled.` · `mod loaded.` · `could not install the <name> hook:` (all prefixed `[AutoLines]`)                                                               |

### 8.1 Rebuild copy changes

| Decision | Today                                                                             | Rebuild                                                                                                                                               |
| -------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1       | `Line <bullet>` in pickers, `Apply to Line <bullet>`, `Line <bullet> rescheduled` | the line label (glossary): `<label>`, `Apply to <label>`, `<label> rescheduled`                                                                       |
| D7       | —                                                                                 | `Finish or discard your route or track edit first.` (status, Extend and New line)                                                                     |
| D10      | `The game has not timed this line yet.`                                           | `Saved — it applies once the game has timed this line.` · new failure status `Could not apply the service to <label>.`                                |
| D11      | `Capped at what the line's train type takes.`                                     | `Held to what the line's train type and stations allow.`                                                                                              |
| D12      | —                                                                                 | `The network changed — check the plan and try again.` (status, Extend and New line)                                                                   |
| D15      | `No extension possible for this line.`                                            | removed                                                                                                                                               |
| D25      | —                                                                                 | `<label> has no yard — assign one in the line panel for its trains to run.` (appended to the status of Create, Extend and both Apply actions)         |
| D2       | —                                                                                 | `Loading this save's settings…` (Settings and Per line, while the save's settings load)                                                               |
| D31      | —                                                                                 | `Line <bullet> - <color name>` (the `fullName` of every new line, e.g. `Line 1 - Blue`)                                                               |
| D30      | —                                                                                 | `Trains can't turn back at <stations>. Add a crossover next to it, or draw it with Auto crossovers on, then try again.` (status, Extend and New line) |
| D17      | `… A line given its own headways in the Headways tab keeps them.`                 | `… A line given its own service in the Per line tab keeps it.`                                                                                        |

## 9. Visual constants

`#3b82f6` fallback line color · `#f0c040` fork prompt · station dot fill
`var(--background, #15171c)` · addition row `rgba(127,127,127,.14)`.

## 10. Persistence summary

| Where                                      | Owner                                                                                      | Content                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ | ---------------------------------- |
| API storage `session:<sessionId>`          | the mod                                                                                    | F5.4 settings of one save          |
| API storage `sessions`                     | the mod                                                                                    | session index, at most 100 entries |
| `localStorage["floating-panel-autolines"]` | the game (written only while the panel is open; never clamped on read — the mod clamps it) | `{x, y, width, height}`            |

## 11. Constants

| Name                                       | Value                                                                                                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Defaults (new save)                        | auto trains on · sort on · 10 cars · 5 / 15 / 30 / 60 min · `serviceByRoute` `{}`                                                                      |
| Ranges                                     | cars 1–15 · headways 1–240 min                                                                                                                         |
| Panel                                      | 500 × 700 default · 320 × 380 min · 8 px margin                                                                                                        |
| Fallback train type (`heavy-metro`, 1.8.0) | minCars 5 (2 with the beta "flexible car counts") · defaultCars 5 · maxCars 15 · carsPerCarSet 1 · carCost 2 700 000 · tphLimit 42 · carLength 18.35 m |
| Coordinate precision                       | `COORD_PRECISION` 6 unless a mod changed it                                                                                                            |
| Planar scale                               | 102 000 m/° lng · 111 000 m/° lat                                                                                                                      |
| Detour ratio                               | 1.6                                                                                                                                                    |
| Direction sample                           | 120 m                                                                                                                                                  |
| Overlay                                    | width 4.5 · glow 13.5–27 · opacity 0.15–0.6 · period 1800 ms · dot r 5 / stroke 2 · retry 120 ms × 25                                                  |
| Guard fiber walk (fallback flow)           | 500 steps                                                                                                                                              |
| Sessions kept                              | 100                                                                                                                                                    |
| Demand period by hour (game)               | 0–2 night · 3–5 off-peak · 6 midday · 7–9 peak · 10–15 midday · 16–18 peak · 19 midday · 20–22 off-peak · 23 night                                     |

## 12. Worked examples and acceptance

### 12.1 Fixture convention

- Positions are grid units: `(e, n)` ↦ coordinate `[e × 0.01, n × 0.01]` degrees, so one
  unit is ≈ 1.02 km east and ≈ 1.11 km north under §4.5.
- Each station `s` has platforms `s#1` at `n + 0.00002°` (listed first in `stNodeIds`) and
  `s#2` at `n − 0.00002°`, both orphan unless a line is given. Station name = id in upper
  case (`d2` → `D2`).
- `store.stations` lists stations in the order they are written in the example; for New
  line the group's station order is that same order.
- A link `a–b` lays two reversible straight tracks, `a#1–b#1` then `a#2–b#2`, each adding
  an edge in both directions. Each vertex's edges are stored in creation order, i.e. in
  link order. A link "bowing through (x, y)" is one track whose middle vertex is that
  point (not a graph vertex). No other track exists (no crossovers).
- Lines are written as their platform list.
  These are the expected outputs of the rules above; they mirror the current unit tests.

### 12.2 Extend

Lines are written as closed platform sequences.

| #   | Network                     | Line                  | Expected plan → resulting sequence                                                                            |
| --- | --------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------- |
| E1  | a(0,0)–b(1,0)–c(2,0)–d(3,0) | `a#1 b#1 a#1`         | one endpoint **b**; auto C, D → `a#1 b#1 c#1 d#1 c#2 b#2 a#1`                                                 |
| E2  | same                        | `b#1 c#1 b#1`         | endpoints b (auto A) then c (auto D) → after b: `b#1 a#1 b#2 c#1 b#1`; after c: `b#1 a#1 b#2 c#1 d#1 c#2 b#1` |
| E3  | same                        | `a#1 b#1 c#1 b#2 a#1` | b is never an endpoint; c: auto D → `a#1 b#1 c#1 d#1 c#2 b#2 a#1`                                             |
| E4  | a–b only                    | `a#1 b#1 a#1`         | no endpoint, no action                                                                                        |
| E5  | a–b–c, c–d(3,1), c–e(3,−1)  | `a#1 b#1 a#1`         | auto C; fork at C with D, E; choosing E → `a#1 b#1 c#1 e#1 c#2 b#2 a#1`                                       |
| E6  | E5 plus d–f(4,2)            | `a#1 b#1 a#1`         | fork options E, F (`d f`); choosing F → `a#1 b#1 c#1 d#1 f#1 d#2 c#2 b#2 a#1`                                 |
| E7  | a–b, b–c, b–d(1.5,1), c–d   | `a#1 b#1 c#1 b#2 a#1` | no action (d touches b, already on the line)                                                                  |

### 12.3 New line

| #   | Group                                                                                                                                 | Expected                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| N1  | a(0,0)–b(1,0)–c(2,0)                                                                                                                  | path `a b c`, no fork; sequence `a#1 b#1 c#1 b#2 a#1`; label `A ↔ C`                                              |
| N2  | path `a b`                                                                                                                            | sequence `a#1 b#1 a#1`                                                                                            |
| N3  | b(1,0)–x(2,0)–y(3,0)–c(4,0), b–f(0,1), b–g(0,−1), c–d(5,1), c–e(5,−1)                                                                 | base `b x y c`; fork at b (start) options F, G; fork at c (end) options D, E; choosing F and D → `f b x y c d`    |
| N4  | N3 with g replaced by h(1.5,1)                                                                                                        | h bends back at b → dropped; f folded in: base `f b x y c`; one fork at c                                         |
| N5  | a(0,0)–b(1,0)–c(2,0), c–d(3,1)–d2(4,2), c–e(3,−1)                                                                                     | base `a b c`; fork at c: options E (`e`) then D2 (`d d2`); choosing D2 → `a b c d d2`                             |
| N6  | N5 with d2 at (2.2,1.5)                                                                                                               | the branch stops at d: options `d`, `e`                                                                           |
| N7  | a–b–c with a chord a–c whose rail bows through (1,1.5)                                                                                | chord is a detour: path `a b c`                                                                                   |
| N8  | a(0,0), b(1,0), c(0.5,1); links a–b, b–c, c–a                                                                                         | pure cycle: a's neighbors are `[b, c]`, so the first step is c: path `a c b`; label `A ↔ B`                       |
| N9  | (effective-path rule alone, on a given corridor) base `b x y c`; fork at b (start) with option `f`; fork at c (end) with option `d f` | choosing both: attach `f` → `f b x y c`, attach `d f` cut before its first repeated station ⟨D18⟩ → `f b x y c d` |

### 12.3a Scenario catalog

`tests/scenarios/ScenarioCatalog.ts` extends the examples above with rings, Y and H forks,
three-way and nested branches, a tail ending in a loop, fold-backs, detours, pocket and
single-platform stations, and extensions around a ring and through another line. Every
scenario's expected corridor, forks, effective path and laid stops is asserted by
`tests/scenarios/Scenarios.test.ts`, which also writes the drawings and the index in
[`docs/scenarios/`](scenarios/README.md) as file snapshots: a behavior change fails the suite
and changes the drawing in the same diff.

`npm run test:live` (`tests/live/`) builds the same scenarios in the running game through the
agent-control server, drives the panel and compares the line the game ends up with to the
catalog, accepting only differences that come from the game's internal edge order (travel
direction, option order, which way a ring opens). Layouts the builder cannot draw in the game
are listed with the reason and remain covered by the deterministic suite.

### 12.4 Live acceptance checklist

Run in game 1.8.0 (F11) on a scratch save, reading the store before and after each step.
"Line invariants": station multiplicity `{1: 2, 2: N}` (§2); `stComboTimings` non-empty;
no `disruption`; `previewRoute` null and the game's pause state unchanged by the action;
no new `[AutoLines]` error and no "Can't confirm route change" / "Can't change route" toast;
every track the mod added is listed by a track group.

1. **Load**: exactly one `[title="Auto Lines"]` element in a new game, in a loaded save,
   and again after exiting to the menu and starting another game; console shows
   `[AutoLines] mod loaded.` once per app start.
2. **Window**: with the panel open, scroll-zoom and drag-pan the map. Close the panel,
   set `localStorage["floating-panel-autolines"]` to
   `{"x":5000,"y":5000,"width":500,"height":700}`, reload, open the panel: its rect is
   fully inside the viewport and the stored x/y equal `innerWidth − 508` /
   `innerHeight − 708` (min 8). Opening the panel, then letting a city finish loading,
   does not close it.
3. **Create** from a fresh group: line invariants; bullet = next number; `color` = the
   previewed color; `shape` `"square"`; the group is gone from the list; toast
   `Line created!`; success screen.
4. **Extend at a fork**: on a line whose plan ends at a fork, run with `— Don't extend —`
   (auto stations added; line invariants), then again choosing a branch (added from the
   new terminus; line invariants).
5. **Service** (Auto trains on), line from step 3: `carsPerTrain` per F4.3;
   `trainSchedule` per F4.4 for the route's cycle; after unpausing for one game hour the
   route runs that period's count (within the free cap); `money` unchanged;
   `ownedCarsByType[type]` ≥ F4.6 target; `ownedTrainCount` ≥ F4.7 target; raising its
   cars per train to the allowed maximum in the game's line panel shows no "Not enough
   train cars" toast.
6. **Auto trains off**: create a line; its `carsPerTrain` and `trainSchedule` are what
   `generateRoute` gave it (cars = `defaultCars`, no schedule).
7. **Per save**: in game A change a headway; exit to the menu; start a **new** game B:
   Settings shows the defaults; change something in B; save B; load A: A's value is back;
   load B: B's value is back. Restart the app and repeat the loads.
8. **Reload the city**: every line from steps 3–6 still exists, undisrupted, with its
   trains.
9. **Browsing**: switching groups and lines leaves `routes.length` unchanged and
   `previewRoute` null; closing the panel empties the `autolines-preview` source.
10. **Settings**: values survive an app restart for the same save; a hand-written
    `{"carsPerTrain":99,"headwayMinutes":{"peak":"x"}}` under this save's key reads back
    as cars 15, peak 5; Reset is disabled exactly when this save's values are default and
    it has no per-line service; with lines `Line 10` and `Line 9`, switching sort on puts
    `Line 9` first in `routes`.
11. **Per line**: applying values different from the save's creates
    `serviceByRoute[<id>]`; typing the save's values back and applying removes it; the
    "Today it runs" figures equal F6.3 computed from the route; extending the line keeps
    its own service.
12. **Apply to every line**: every timed real line's schedule equals F4.4 for its own
    service; the status count equals the number of real lines.
13. **Yards** (a save started with yards): building a line writes its schedule and shows
    the F4.8 note; after assigning a yard in the game, trains run.
14. **Busy edit**: with a route of the player's open in the game's editor, Extend and
    Create are refused with the F9.7 status and change nothing.

### 12.5 Static findings to confirm live (⟨Vn⟩)

Everything game-specific in this spec comes from reading the 1.8.0 bundle. These points
carry the most risk and MUST be confirmed in the running game before the rebuild relies
on them; record the outcome in game-internals.md.

| ID  | Confirm                                                                                                                                                                               | Live result (1.8.0, 2026-11-28)                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | `applyRouteStNodesChange` with a sequence from §7.2/§7.3 builds and times the line (no preview, no pause), and trains run end to end including both termini.                          | Confirmed (new line and extension, no pause, no toast)                                                                                                                          |
| V2  | A line whose termini pass §4.11 (crossovers placed by the game) builds and turns trains at both ends; a terminus without a crossover is refused before anything is written.           | Confirmed (refused without crossovers, built once added; trains cross on the game's S-curves. The earlier fabricated diagonal turned trains through a hairpin — dropped by D30) |
| V3  | Store `setMoney` + `buyTrains` + `setMoney` leaves the balance unchanged, in normal and sandbox games.                                                                                | Confirmed in easy mode (cars 30 → 33 → 44, balance unchanged); sandbox not run                                                                                                  |
| V4  | A schedule written with `setRoutes(…, false)` makes the game spawn trains on its own once unpaused (non-yard save), and fires `onScheduleChange`.                                     | Confirmed (game spawned the period count once unpaused)                                                                                                                         |
| V5  | `getGameSessionId()` differs between two new games started from the menu without restarting, is restored on load, and `storage.scoped()` reads/writes work from panel event handlers. | Confirmed (A ↔ B with distinct settings across new game, save and load)                                                                                                         |
| V6  | After `onGameEnd` the panel button is gone and the next game's hook re-registers it; re-registering while the panel is closed does not reopen it.                                     | Confirmed (button back after new game and after each load)                                                                                                                      |
| V7  | The licence-gate read-back: on the user's licensed install the commit takes; the read-back logic still reports failure if it doesn't.                                                 | Confirmed (commits took; read-back logic covered by tests)                                                                                                                      |

## 13. Decisions (current behavior → rebuild default)

| ID  | Current behavior                                                                                                                                                                                                                                                                                        | Rebuild default                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Pickers and statuses use `Line <bullet>`, ignoring a player-given `fullName` (the sorter uses `fullName`).                                                                                                                                                                                              | Use the line label (glossary) everywhere a line is named: pickers, the Per-line button and statuses (§8.1). An empty `fullName` counts as absent.                                                                                                                                                                                                                                                                                              |
| D2  | Settings (and per-line services) live in one global `localStorage` entry shared by every game and city; a new game inherits the last game's settings, and applying a per-line service prunes other games' entries.                                                                                      | **Per save**: F5.4 — API storage keyed by the session id, bound on `onGameInit`/`onGameLoaded`, dropped on `onGameEnd`; a new game starts from the defaults; the legacy entry is never read.                                                                                                                                                                                                                                                   |
| D3  | Extend may walk into and along stations served by other lines.                                                                                                                                                                                                                                          | Keep (transfer stations and shared corridors are legitimate); the station list shows every station added.                                                                                                                                                                                                                                                                                                                                      |
| D4  | After writing the schedule, the mod spawns the current period's trains itself (`spawnTrainAtStation` with an index that can fall outside 1.8.0's valid range, one toast per spawn).                                                                                                                     | No spawning: the game spawns to the schedule by itself.                                                                                                                                                                                                                                                                                                                                                                                        |
| D5  | Each endpoint is planned with its own visited set, so two ends can claim the same station.                                                                                                                                                                                                              | One shared visited set, including earlier endpoints' fork stations (F2.3).                                                                                                                                                                                                                                                                                                                                                                     |
| D6  | Builds go through the game's route editor: preview, platforms added one at a time with automatic ordering, `confirmRouteChange()` without options. On 1.8.0 every rejected platform shows a 9 s red toast, the game is left paused, and a line over its trains-per-hour limit silently fails to commit. | Explicit sequence through `applyRouteStNodesChange` with a dry run and `clampSchedule: true` (F9.2, §7.2–7.3); §7.6 only as a fallback.                                                                                                                                                                                                                                                                                                        |
| D7  | No check for the player's own route edit; theirs is overwritten.                                                                                                                                                                                                                                        | Refuse Extend and Create while `previewRoute` or `trackEditSession` is open (F9.7).                                                                                                                                                                                                                                                                                                                                                            |
| D8  | Tabs, pickers and fork selects stay interactive while busy.                                                                                                                                                                                                                                             | Disable every tab, picker, select, field and button of the panel while busy.                                                                                                                                                                                                                                                                                                                                                                   |
| D9  | Per-line fields stay editable with Auto trains off (only the button is disabled); a draft equal to the shown values still enables Apply.                                                                                                                                                                | Disable the fields with Auto trains off; enable Apply only when the draft differs from the configured service.                                                                                                                                                                                                                                                                                                                                 |
| D10 | Every per-line failure reads `The game has not timed this line yet.`, although an untimed line's service was saved.                                                                                                                                                                                     | Three results, three statuses (P5, §8.1).                                                                                                                                                                                                                                                                                                                                                                                                      |
| D11 | The cars note only mentions the cap; 1.8.0 also limits length by the stations' platforms.                                                                                                                                                                                                               | Note `Held to what the line's train type and stations allow.` (§8.1).                                                                                                                                                                                                                                                                                                                                                                          |
| D12 | Fork options are identified by position; the plan applied is the one computed at selection.                                                                                                                                                                                                             | Options identified by terminus id; at click, re-plan (Extend) or re-scan and re-plan the group (New line). The plan **differs** when the closed sequence it would produce for the current choices differs, or the set of (fork station, option terminus ids) differs. If it differs: keep each choice whose fork still offers that terminus, drop the others, refresh, status `The network changed — check the plan and try again.`, no build. |
| D13 | Extend list of a line with > 2 termini follows DFS order.                                                                                                                                                                                                                                               | Keep.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| D14 | On 1.8.0 the editor flow leaves the game paused after every build.                                                                                                                                                                                                                                      | The primary flow never pauses; the fallback restores the prior pause state.                                                                                                                                                                                                                                                                                                                                                                    |
| D15 | `No extension possible for this line.` is practically unreachable.                                                                                                                                                                                                                                      | Drop it.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| D16 | Extend fork branches are unbounded.                                                                                                                                                                                                                                                                     | Keep (matches "no length cap").                                                                                                                                                                                                                                                                                                                                                                                                                |
| D17 | The headways note points to a "Headways tab".                                                                                                                                                                                                                                                           | New note (§8.1).                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D18 | Effective-path de-duplication may leave non-adjacent consecutive stations.                                                                                                                                                                                                                              | Cut a chosen branch before its first station already in the path.                                                                                                                                                                                                                                                                                                                                                                              |
| D19 | ↻ keeps fork choices and the per-line draft.                                                                                                                                                                                                                                                            | ↻ also clears both fork-choice maps and the draft.                                                                                                                                                                                                                                                                                                                                                                                             |
| D20 | Sorting is unguarded: a throw propagates (in Create it would delete the committed line).                                                                                                                                                                                                                | Catch, log `sortLines`, carry on.                                                                                                                                                                                                                                                                                                                                                                                                              |
| D21 | After every change and whenever the panel opens, the mod deletes every temp and empty route and every train whose route is missing. On 1.8.0 that deletes yard put-in/pull-out routes and the yard-parked trains on them.                                                                               | Never touch temp routes or trains (F9.3).                                                                                                                                                                                                                                                                                                                                                                                                      |
| D22 | A wrapper on the store's `loadSave` adopts group-less tracks before a save loads. 1.8.0 keeps group-less tracks that routes use, and calls `loadSave` through a reference captured before the mod may install the wrapper.                                                                              | No save-load hook (F9.4).                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D23 | Headway → count uses `round`.                                                                                                                                                                                                                                                                           | `ceil`, like the game's own timetable conversion (a period never runs less often than asked, within the TPH cap).                                                                                                                                                                                                                                                                                                                              |
| D24 | Schedules ignore the trains-per-hour limit; the game refuses later stop edits of such a line unless clamped.                                                                                                                                                                                            | Cap counts at `floor(tphLimit × cycle / 3600)` (F4.4); the commit's `clampSchedule` covers the stricter effective limits (grade crossings, shared track).                                                                                                                                                                                                                                                                                      |
| D25 | Yards are ignored: in a yard save a mod-built line gets no trains and the car target undercounts.                                                                                                                                                                                                       | F4.6 yard formula and the F4.8 note; no automatic yard assignment.                                                                                                                                                                                                                                                                                                                                                                             |
| D26 | Only `trainSchedule` is written; a route in timetable mode ignores it.                                                                                                                                                                                                                                  | Also write the timetable periods (F4.4).                                                                                                                                                                                                                                                                                                                                                                                                       |
| D27 | Length and schedule are written with `updateRouteProperty` (a raw write: no schedule-change event, no TPH/usage refresh), and length ignores station platform limits (an over-long train never spawns).                                                                                                 | One `setRoutes(…, false)` per route (F4.5); length limited by station `maxCars` (F4.3).                                                                                                                                                                                                                                                                                                                                                        |
| D28 | Pocket stations (`noBoarding`, 1.8.0) are treated as ordinary stations.                                                                                                                                                                                                                                 | Excluded from new-line groups and extension candidates.                                                                                                                                                                                                                                                                                                                                                                                        |
| D29 | The free car purchase is recorded as a `trainPurchase` expense in the game's finances although the money is restored.                                                                                                                                                                                   | Keep: `buyTrains` is the only action that raises the car stock; no player-facing note.                                                                                                                                                                                                                                                                                                                                                         |
| D30 | Before a build the mod fabricates one straight reversible diagonal between the far ends of two terminus platforms. Trains turn through it as a hairpin a few meters wide, and it overrides a player who keeps Auto crossovers off to place crossovers themselves.                                       | Never draw track: let the game's dry run decide, and when it refuses, name the termini that fail the game's own crossover rule (§4.11, F9.1).                                                                                                                                                                                                                                                                                                  |
| D31 | A new line gets only a bullet and a color from a 64-color palette with no names, so the game shows it as `Line <bullet>`.                                                                                                                                                                               | 25 named colors (F3.5); a new line is created with `fullName = "Line <bullet> - <color name>"`.                                                                                                                                                                                                                                                                                                                                                |
| D32 | The next bullet is the highest existing number + 1, so a deleted line's number is never reused (delete Line 1 while Line 2 exists and the next line is 3).                                                                                                                                              | The smallest positive number no line uses (§7.4).                                                                                                                                                                                                                                                                                                                                                                                              |
| D33 | A line that runs through stations without stopping is planned as if its stops were two separate ends: Extend offers the first passed station as a dead-end branch beyond one stop (A → B → A → D) and never the others.                                                                                 | Read the stations each leg passes from the route's own paths (§7.3a) and offer them back in place, on the platforms the trains already use; ends grow from the stops as before.                                                                                                                                                                                                                                                                |
| D34 | The platform a new terminus is laid on is the first one reachable from the line, even when trains cannot leave it back toward the line (a one-way lane into an express station): the game refuses the route.                                                                                            | Take the first reachable platform that also leads back to the line's return platform (§7.1 `terminus`); a new line also tries each start platform until trains can turn at both ends (§7.2).                                                                                                                                                                                                                                                   |
| D35 | A return platform is the first one that leads on toward the next station, even when trains cannot reach it from the platform before (a quad station where the line arrives on another pair of tracks): the game refuses the route ("No path found").                                                    | Prefer a return platform reachable from the one before it (§7.1 `back` with `from`), along the whole return walk and at each turnaround.                                                                                                                                                                                                                                                                                                       |
| D36 | Extend candidates are station neighbors, so at a station another line shares (a quad station) the plan offers branches on the other line's tracks that the line's platforms cannot reach, and picking one fails with "No path found".                                                                   | Keep only candidates reachable from the platforms the line can be on (F2.3); a line on its own tracks through a shared station grows straight on, with no false fork.                                                                                                                                                                                                                                                                          |
| D37 | New lines only gather stations without a line, so a new line cannot pass through a station another line serves even on its free platforms (São Paulo's Line 2 through Paraíso and Ana Rosa splits into two groups).                                                                                     | Plan new lines on free platforms: a served station with ≥ 2 free platforms joins a group as a through station (F3.1).                                                                                                                                                                                                                                                                                                                          |
| D38 | The fold-back test reads station neighbors, so beside a parallel line through the same stations (express tracks from Brás to Itaquera) a candidate looks like it loops back, and Extend stops early (Line 3 stopped at Belém).                                                                          | Read the fold-back neighbors from the platforms the line reaches at the candidate (F2.3).                                                                                                                                                                                                                                                                                                                                                      |

Non-functional (rebuild): plans, growable-line filtering and group scans are computed once
per (tab entry, selection, refresh), never per render; on the reference city (São Paulo,
~16 lines) a tab switch, selection or branch choice renders its result within 250 ms.

## 14. Out of scope

Not implemented: removing stations from a line, shortening, deleting or merging lines,
renaming lines (only a new line is named, P2), drawing track or stations (crossovers included, F9.1), choosing a train type (routes keep the game's default, treated as `heavy-metro`
when absent), assigning yards, editing timetable periods beyond F4.4, multiplayer and
competitive modes (company-scoped inventories), daily challenges, localization (English
only), undo.
