# Auto Lines — functional specification

The contract a rewrite of the mod must meet: every feature, rule, message and edge
case the player can observe, the exact sequence of game calls behind each action,
and the integrity guarantees that keep the player's save healthy. Architecture, file
layout and naming are free.

Companion documents, kept as-is by a rewrite (they hold knowledge that is expensive to
rediscover; this spec references them instead of repeating them):

- [`game-internals.md`](game-internals.md) — the reverse-engineered store, route,
  track, crossover, train and UI internals.
- [`inspecting-the-game.md`](inspecting-the-game.md) — how to drive the live game over
  CDP to verify behavior.

## 0. How to read this document

- **MUST / MUST NOT** are requirements. Everything else is description.
- Each rule describes **today's behavior**. Where today's behavior is a suspected
  defect or an open product choice, the rule carries a tag **⟨Dn⟩** pointing to §13,
  which states the current behavior and the **rebuild default** to implement unless the
  owner decides otherwise. A rebuild implements the rebuild default; nothing in §13 is
  left open.
- "Store" means `window.__subwayBuilder_storeCallbacks__.getState()`, always read
  **fresh** at each use (the game mutates it between awaits). "API" means
  `window.SubwayBuilderAPI`.
- "Real line" = a route with `tempParentId == null`.
- Iteration orders matter: wherever a rule says "in order", the order is the one stated,
  and it decides tie-breaks and option order.

---

## 1. Product summary

Auto Lines is a mod for **Subway Builder** (Electron; verified on 1.4.x–1.6.0) that
automates building metro lines on track the player has already laid:

1. **Extend** an existing line outward along its corridor, both ends at once (F2).
2. **Create** a line from a group of connected stations no line serves (F3).
3. **Run** the line: trains, a time-of-day schedule and free rolling stock (F4).
4. **Tune** that service city-wide (F5) and per line (F6).
5. Keep the game's **line list sorted** by name (F7).

Every line it touches MUST be a valid, closed, reversible route that survives a save
reload, with no orphaned trains, ghost routes or unowned tracks — the game autosaves,
so a broken intermediate state becomes permanent.

## 2. Glossary

| Term | Meaning |
|---|---|
| **Line / route** | A store route. Closed loop: `stNodes[0].id === stNodes[last].id`. |
| **Station** | `{ id, name, stNodeIds, routeIds, … }`; owns **two platforms** (`stNodeIds = [p1, p2]`, in that order). |
| **Platform (stNode)** | `{ id, center: [lng, lat], trackIds: ["<uuid>@@1", "<uuid>@@2"] }`; one directional half of a station. |
| **Terminus** | A line end, laid with **one** platform so the train reverses there. Structurally: a line station with ≤ 1 neighbor inside the line (F2.3). |
| **Plan endpoint** | A terminus that has something to offer in an Extend plan (gains a station or has a fork). A terminus with nothing to offer is not a plan endpoint. |
| **Through-station** | An intermediate stop, laid with **both** platforms. |
| **Orphan station** | `routeIds` absent or empty. |
| **Orphan group** | A connected set of ≥ 2 orphan stations (F3.1). |
| **Adjacent stations** | Stations whose platforms reach each other over track without crossing another station's platform (§4.3). |
| **Corridor** | An ordered run of adjacent stations. |
| **Fork** | A station with ≥ 2 ways onward that the player must choose between. |
| **Crossover** | A reversible diagonal track joining a terminus' two platform tracks so trains can turn (§4.11). |
| **Cycle** | A line's round trip in seconds: `stComboTimings[last].departureTime`; 0 when the array is missing or empty ("untimed"). |
| **Headway** | Minutes between trains in a demand period. |
| **Demand period** | peak = `highDemand`, midday = `mediumDemand`, off-peak = `lowDemand`, night = `veryLowDemand`. |
| **Temp route** | `tempParentId != null` — a preview/fragment, never a real line. |
| **Line label** | `fullName` when it is a non-empty string, else `Line <bullet>` (`?` when no bullet) — rebuild ⟨D1⟩; today always `Line <bullet>`. |
| **Station multiplicity** | For a route, count how many entries of `stNodes[0 … last-1]` (closing duplicate excluded) belong to each station. |

## 3. Host integration

### 3.1 Bundle and load

- One classic-script IIFE `index.js` beside `manifest.json` (§F10). React comes from
  `API.utils.React` and MUST NOT be bundled; JSX compiles to that React's
  `createElement`. Reading React MUST NOT throw at module init.
- Startup order (MUST): (1) if `API` is missing → `console.error("[AutoLines]",
  "SubwayBuilderAPI not found!")`, stop. (2) if the store handle or its `getState` is
  missing → `[AutoLines] internal store not found — mod disabled.`, stop. (3) install
  the orphan-track rescue (F9.6). (4) clamp the stored panel geometry (F1.4).
  (5) register the panel (F1.2). (6) install the lifecycle hooks (F1.3). (7) log
  `[AutoLines] mod loaded.`
- Every console message is prefixed `[AutoLines]`. Levels: `console.error` for the three
  "disabled"/"not found" messages; `console.log` for `mod loaded.` and the orphan-track
  adoption (only when N > 0); `console.warn("[AutoLines]", "<context>", error)` for every
  swallowed error (contexts: `could not install the <name> hook:`, `provisionService`,
  `ensureCarInventory`, `ensureTrainCapacity`, `applyLineService`, `saveServiceSettings`,
  and `sortLines` in the rebuild ⟨D20⟩).
- Re-running the bundle in the same renderer (re-injection, `reloadMods()`) MUST leave
  exactly one button and one orphan-track wrapper.

### 3.2 Everything the mod calls

Public API (`window.SubwayBuilderAPI`) — every member is feature-detected:

| Member | Used for |
|---|---|
| `utils.React` | The host React (hooks `useState/useEffect/useLayoutEffect/useMemo/useRef`). |
| `ui.addFloatingPanel({ id, icon, tooltip, title, defaultWidth, defaultHeight, minWidth, minHeight, render })` | The window. `render` is mounted as a React component and unmounted on close. |
| `ui.unregisterComponent("top-bar", id)` | Before every registration (may throw on first; ignore). |
| `ui.showNotification(message, "success")` | Toasts. |
| `hooks.onGameInit / onCityLoad / onMapReady (cb)` | Re-registration. Call each **as a method of `hooks`** (`hook.call(hooks, cb)`). |
| `gameState.getRoutes()` | Route list for the pickers (filtered to real lines). |
| `trains.getTrainType(id)` → `{ stats: { minCars, maxCars, carsPerCarSet, carCost } }` | Train-type limits; fallback in §11. |
| `utils.getMap()` | The MapLibre/Mapbox-GL map instance for the overlay (F8). Fetch on every use. |

Store fields read: `stations`, `stNodes`, `routes`, `tracks`, `trackGroups`,
`trackGraph` (a `Map<coordKey, edge[]>`, edge `{ coordsString, … }`), `trains`,
`ownedTrainCount`, `ownedCarsByType`, `money`, `previewRoute` (null outside a route
edit, the game's own included), `timeConfig.elapsedSeconds`, and in the rebuild
`cityCode` (an opaque string identifying the loaded city, stable across sessions) ⟨D2⟩.

The panel does **not** subscribe to the store: it re-reads the store only when it
re-renders for its own reasons (tab change, selection, input, refresh). Changes the player
makes in the game's UI show up after ↻, an action, a tab change or reopening the panel.

Store actions called (signatures as the mod uses them):

| Action | Effect relied on |
|---|---|
| `generateRoute({})` → route | Appends an empty route (letter bullet, random color) and returns it. |
| `setRoutes(routes, regen)` | Replaces the array. `regen=false`: cheap write. `regen=true`: rebuilds geojsons and station↔route links. |
| `deleteRoute(id)` | Removes a route **and its trains**. |
| `setPreviewRoute(route \| null)` | Opens (copy of a route) / closes the edit preview. |
| `setManualRouteOrdering(false)` | Lets the game order added platforms itself. The mod never restores it (it has no getter); it is the game's edit-mode ordering flag. |
| `clearPendingStNodeChanges()` | Empties the pending-change queue. |
| `changePreviewRoute({ stNodeId, action: "add" })` | Queues one platform. |
| `await batchPreviewRouteUpdates()` | Applies the queue: orders, paths and times the preview; throws `No valid path found between station tracks` when it can't. |
| `confirmRouteChange()` | Commits the preview into the route (may silently no-op). Updates the stations' `routeIds`. The route keeps whatever `trainSchedule`/`carsPerTrain` the game gives a new route; the mod never depends on those defaults. |
| `setTracks({ newTracks, newTrackGroups?, regenStations: false, regenRoutesWithTrackIDs: [] })` | Replaces tracks (and groups), rebuilds `trackGraph`, keeps platform ids. |
| `updateRouteProperty(routeId, key, value)` | Sets `carsPerTrain` / `trainSchedule`; the game recomputes timings synchronously. |
| `buyTrains(count, type)` | `+count` to `ownedCarsByType[type]` **and** `ownedTrainCount`; charges `count × carCost`; refuses when unaffordable. |
| `setMoney(amount)` | Sets the balance. |
| `setOwnedTrainCount(n)` | Sets the global train cap. |
| `spawnTrainAtStation(routeId, index)` / `generateTrain(routeId)` | Spawns one train. The mod passes an index into the route's `stNodes` sequence (the game names the parameter `stationIndex`); `generateTrain` spawns at index 0. May throw on a platform conflict. |
| `setTrains(trains)` | Replaces the train list. |
| `loadSave(save)` | The game's save loader, invoked through the store object; the mod wraps it (F9.6). |

UI-context action (not in the store): `setUserAction("draw-line-track" | "none")`,
reached through the React fiber tree (F9.5).

### 3.3 Styling

The game serves a pre-built Tailwind stylesheet: only classes the game itself uses
exist. Geometry (sizes, offsets) MUST be inline styles; colors use game tokens
(`bg-primary`, `bg-primary/5|10|20`, `text-primary-foreground`, `text-muted-foreground`,
`border-border`). Verified-present classes are listed in game-internals §9.

---

## 4. Network model (shared algorithms)

All planning is a **pure read** of one store snapshot. Fixed constants are in §11.

### 4.1 Coordinate key

`trackGraph` keys are strings built from a coordinate with JS default number→string
conversion. Two formats exist: **prefixed** `"S" + lng + lat` and **dashed**
`lng + "-" + lat`. Detection: for each format in that order, test `trackGraph.has(key)`
for the `center` of the first ≤ 8 platforms of `store.stNodes`; the first format with a
hit wins; no hit (or no graph) → prefixed. Detect once per snapshot.

### 4.2 Station index

From the snapshot: platform by id; platform by coordinate key (a later platform with the
same key overwrites); station by id; station of each platform (from `stNodeIds`).
Station **position** = mean of its platforms' centers. Station **name** = `name`, or
`?` when the station is unknown.

### 4.3 Platform adjacency

`adjacentPlatforms(p)`: BFS over coordinate keys starting at `key(p.center)`, following
`trackGraph.get(key)` edges **in stored order and in stored direction** (the graph holds
a reverse edge only for reversable tracks) to `edge.coordsString`, never revisiting a
key. A reached key that is the center of a platform other than `p` is **recorded and not
expanded**; any other key is expanded. Result: recorded platform ids, de-duplicated, in
discovery order. (The station's own other platform can be recorded; callers drop it.)

### 4.4 Neighbor stations and the facing platform

`neighbors(S)`: an ordered map *neighbor station → facing platform*. For each platform of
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

### 4.11 Terminus crossover (fabrication rule)

`crossover(terminus T, neighbor N)` → `{ track, group }` or none:
1. None if T or N is unknown, or N's **first** platform is unknown. Reference point =
   that platform's center.
2. For each platform of T in order: its tracks = its `trackIds` found in `store.tracks`
   (both `@@1` and `@@2` halves); skip a platform with none. Collect both endpoints of
   every half; pick the endpoint **farthest** from the reference point (§4.5). Remember
   `startElevation` and `trackType` of the platform's first half (the first of its
   `trackIds` that exists in `store.tracks`).
3. None if fewer than 2 platforms produced a point, or the two points are identical.
4. None if `trackGraph.get(key(p1))` already has an edge with `coordsString = key(p2)`
   (already linked; one direction checked).
5. Track: `{ id: crypto.randomUUID() (fallback "xover-<ms>-<n>"), coords: [p1, p2],
   type: "scissors-crossover", buildType: "constructed", displayType: "constructed",
   reversable: true, interactable: false, length: max(1, distance(p1, p2)),
   startElevation: elev1 ?? 0, endElevation: elev2 ?? 0, trackType: trackType1 ||
   "heavy-metro", waterIntersectionPercentage: 0, createdAt: Date.now() }`.
6. Group (owner): `{ id: uuid (fallback "track-group-<ms>-<n>"), trackIds: [track.id],
   centerLine: [first coord, last coord], trackLanesType: "parallel",
   trackType: track.trackType, type: track.type }`.

Injection of a batch: drop "none"s; if nothing is left or `setTracks` is missing, do
nothing; else one `setTracks` with `newTracks = tracks + all diagonals`,
`newTrackGroups = trackGroups + all groups` (**only** when the store has a
`trackGroups` array — passing a list built from nothing would wipe the game's groups),
`regenStations: false`, `regenRoutesWithTrackIDs: []`.

---

## 5. Features

### F1 — Panel shell

**F1.1 Entry.** A button in the top-right mods strip (rendered by the game as
`<div title="Auto Lines">`), icon `Waypoints`, tooltip and title **Auto Lines**.

**F1.2 Window.** `addFloatingPanel` with id `autolines`, default 500 × 700, minimum
320 × 380. The map MUST stay pannable/zoomable with the panel open; `addToolbarPanel`
MUST NOT be used (its full-screen backdrop swallows map input). Registration always
unregisters `("top-bar", "autolines")` first, ignoring errors. If `addFloatingPanel` or
React is missing: `[AutoLines] api.ui.addFloatingPanel / React unavailable — mod
disabled.` and no registration.

**F1.3 Survives city load.** Register at startup **and** in each of `onGameInit`,
`onCityLoad`, `onMapReady` (the game wipes the top bar while loading a city). Each hook
callback re-registers, then re-runs the geometry clamp (F1.4). A missing hook is skipped
silently; a hook whose installation throws logs
`[AutoLines] could not install the <name> hook: <error>`.

**F1.4 Always reachable.** The game persists the window in
`localStorage["floating-panel-autolines"]` as `{ "x", "y", "width", "height" }` (numbers,
px). Margin 8 px.
- *Stored clamp* (startup and every lifecycle hook): read and parse; skip on any error,
  or when `x`/`y` are not numbers. width/height default to 500/700 when missing.
  `x ∈ [8, max(8, innerWidth − width − 8)]`, `y ∈ [8, max(8, innerHeight − height − 8)]`.
  Write back `{x, y, width, height}` only if x or y changed.
- *Live clamp* (once, on panel mount, before paint): from the panel's root element walk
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
override; no success screen; status empty; not busy; settings loaded from F5.5; no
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
option's platforms would still be applied) ⟨D19⟩.

**F1.8a Choice state.** Extend fork choices are keyed by the **plan endpoint's station id**
(the terminus being extended), New-line choices by the **junction station id**. Choosing
another line in the Extend picker clears the Extend choices and the status; choosing
another group clears the New-line choices, the color override, the success screen and the
status; choosing another line in Per line clears the draft and the status. A fork choice
never clears the status.

**F1.9 Housekeeping.** On mount, on every tab change and on every refresh (reload or after
an action), purge orphaned trains (§7.4).

**F1.10 Busy.** While Extend or Create runs: busy = true, action button disabled, ↻
disabled. Tabs, pickers and fork selects stay interactive today ⟨D8⟩. Create waits two
animation frames before starting, so its spinner paints before the blocking build. If the
panel is closed mid-run the pipeline still completes (toasts still show; the status is
lost with the unmounted panel).

### F2 — Extend a line

**F2.1 Picker.** A native select of the **growable** lines: real lines from
`API.gameState.getRoutes()`, in that order, kept when their plan (F2.3) has an action.
One station index is shared across all of them. Label `Line <bullet>` (`?` when no
bullet) ⟨D1⟩. Recomputed on entering the tab and on every refresh only.
Empty states (no select shown): city has no real lines → `No lines in this city.`;
otherwise → `No line can be extended right now.`

**F2.2 Station list.** Below the picker, the whole line plus its additions:
- *Base order*: `order(line stations)` — let *line stations* be the stations of
  `route.stNodes` in first-occurrence order; neighbors = `neighborsWithin(s, line
  stations)`; start = the first station with ≤ 1 such neighbor (else the first station);
  depth-first preorder visiting neighbors in order; then any unreached station in order,
  each with its own DFS ⟨D13⟩.
- *Additions*: for each endpoint (F2.3), its automatic stations then the chosen branch's
  stations. For the first station of the base order, its additions are listed **before**
  it, outermost first (i.e. reversed); for any other station, **right after** it. A
  station already listed as an addition is not listed again (identity by station id,
  never by name).
- *Rendering*: one row per station, ≥ 30 px tall, a 16 px gutter with a 2 px vertical
  rail in the line color (from the row center for the first row, to the row center for
  the last), and a centered dot. Existing station: 8 px dot, background-colored fill,
  2 px border in the line color, muted name. Addition: 11 px filled dot, bold name, row
  background `rgba(127,127,127,.14)` with rounded corners, and a `New` tag (bold, 9 px, line
  color, left margin). Line color = route `color`, fallback `#3b82f6`.

**F2.3 Planning** (per line; pure):
- *Line platforms* = ids in `route.stNodes`; *line stations* as in F2.2.
- *Endpoints*: each line station, in order, with `|neighborsWithin(s, line stations)|
  ≤ 1`, that exists in the index.
- Each endpoint is walked independently with its own `visited` = line stations ⟨D5⟩:
  - `inward` = the first of the station's platforms that is a line platform.
  - *Candidates from `c`*: entries of `neighbors(c)` not in `visited`, **minus** any
    candidate `x` such that some key of `neighbors(x)` other than `c` is in `visited`
    (taking `x` would fold the line back over a triangle or loop). Detour and bend-back
    filters (§4.7–4.8) are **not** applied in Extend. Candidates are not restricted to
    orphans: stations of other lines can be absorbed ⟨D3⟩.
  - 0 candidates → stop. ≥ 2 → **fork** at `c` (F2.4), stop. Exactly 1 (`x` with facing
    platform `f`):
    1. add `c`'s platforms that are neither `inward` nor line platforms (`c` becomes a
       through-station; for the original terminus this adds its second platform);
    2. add `f` (the new end stays single-platform);
    3. record `x` (name and id), add `x` to `visited`, `inward = f`, `c = x`; repeat.
    No length cap.
  - An endpoint is part of the plan only if it gained at least one station or has a fork.
- *Has action* ⇔ some endpoint gained a station or has a fork.
- *Platforms to add*: endpoints in order; for each, its automatic platforms, then the
  chosen branch's platforms; de-duplicated keeping the first occurrence.

**F2.4 Forks.** Branches = `leafPaths(c, s ↦ candidates(s), visited)` with the
endpoint's final `visited` (branch stations are not added to it), no fold test. Each
branch → an option `{ terminus name and id, station ids (fork-adjacent → terminus),
platforms }` where platforms are built by walking the branch from `c` with
`inward` as at the fork: for each next station, add the current station's platforms that
are neither `inward` nor line platforms, then the next station's platform facing the
current one (from `neighbors(current)`), then advance. A fork with no options is dropped.
Branch count is unbounded ⟨D16⟩.

UI: one picker per forked endpoint, in endpoint order, below the station list: label
`Fork after <fork station name>:` in `#f0c040` (text-xs), a select with `— Don't extend —`
(value empty, default) then `→ <terminus name>` per option in option order ⟨D12⟩.
Option values are positions in the option list ⟨D12⟩. Choosing updates the list and the
map at once. `— Don't extend —` keeps the automatic
chain up to the fork.

**F2.5 Apply.** Action button **Extend**, enabled when not busy and the plan has an
action. Pipeline P1 (§6). Messages:

| Outcome | Status | Toast |
|---|---|---|
| Nothing to add (fork left unresolved, no automatic stations) | `Pick a branch at the fork.` | — |
| Committed and grew | `Line extended` | `Line extended!` |
| Did not grow | `Could not extend.` | — |
| Exception | `Error: <message>` (`error.message`, else `String(error)`) | — |

During the run the status is `Applying…`. Afterwards (every outcome): busy off, fork
choices cleared, refresh. The line is re-planned, so pressing **Extend** again continues
from the new termini; if the line can no longer grow it leaves the picker and the
selection moves to the first remaining line (the status stays).
`No extension possible for this line.` is shown when a selected line's plan has no
action and the status is empty ⟨D15⟩.

**F2.6 Map.** F8 with the line's color, one polyline per planned endpoint: `railPath(
[endpoint, automatic stations…, chosen branch stations…])` and a dot on each of those
stations, both only when that list has ≥ 2 stations. The existing line is not drawn.

**F2.7 Staleness.** The plan is computed when the line is selected (or on refresh) and is
the one applied ⟨D12⟩.

### F3 — Create a new line

**F3.1 Group discovery** (today: on every render of the tab; rebuild: once per tab entry
and refresh — see §13 non-functional. Either way the preview and its random color are
recomputed only on the triggers in F3.5):
- Orphans = stations with absent or empty `routeIds`, in `store.stations` order.
- Groups = connected components over `neighborsWithin(s, orphans)` (plain adjacency, no
  detour filter), BFS from each unvisited orphan in order; keep components of ≥ 2.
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

**F3.5 Color.** The palette is exactly these 64 colors, in this order (Glasbey
`bw_minc_20_minl_30` subset, readable on the dark map):

```
#d70000 #028800 #b600ff #06acc6 #98ff00 #ffa530 #ff8fc8 #79525f
#00fecf #b0a5ff #94ad84 #9a6900 #376a62 #d3008c #fef590 #c86f66
#9ee3ff #00c946 #a977ad #b8bb02 #f4c0b1 #ff28fd #f3ceff #009f7d
#ff6200 #56652b #963f1f #91318f #ff3465 #a0e492 #8d9bb2 #829126
#ae093f #78c7bb #bc9258 #e58fff #72b9ff #c6a5c1 #ff9171 #d3c37d
#bdeedb #6b8568 #926e56 #f9ff00 #bac2e0 #ad577d #ffce03 #ff4ab1
#c25703 #5d8c90 #c244bd #007540 #ba6ffe #00d494 #00ff76 #49a251
#cc9891 #00ebee #db7e01 #f8758a #b99600 #c94248 #00d0fa #765827
```

- *Pick*: pool = palette colors not used (case-insensitive) by any route in the store
  (temp routes included); empty pool → whole palette; index =
  `min(|pool| − 1, floor(Math.random() × |pool|))`. A pick happens whenever the preview is
  computed: entering the tab, selecting a group, reload, and after a create.
- *Change color*: the next palette color after the current one, wrapping; a color not in
  the palette → the first. Used colors are not skipped. The override is cleared on group
  change, reload, tab change and after a successful create.
- The committed line gets exactly the shown color. `textColor` is not set.

**F3.6 Create.** Action button **Create line**, enabled when not busy and the effective
path has ≥ 2 stations. Pipeline P2 (§6). Status `Creating…` during the run.

| Outcome | UI |
|---|---|
| Created | toast `Line created!`; status cleared; success screen; fork choices and color override cleared |
| Not created | status `Could not create the line.` |
| Exception | status `Error: <message>` |

Then busy off and refresh.

**F3.7 Success screen.** Content replaced by centered `Line created successfully!`
(semibold). The action button reads **Create another line** (always enabled while not
busy): it hides the screen, clears the selection and refreshes (auto-selection then picks
the first group). The screen does not jump to the next group and the map stays clear.

**F3.8 Leftovers.** Group stations not taken stay orphans and appear as group(s) after
the refresh.

### F4 — Automatic service

Pipeline P3 (§6), run after a successful create/extend and by F5.3/F6.4.

**F4.1 Gates.** Nothing happens when **Auto trains** is off, when the route is not in the
store, or when its cycle ≤ 0. Any exception is logged
(`[AutoLines] provisionService <error>`) and swallowed; it never fails the action that
called it.

**F4.2 Service** = the route's own service (F6) if any, else the city-wide settings.

**F4.3 Train length** = `clamp(service.carsPerTrain, minCars, maxCars)` of the route's
train type (missing `trainType` → `heavy-metro`; a bound that is missing or ≤ 0 is not
applied). Train-type stats: the object `getTrainType(type).stats` as returned; the §11
fallback object replaces it only when the API is missing, throws or returns no `stats`.
Individual missing fields are treated as 0 / falsy and fall back where each rule says. Written with
`updateRouteProperty(id, "carsPerTrain", n)` only when it differs. This MUST precede the
schedule: a longer train dwells longer, so the game recomputes the cycle. The cycle is read
back afterwards; if that reads 0, the pre-length cycle is used.

**F4.4 Schedule.** `count(h) = max(1, round(cycle / (max(1, h) × 60)))`;
`high = count(peak)`, `medium = min(high, count(midday))`, `low = min(medium,
count(offPeak))`, `veryLow = min(low, count(night))` (so `high ≥ medium ≥ low ≥ veryLow`
always holds). Written with `updateRouteProperty(id, "trainSchedule", {highDemand,
mediumDemand, lowDemand, veryLowDemand})`.

**F4.5 Free cars.** Type T = route type (default `heavy-metro`); stats from the API
(fallback §11); `carSet = carsPerCarSet || 5`.
`need = ceil(max over periods of Σ_{routes r of type T} schedule_r[period] × cars_r)`
over **all** store routes (temp routes included) whose `trainType ?? "heavy-metro"` is
T, where
`cars_r = maxCars` for this route (falling back to its `carsPerTrain ?? carSet` when
`maxCars` is 0) and `carsPerTrain ?? carSet` for the others; night uses
`veryLowDemand ?? lowDemand`; a route without a schedule counts 0.
`have = ownedCarsByType[T] || 0`. If `need > have`, `δ = need − have`:
- with `buyTrains`: `m = money`; `setMoney(m + δ × (carCost || 2 700 000) + 1)`;
  `buyTrains(δ, T)`; **always** (even if it throws) `setMoney(m)`;
- without it: if `ownedTrainCount < have + δ`, `setOwnedTrainCount(have + δ)`.
Errors logged as `ensureCarInventory`.

**F4.6 Free fleet cap.** `required = max(|store.trains|, ceil(max over periods of
Σ_{all routes, temp included} schedule[period]))` (night = `veryLowDemand ?? lowDemand`,
no schedule counts 0); if `ownedTrainCount < required`,
`setOwnedTrainCount(required)`. Never lowers it. Errors logged as `ensureTrainCapacity`.

**F4.7 Spawn now.** Period from `timeConfig.elapsedSeconds` (missing → 0):
`hour = floor((s mod 86 400) / 3600)`; table in §11. `want = schedule[period] ||
lowDemand`; `n = max(1, |route.stNodes|)` (route as read before spawning). For
`i = 0 … want−1`: stop when `|store.trains| ≥ ownedTrainCount`; spawn at platform index
`floor(i × n / want) mod n` with `spawnTrainAtStation`, else `generateTrain`; a throw is
skipped ⟨D4⟩. The game auto-spawns to the schedule as periods change while unpaused.

### F5 — City-wide settings (Settings tab)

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

*Toggle*: a row (`bg-primary/5`, bordered) with the label on the left (semibold) and a
switch on the right: track 36 × 20 px, knob 16 px inset 2 px, knob slides with
`left 150ms ease`; `role="switch"`, `aria-checked`, `aria-label` = label. On = `bg-primary`,
off = `bg-primary/20`.

*Number field*: label left, right-aligned numeric input (step 1, `min`/`max` set) and an
optional suffix. The typed text is local; **on every keystroke** whose trimmed text is non-empty and `Number(text)` is an
integer within range, the value is reported (so typing `15` reports `1` then `15`). Other
text is held without reporting. Leaving the field restores the last reported value. An
external value change replaces the text.

**F5.2 Saving.** Every reported change saves immediately (sanitized, F5.5) and then runs
F7. **Reset to defaults** saves the defaults (including clearing all per-line services)
without confirmation, then runs F7.

**F5.3 Apply to every line.** Action button **Apply to every line**, enabled when not busy,
Auto trains is on and the city has real lines. Pipeline P4. Status `Applied to 1 line` or
`Applied to <N> lines` (N = real lines in the store, untimed ones included). Then refresh.

**F5.4 Persistence.** `localStorage["autolines-service-settings"]` ⟨D2⟩:

```json
{
  "autoTrains": true,
  "carsPerTrain": 10,
  "headwayMinutes": { "peak": 5, "midday": 15, "offPeak": 30, "night": 60 },
  "serviceByRoute": {
    "<routeId>": { "carsPerTrain": 8, "headwayMinutes": { "peak": 4, "midday": 10, "offPeak": 20, "night": 40 } }
  },
  "sortLinesByName": true
}
```

**F5.5 Sanitizing** (on read, and on every save):
- Not an object → all defaults.
- Booleans: kept only if boolean, else default.
- A number field: kept only if a finite number, then rounded and clamped (cars 1–15,
  headways 1–240), else default (for per-line values the default is the sanitized
  city-wide value).
- `serviceByRoute`: not an object → `{}`; entries with an empty key or a non-object value
  dropped.
- Read failures (missing, unparsable, storage blocked) → defaults; write failures logged
  (`saveServiceSettings`) and ignored. Settings are read once and cached in memory.

### F6 — Per-line service (Per line tab)

**F6.1 Picker.** All real lines from `API.gameState.getRoutes()`, label `Line <bullet>`
⟨D1⟩. Empty: `No lines in this city.` Changing the line clears the draft and the status.

**F6.2 Fields.** **Cars per train** (1–15) and the four headways (1–240, `min`), showing
the draft if any, else the line's configured service (own, else city-wide). Every
reported change replaces the draft. A draft exists after any reported change, even back
to the same value ⟨D9⟩.

**F6.3 Notes** (below the fields):
- `This line runs on its own service — it keeps it when the line is extended.` or
  `This line follows the city-wide settings.`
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
- *Show*: replace the pending drawing and draw. If reading the source throws, or the style
  isn't loaded for a first draw, or adding throws, retry after 120 ms, at most 25 times
  per show. The map instance is fetched on every attempt (it is replaced on city load); when
  `getMap()` returns nothing the attempt ends silently, without a retry.
- *Clear*: drop the pending drawing, stop the pulse, set the source to an empty collection
  (ignoring errors). The pulse also stops by itself when nothing is pending or the glow
  layer is gone.
- Shown for the Extend plan (F2.6) and the New-line effective path (F3.4, preview color;
  only when ≥ 2 stations). Cleared on any change of tab, selection, plan, choices, color
  or success screen before redrawing, when nothing is drawable, on the success screen,
  and on panel close.
- MUST NOT create a route or change store state.

### F9 — Integrity and safety

Each guarantee exists because the failure was observed live.

**F9.1 Crossovers.** Before any build, fabricate and inject the terminus crossovers (§4.11)
at every new terminus. Injected crossovers stay even if the build later fails (they are
harmless and reused; injection is a no-op where one exists). Every fabricated track MUST
be written together with its owning group — otherwise the next save load deletes the
track and every route over it.

**F9.2 Build through the game's preview, one platform at a time** (§7.1). Never batch the
additions (the game's ordering fails on a batch, and an empty route only bootstraps
incrementally). Always verify a commit by reading the route back.

**F9.3 No orphaned trains** (§7.4). Never delete a real route by writing a filtered array;
use `deleteRoute`. The one sanctioned array write is §7.3 (temp and empty routes), always
followed by the orphan-train purge.

**F9.4 No temp or empty routes** after any build, extend, failure or discard (§7.3).

**F9.5 No "Unsaved Route Changes" modal.** Game 1.4.10+ shows it when a preview is open
while the UI's `userAction` is not `draw-line-track`. `userAction` lives in a React context:
starting from the element `[title="Auto Lines"]` (fallback `document.body`), read its React
fiber (the own property whose name starts with `__reactFiber`), then walk `.return` up to
500 steps until a fiber whose `memoizedProps.value` has a function `setUserAction` and a
`userAction` key; call `setUserAction(value)`. *Begin* = `"draw-line-track"`, called right
before opening a preview; *end* = `"none"`, called after commit and on every abandon or
discard. Best effort: any failure is ignored.

**F9.6 Repair broken saves.** Wrap the store's `loadSave` (assign the wrapper onto the
object returned by `getState()`; the game calls it there): before delegating, if
`save.data.tracks` and `save.data.trackGroups` are arrays, append one owning group (§4.11
step 6 shape) for every track no group lists, and log
`[AutoLines] adopted <N> orphan track(s) the save load would have deleted.` Return the
original's result unchanged (sync or async). Mark the wrapper (`rescuesOrphanTracks =
true`) and never wrap an already-marked function. Installed at startup, so it covers every
load after the mod loads (a city already open is not reprocessed).

**F9.7 Version tolerance.** Coordinate key detection (§4.1), crossover fabrication
regardless of the game's "Auto Crossover" setting, feature detection of every API/store
member.

**F9.8 Concurrent edits** ⟨D7⟩. The mod does not check whether the player has their own
route edit open: its preview replaces theirs and the temp-route strip removes their temp
routes. Panel close or city change during a build does not cancel it.

**F9.9 Pause.** The mod never pauses or unpauses; the pause state after an action is
whatever the game's preview/commit leaves ⟨D14⟩.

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
  Settings → Mods and restart.
- Releases: Release Autopilot keeps a release PR on `main`; merging it bumps
  `package.json` and `manifest.json` together, tags and publishes; a publish job builds and
  uploads both assets.

### F11 — Developer workflow (macOS)

| Command | Contract |
|---|---|
| build | Bundle to `dist/index.js` (IIFE, ES2020, browser, not minified, first line `//# sourceURL=auto-lines`); `--watch` rebuilds. |
| install-mod | Build, then copy `index.js` + `manifest.json` into `$SB_DATA_DIR/mods/auto-lines/` (default `~/Library/Application Support/metro-maker4`); fail if the data dir or build is missing. |
| debug | `pkill -9` every instance of `$SB_APP/Contents/MacOS/<name>` (default `/Applications/Subway Builder.app`), wait (≤ 25 × 0.2 s) until `pgrep` finds none, launch the binary directly with `DEBUG_PROD=true` and `--remote-debugging-port=$SB_DEBUG_PORT` (default 9222), log to `logs/debug-<timestamp>.log`. A graceful quit MUST NOT be used (it leaves a hidden "Save progress?" dialog and a second instance). |
| inspect `'<expr>'` | Over CDP, evaluate `JSON.stringify(<expr>)` in the page target whose URL contains `index.html` (else the first page), awaiting promises; print the value or `ERR: <message>`. `--file <path>` evaluates the file verbatim. Requires Node 22+. |
| package | Build, validate the manifest (F10), write the two assets to `dist/release/`. |
| play | install-mod then debug. |

Live iteration: build, then re-inject with `inspect --file dist/index.js` (registration and
the save wrapper are idempotent) or `API.reloadMods()` after install-mod. Unit tests fake
every game surface; behavior is only proven live (§12).

---

## 6. Pipelines

Steps run in order; "→ fail" names the failure branch.

### P1 — Extend (`route`, `plan`, `choices`)

Outer flow:

1. (Rebuild ⟨D7⟩: `store.previewRoute` non-null → status `Finish or discard your route
   edit first.`, stop. Rebuild ⟨D12⟩: re-plan; if it differs, refresh and stop.)
2. `add` = plan platforms for `choices` (F2.3). Empty → result *nothing to add*.
3. For each plan endpoint in order: chain = its automatic stations + chosen branch
   stations; if non-empty, `crossover(last of chain, second-to-last of chain or the
   endpoint station)` using the plan's index and the **fresh** store. Inject the batch
   (§4.11).
4. Run *apply additions* (below). Its result is *committed* or *did not grow*.
5. If committed: P3 for the route, then P6.
6. Any throw from steps 3–5 reaches the UI, which closes the preview (ignoring errors),
   ends the guard, strips temp routes and shows `Error: <message>`.

*Apply additions* (`routeId`, `add`):

a. Find the route in the store by id → missing: throw `line not found`.
b. `grown = grow(route, add)` (§7.1). None → abandon (§7.2), result *did not grow*.
c. `before` = distinct platform ids of the route as found in (a).
d. `confirmRouteChange()`; guard *end* (F9.5) ⟨D6⟩.
e. `after` = distinct platform ids of the route re-read from the store; grew ⇔ found and
   `after > before` (partial growth counts as grown).
f. Strip temp routes (§7.3).
g. Result *committed* if grew, else *did not grow*.
Any throw in (b)–(f) → abandon (§7.2) and rethrow.

### P2 — Create (`path`, `color`)

1. `|path| < 2` → return false. (Rebuild ⟨D7⟩/⟨D12⟩ checks as in P1 step 1, where
   "differs" means the selected group no longer exists or its effective path changed.)
2. Snapshot S0; index; `add` = new-line platforms (§7.5).
3. Inject `crossover(path[0], path[1])` and `crossover(path[last], path[last−1])` computed
   on S0, in one batch.
4. `generateRoute({})`; missing action or no result → throw `generateRoute is
   unavailable` (nothing to clean: no route exists).
5. On the fresh routes, replace the new route (by id) with a copy carrying
   `bullet = next bullet` (§7.6), `shape = "square"`, `color` (when given), via
   `setRoutes(routes', false)`. Errors ignored (the route keeps its letter bullet).
6. Re-read the route → missing: discard (§7.2), return false.
7. `built = grow(route, add)`.
8. Distinct stations of `built.stNodes` (none when `built` is none) < 2 → discard, false.
9. `confirmRouteChange()`; guard *end*.
10. Distinct platform ids of the re-read route < 2 (the commit silently did nothing) →
    discard, false.
11. Strip temp routes; P3; P6; return true.
    Any throw in 6–11 → discard and rethrow. P3 never throws; today P6 can, which would
    discard a line already committed ⟨D20⟩.

### P3 — Provision service (`routeId`) — F4

1. Auto trains off → stop. 2. Route missing or cycle ≤ 0 → stop. 3. Service (F4.2).
4. Train length (F4.3). 5. Re-read cycle. 6. Schedule (F4.4). 7. Free cars (F4.5).
8. Free fleet cap (F4.6). 9. Spawn now (F4.7). Exceptions: log, stop.

### P4 — Apply to every line

Real routes from the **store**, in array order: P3 for each (each swallows its own errors
and untimed lines are skipped by P3); then P6; return the count of real routes.

### P5 — Apply per-line service (`routeId`, `service`)

1. Route missing from the store → false.
2. `next` = settings with this route's service set — or **removed** when `service` equals
   the city-wide cars and all four headways.
3. Prune `serviceByRoute` to ids present in the store's routes (temp included) ⟨D2⟩; save.
4. Cycle ≤ 0 → false ⟨D10⟩.
5. P3; P6; true. Any exception → log `applyLineService`, false.

Rebuild ⟨D10⟩: return one of *applied* (step 5), *saved, untimed* (step 4) or *failed*
(step 1 or an exception), shown as `<label> rescheduled`, `Saved — it applies once the
game has timed this line.` and `Could not apply the service to <label>.`

### P6 — Sort lines

1. Sorting off → stop.
2. `sorted` = real routes sorted by display key (`fullName ?? bullet ?? ""`) with
   `Intl.Collator(undefined, { numeric: true, sensitivity: "base" })` (stable: equal keys
   keep their order), followed by temp routes in their current order.
3. Same ids in the same order → stop. Else `setRoutes(sorted, false)`.

Today an exception in P6 propagates to its caller; rebuild ⟨D20⟩: catch it, log
`sortLines`, and carry on.

## 7. Primitives

### 7.1 Grow a preview (`route`, `platforms`) → grown route or none

1. Guard *begin*. 2. `setPreviewRoute({ …route })`. 3. `setManualRouteOrdering(false)`
   (when present). 4. `good = store.previewRoute`; `added = 0`.
5. For each platform id in order: `clearPendingStNodeChanges()` (when present);
   `changePreviewRoute({ stNodeId: id, action: "add" })`; `await
   batchPreviewRouteUpdates()`; if the new `previewRoute` has **more `stNodes` entries**
   than `good` → `good` = it, `added++`; else `setPreviewRoute(good)` (roll back). A throw
   → `setPreviewRoute(good)`. A rejected platform is skipped; the loop continues.
6. Return `good` if `added > 0`, else none. The preview stays open and the guard held; the
   caller commits or abandons.

### 7.2 Abandon / discard

- *Abandon* (extend): try { `setPreviewRoute(null)`; strip temp routes } ignoring errors;
  then guard *end*.
- *Discard* (create, route id known): try { `setPreviewRoute(null)`; guard *end*;
  `deleteRoute(id)`; strip temp routes }, stopping silently at the first error.

### 7.3 Strip temp routes

Keep routes with `tempParentId == null` and a non-empty `stNodes`; if any was dropped,
`setRoutes(kept, true)`. Then purge orphaned trains.

### 7.4 Purge orphaned trains

If `setTrains` exists: keep trains whose `routeId` is a current route id; if any was
dropped, `setTrains(kept)`.

### 7.5 New-line platforms (`path`)

`pair(a, b)` = for `a`'s platforms in order, for each platform in its
`adjacentPlatforms` order, the first that belongs to `b` → `(aPlatform, bPlatform)`; none if
not found.
1. `pair(path[0], path[1])` → add both.
2. Every middle station (`path[1 … last−1]`) → add both platforms in `stNodeIds` order.
3. `pair(path[last], path[last−1])` → add only its first element.
De-duplicate keeping the first occurrence. Result: termini single-platform, middles
double, so no station reaches multiplicity 3.

### 7.6 Next bullet

`1 + max(parseInt(bullet, 10))` over real routes with a parseable bullet (`"10X"` counts
as 10); `1` when none. Letters are never used.

---

## 8. User-facing text (authoritative)

The first table is today's text. A rebuild uses it with the replacements of §8.1 applied.

| Where | Text |
|---|---|
| Window | title/tooltip `Auto Lines` |
| Tabs | `Extend` · `New line` · `Per line` · `Settings` |
| Reload | `↻` (aria-label/title `Reload options`) |
| Extend empty | `No lines in this city.` / `No line can be extended right now.` |
| Extend no action | `No extension possible for this line.` ⟨D15⟩ |
| Extend fork | `Fork after <station>:` · `— Don't extend —` · `→ <terminus>` |
| Extend list tag | `New` |
| Extend button | `Extend` |
| Extend status | `Applying…` · `Pick a branch at the fork.` · `Line extended` · `Could not extend.` · `Error: <msg>` |
| Extend toast | `Line extended!` |
| New empty | `No stations without a line.` |
| New fork | `Continue from <junction> to:` · `— Don't continue —` · `→ <end>` |
| New preview | `Change color` (title `Change the line color`) · `<N> stations` · `Could not form a line.` |
| New busy | spinner `Creating line…` · status `Creating…` |
| New buttons | `Create line` · `Create another line` |
| New result | `Line created successfully!` · toast `Line created!` · `Could not create the line.` · `Error: <msg>` |
| Per line empty | `No lines in this city.` |
| Per line fields | `Cars per train` · `Peak` · `Midday` · `Off-peak` · `Night` · suffix `min` |
| Per line notes | `This line runs on its own service — it keeps it when the line is extended.` · `This line follows the city-wide settings.` · `Today it runs <c>-car trains every <p> / <m> / <o> / <n> min — a period is served by whole trains over the round trip, so it lands near the figure asked for.` |
| Per line button / status | `Apply to Line <bullet>` (`Apply`) · `Line <bullet> rescheduled` · `The game has not timed this line yet.` ⟨D1⟩ ⟨D10⟩ |
| Settings toggles | `Auto trains` · `Sort lines by name` |
| Auto trains note | on: `Every line the mod builds or extends gets trains, the cars they need, and the schedule below.` off: `Lines are built and extended without trains — run them yourself from the game's line panel.` |
| Sort note | on: `The game's line list is put back in name order whenever the mod changes the network. Lines sharing a colour stay grouped together, as the game groups them.` off: `The line list keeps the order you gave it — the mod never reorders it.` |
| Settings headings | `Trains` · `Headways` |
| Cars note | `Capped at what the line's train type takes.` ⟨D11⟩ |
| Headways note | `How often a train runs in each period. The trains needed follow from the line's round trip, so a longer line gets more of them. A line given its own headways in the Headways tab keeps them.` ⟨D17⟩ |
| Settings buttons / status | `Reset to defaults` · `Apply to every line` · `Applied to 1 line` / `Applied to <N> lines` |
| Line label | `Line <bullet>` ⟨D1⟩ |
| Group label | `<A> ↔ <B>` (fallback `<name1>, <name2>`) |
| Console | `SubwayBuilderAPI not found!` · `internal store not found — mod disabled.` · `api.ui.addFloatingPanel / React unavailable — mod disabled.` · `mod loaded.` · `could not install the <name> hook:` · `adopted <N> orphan track(s) the save load would have deleted.` (all prefixed `[AutoLines]`) |

### 8.1 Rebuild copy changes

| Decision | Today | Rebuild |
|---|---|---|
| D1 | `Line <bullet>` in pickers, `Apply to Line <bullet>`, `Line <bullet> rescheduled` | the line label (glossary): `<label>`, `Apply to <label>`, `<label> rescheduled` |
| D7 | — | `Finish or discard your route edit first.` (status, Extend and New line) |
| D10 | `The game has not timed this line yet.` | `Saved — it applies once the game has timed this line.` · new failure status `Could not apply the service to <label>.` |
| D11 | `Capped at what the line's train type takes.` | `Held to what the line's train type allows (heavy-metro: 5–15).` |
| D12 | — | `The network changed — check the plan and try again.` (status, Extend and New line) |
| D15 | `No extension possible for this line.` | removed |
| D17 | `… A line given its own headways in the Headways tab keeps them.` | `… A line given its own service in the Per line tab keeps it.` |

## 9. Visual constants

`#3b82f6` fallback line color · `#f0c040` fork prompt · station dot fill
`var(--background, #15171c)` · addition row `rgba(127,127,127,.14)`.

## 10. Persistence summary

| Key | Owner | Shape |
|---|---|---|
| `autolines-service-settings` | the mod | F5.4 |
| `floating-panel-autolines` | the game (mod clamps it) | `{x, y, width, height}` |

## 11. Constants

| Name | Value |
|---|---|
| Defaults | auto trains on · sort on · 10 cars · 5 / 15 / 30 / 60 min · `serviceByRoute` `{}` |
| Ranges | cars 1–15 · headways 1–240 min |
| Panel | 500 × 700 default · 320 × 380 min · 8 px margin |
| Fallback train type (`heavy-metro`) | minCars 5 · maxCars 15 · carsPerCarSet 5 · carCost 2 700 000 |
| Planar scale | 102 000 m/° lng · 111 000 m/° lat |
| Detour ratio | 1.6 |
| Direction sample | 120 m |
| Coord-key probe | 8 platforms |
| Overlay | width 4.5 · glow 13.5–27 · opacity 0.15–0.6 · period 1800 ms · dot r 5 / stroke 2 · retry 120 ms × 25 |
| Guard fiber walk | 500 steps |
| Demand period by hour | 0–2 night · 3–5 off-peak · 6 midday · 7–9 peak · 10–15 midday · 16–18 peak · 19 midday · 20–22 off-peak · 23 night (out of range → off-peak) |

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

| # | Network | Line | Expected plan |
|---|---|---|---|
| E1 | a(0,0)–b(1,0)–c(2,0)–d(3,0) | a#1 a#2 b#1 | one endpoint **b**; auto C, D; platforms `b#2 c#1 c#2 d#1` |
| E2 | same | b#1 b#2 c#1 | endpoints b (auto A) and c (auto D) |
| E3 | same | a#1 a#2 b#1 b#2 c#1 | b is never an endpoint |
| E4 | a–b only | a#1 a#2 b#1 | no endpoint, no action |
| E5 | a–b–c, c–d(3,1), c–e(3,−1) | a#1 a#2 b#1 | auto C; fork at C with D, E; choosing E → platforms `b#2 c#1 c#2 e#1`; option D = `c#2 d#1` |
| E6 | E5 plus d–f(4,2) | a#1 a#2 b#1 | option F: stations `d f`, platforms `c#2 d#1 d#2 f#1` |
| E7 | a–b, b–c, b–d(1.5,1), c–d | a#1 a#2 b#1 b#2 c#1 | no action (d loops back onto the line) |
| E8 | E1 | a#1 | one endpoint; auto B, C, D |

### 12.3 New line

| # | Group | Expected |
|---|---|---|
| N1 | a(0,0)–b(1,0)–c(2,0) | path `a b c`, no fork; platforms `a#1 b#1 b#2 c#1`; label `A ↔ C` |
| N2 | path `a b` | platforms `a#1 b#1` |
| N3 | b(1,0)–x(2,0)–y(3,0)–c(4,0), b–f(0,1), b–g(0,−1), c–d(5,1), c–e(5,−1) | base `b x y c`; fork at b (start) options F, G; fork at c (end) options D, E; choosing F and D → `f b x y c d` |
| N4 | N3 with g replaced by h(1.5,1) | h bends back at b → dropped; f folded in: base `f b x y c`; one fork at c |
| N5 | a(0,0)–b(1,0)–c(2,0), c–d(3,1)–d2(4,2), c–e(3,−1) | base `a b c`; fork at c: options E (`e`) then D2 (`d d2`); choosing D2 → `a b c d d2` |
| N6 | N5 with d2 at (2.2,1.5) | the branch stops at d: options `d`, `e` |
| N7 | a–b–c with a chord a–c whose rail bows through (1,1.5) | chord is a detour: path `a b c` |
| N8 | a(0,0), b(1,0), c(0.5,1); links a–b, b–c, c–a | pure cycle: a's neighbors are `[b, c]`, so the first step is c: path `a c b`; label `A ↔ B` |
| N9 | (effective-path rule alone, on a given corridor) base `b x y c`; fork at b (start) with option `f`; fork at c (end) with option `d f` | choosing both: attach `f` → `f b x y c`, attach `d f` → `f b x y c d f`, de-duplicate → `f b x y c d` (today); rebuild ⟨D18⟩ → `f b x y c d` as well, because the second branch is cut before its first repeated station |

### 12.4 Live acceptance checklist

Run in the game (F11) on a scratch save, reading the store before and after each step.
"Line invariants" below means: station multiplicity distribution `{1: 2, 2: N}` (§2);
`stComboTimings` non-empty; no temp route; no route with 0 `stNodes`; no train whose
`routeId` is missing; no new `[GameLoop] Tick error: Route not found` or `[AutoLines]`
error in the console; no "Unsaved Route Changes" modal; `previewRoute` null afterwards;
every track the mod added is listed by a track group.

1. **Load**: exactly one `[title="Auto Lines"]` element after a full relaunch and after
   a city reload; console shows `[AutoLines] mod loaded.`
2. **Window**: with the panel open, scroll-zoom and drag-pan the map. Close the panel,
   set `localStorage["floating-panel-autolines"]` to
   `{"x":5000,"y":5000,"width":500,"height":700}`, reload, open the panel: the window's
   rect is fully inside the viewport and the stored x/y equal
   `innerWidth − 508` / `innerHeight − 708` (min 8).
3. **Create** a line from a fresh group: line invariants; bullet = next number; `color`
   = the previewed color; `shape` `"square"`; the group is gone from the list; toast
   `Line created!`; success screen.
4. **Extend at a fork**: pick a line whose plan ends at a fork; run with `— Don't extend
   —` (auto stations added; line invariants); run again choosing a branch (the branch is
   added from the new terminus; line invariants).
5. **Service** (Auto trains on), on the line from step 3: `carsPerTrain` = setting
   clamped to the type; `trainSchedule` equals F4.4 for the route's cycle; the route has
   ≥ min(current-period count, free cap) trains; `money` unchanged;
   `ownedCarsByType[type]` ≥ F4.5 target; `ownedTrainCount` ≥ F4.6 target; raising its
   cars per train to `maxCars` in the game's line panel shows no "Not enough train cars"
   toast.
6. **Auto trains off**: create a line; its `carsPerTrain` and `trainSchedule` equal what
   the game assigned at commit, and the mod spawned no train (train count right after the
   create equals the count before, plus none for that route until the game spawns its
   own).
7. **Reload the city**: every line from steps 3–6 still exists with its trains.
8. **Browsing**: switching groups and lines leaves `routes.length` unchanged and
   `previewRoute` null; closing the panel empties the `autolines-preview` source.
9. **Settings**: changed values survive a renderer reload; hand-writing
   `{"carsPerTrain":99,"headwayMinutes":{"peak":"x"}}` reads back as cars 15, peak 5;
   Reset is disabled exactly when all values are default and no per-line service exists;
   with lines `Line 10` and `Line 9`, switching sort on puts `Line 9` first in
   `routes`.
10. **Per line**: applying values different from the city's creates
    `serviceByRoute[<id>]` (rebuild: under the city ⟨D2⟩); typing the city's values back
    and applying removes it; the "Today it runs" figures equal F6.3 computed from the
    route; extending the line afterwards keeps its own `carsPerTrain` and schedule basis.
11. **Apply to every line**: every timed real line's schedule equals F4.4 for its own
    service; the status count equals the number of real lines.
12. **Rescue**: in a save file, remove a crossover's group from `trackGroups`; load it:
    the line over it is present and the console logs the adoption.
13. **Pause** ⟨D14⟩: record whether the game is paused after a create and after an extend
    (it was running before); no assertion, the value is documented in game-internals.

## 13. Decisions (current behavior → rebuild default)

| ID | Current behavior | Rebuild default |
|---|---|---|
| D1 | Pickers and statuses use `Line <bullet>`, ignoring a player-given `fullName` (the sorter uses `fullName`). | Use the line label (glossary) everywhere a line is named: pickers, the Per-line button and statuses (§8.1). An empty `fullName` counts as absent. |
| D2 | Settings, including per-line services, are global to the browser profile; applying a per-line service prunes every entry whose route id is not in the **current** city, deleting other cities' per-line services. | Storage shape: the F5.4 object with `serviceByRoute` replaced by `serviceByCity: { "<cityCode>": { "<routeId>": LineService } }` (`cityCode` missing or empty → key `"_"`). Sanitizing: F5.5 rules applied to each city map; a non-object city map is dropped. **Migration**: whenever settings are read while a city is loaded, entries of a legacy `serviceByRoute` whose route id exists in the current store move into this city's map (saved at once); the rest stay in `serviceByRoute` until found; `serviceByRoute` is removed when empty. P5 prunes only the current city's map. Reset restores the city-wide values and toggles and clears only the current city's per-line services; its enable rule looks only at the current city. |
| D3 | Extend may walk into and along stations served by other lines. | Keep (transfer stations and shared corridors are legitimate); the station list shows every station added. |
| D4 | Spawn-now spawns the full period count regardless of trains already on the line, bounded only by the global cap — reapplying or extending can over-supply. | `k = max(0, want − trains whose routeId is this route)`; spawn `k` trains at indices `floor(i × n / k) mod n`, `i = 0 … k−1`, same cap check. |
| D5 | Each endpoint is planned with its own visited set, so two ends can claim the same station (e.g. around a loop); duplicates are only removed from the platform list. | Plan endpoints in order with one shared visited set: after an endpoint is planned, its automatic stations **and every station of its fork options** are visited for the endpoints after it. |
| D6 | The guard ends right after `confirmRouteChange()`; when the commit doesn't grow the line, the preview stays open with the guard released. | Move the guard *end* after the growth check: on success end it; on *did not grow* abandon (§7.2: close the preview, strip, then end the guard). |
| D7 | No check for the player's own route edit; theirs is overwritten. A panel close mid-build doesn't cancel it. | Refuse Extend and Create while `store.previewRoute` is non-null, with status `Finish or discard your route edit first.` Keep completing a build after a panel close (it cleans up after itself). |
| D8 | Tabs, pickers and fork selects stay interactive while busy. | Disable every tab, picker, select, field and button of the panel while busy. |
| D9 | Per-line fields stay editable with Auto trains off (only the button is disabled); a draft equal to the shown values still enables Apply. | Disable the fields with Auto trains off (as in Settings); enable Apply only when the draft differs from the configured service. |
| D10 | P5 returns a boolean; every false (missing route, untimed line, exception) reads `The game has not timed this line yet.`, although an untimed line's service was saved. | Three results, three statuses (P5, §8.1). |
| D11 | Cars 1–4 are accepted but heavy-metro raises them to 5; the note only mentions the cap. | Keep the range; change the note (§8.1). |
| D12 | Fork options are identified by position; the plan applied is the one computed at selection, even if the network changed since. | Identify Extend options by terminus id (as New line does by leaf id). At click, re-plan (Extend) or re-scan and re-plan the selected group (New line). The plan **differs** when the platforms it would add for the current choices differ, or the set of (fork station, option terminus ids) differs. If it differs: keep each choice whose fork still offers that terminus id, drop the others, refresh, and show `The network changed — check the plan and try again.` without applying. |
| D13 | Extend list of a line with > 2 termini follows DFS order. | Keep. |
| D14 | Pause state not managed. | Keep; checklist item 13 records it. |
| D15 | `No extension possible for this line.` is practically unreachable (the picker lists only growable lines). | Drop it. |
| D16 | Extend fork branches are unbounded and may span far into the network. | Keep (matches "no length cap"). |
| D17 | The headways note points to a "Headways tab". | New note (§8.1). |
| D18 | Effective-path de-duplication drops repeated stations wherever they are, possibly leaving non-adjacent consecutive stations. | When attaching a chosen branch, cut it before its first station already in the path; the path stays contiguous. |
| D19 | ↻ keeps fork choices and the per-line draft. | ↻ also clears both fork-choice maps and the draft. |
| D20 | P6 is unguarded: a throw propagates (in P2 it would discard a committed line; in a settings save it breaks the handler). | P6 catches, logs `sortLines`, and carries on. |

Non-functional (rebuild): plans, growable-line filtering and group scans are computed once
per (tab entry, selection, refresh), never per render; on the reference city (São Paulo,
~16 lines) a tab switch, selection or branch choice renders its result within 250 ms.

## 14. Out of scope

Not implemented: removing stations from a line, shortening, deleting or merging lines,
naming lines (`fullName`), drawing track or stations (except the crossover diagonals of
F9.1), choosing a train type (routes keep the game's default, treated as `heavy-metro`
when absent), localization (English only), undo.
