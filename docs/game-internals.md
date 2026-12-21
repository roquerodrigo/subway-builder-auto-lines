# Subway Builder — game internals (reverse-engineered, 1.8.0)

Everything Auto Lines relies on that the public modding API does not cover, as of
**game 1.8.0** (2026-11-19). It was read statically from the shipped renderer bundle
(`app.asar` → `dist/renderer/public/main-*.js`, `GameMain-*.js`, `manualTrainOps-*.js`,
`sim-*.js`); see [`inspecting-the-game.md`](inspecting-the-game.md) for the method. Names
below are the bundle's own identifiers (functions and store actions keep readable names;
property strings sit behind an obfuscated string table). Points not yet confirmed in the
running game are listed in functional-spec §12.5; record each live confirmation here.

The section "What changed since 1.6" at the end lists what invalidates older notes.

---

## 1. The internal store

`window.__subwayBuilder_storeCallbacks__` exposes exactly `{ getState, setMoney,
setTicketCost }`. `getState()` returns the live **zustand** store state (plain, no
middleware, not frozen). Every `set` copies the previous state (`Object.assign({}, prev,
next)`), so a property assigned onto the state object survives later sets; the game reads
actions through hooks/selectors, so a replaced action is only seen by code that reads it
after the replacement (see §9 for `loadSave`).

State used by the mod: `stations, stNodes, routes, tracks, trackGroups, trackGraph,
signals, trains, ownedTrainCount, ownedCarsByType, money, timeConfig, previewRoute,
pendingStNodeChanges, trackEditSession, yardsEnabled, yards, gameSessionId,
currentSaveInfo, cityCode`.

Actions used or relevant: `generateRoute, setRoutes, deleteRoute, updateRouteProperty,
applyRouteStNodesChange, setPreviewRoute, discardPreviewRoute, setManualRouteOrdering,
clearPendingStNodeChanges, changePreviewRoute, batchPreviewRouteUpdates,
confirmRouteChange, setTracks, buyTrains, setMoney, setOwnedTrainCount,
spawnTrainAtStation, generateTrain, setTrains, loadSave, generateSave`.

"Sim host": with it active, some train operations are forwarded to a worker
(`sendSimHostOp`) and return before they take effect; mod reads of sim-driven state can
lag one frame. Route, track and settings writes stay on the main store.

---

## 2. Stations and platforms

- **Any number of platforms.** Stations are drawn with 1, 2, 4 or any number of lanes
  (`trackLanesType` `single | parallel | quad`, or a free-form `stationLayout`). A platform
  (stNode) exists wherever exactly two station tracks meet; a station's `stNodeIds` are its
  non-yard platforms. Single-track station: 1. Quad: the outer lanes. Pocket ("Turnaround")
  stations have no boarding platforms: every lane becomes a stNode, the station carries
  `noBoarding: true`. Lanes switched to yard berths are excluded.
- `stNode = { id, center:[lng,lat], trackIds:[a,b], buildType, isYard? }`. `trackIds` are
  the two station tracks meeting at the center (usually `X@@1`/`X@@2` from a midpoint split,
  in `tracks` order — no direction meaning).
- `station = { id (= trackGroupId), companyId, name, coords, trackIds, trackGroupId,
buildType, stNodeIds, routeIds, stationType, createdAt, noBoarding?, maxCars? }`;
  `nearbyStations` is added by `setStations`. `stNodeIds` order follows the station tracks'
  order in `state.tracks`.
- Platform track `type` is `"station"` for stations with ≤ 2 lanes and `"express-station"`
  for wider ones; lanes without a platform are `type: null` even inside the station group.
- `station.maxCars` limits train length on routes calling there (the route panel caps cars
  at the smallest one).
- `station.routeIds` is rebuilt by every `setRoutes` (`updateStationRoutes`).

---

## 3. Connectivity — `trackGraph`

- `Map<key, edge[]>` built by `buildTrackGraph({ tracks, allowedBuildTypes:
["constructed"], excludeYardTracks: true })` inside `setTracks`: only **constructed,
  non-yard** tracks are in it (blueprints never).
- **Key** (`strCoords`): `[lng, lat]` rounded to `RULES.COORD_PRECISION` decimals (default
  6, moddable; existing geometry is not re-rounded when it changes), then
  `(lat < 0 ? "S" : "") + lng + "-" + |lat|`. The "S"+lng+lat and lng+"-"+lat forms seen
  in older versions are the southern and northern hemispheres of this one rule.
  `stNode.center` comes from `unStrCoords(key)`, so keys built from centers always match.
- `edge = { trackId, trackLength, coordsString, trackIsReversed, departBearing,
arriveBearing, trackIsCrossover, trackIsYard, trackTypeId }`. A track yields the reverse
  edge only if `track.reversable`.
- Route pathfinding is bearing-aware: a turn over 120° is a "direction flip" (allowed with a
  +50 penalty), crossover edges cost +2, and stepping straight back onto the key just left
  is skipped — a train still cannot reverse at a plain dead end. A straight diagonal
  between two parallel platform ends makes two ~90° turns, not a flip.
- On save load `healTurnbackTails` rewrites `reversable` on every `type: null` track
  (true only inside a station group or on a turnback tail past a scissors crossover), so
  running-track directions — and the graph — can change after a reload.

---

## 4. Tracks and track groups

- `track = { id, coords, buildType: "constructed" | "blueprint" | "preview", displayType,
type: null | "station" | "express-station" | "yard" | "scissors-crossover", reversable,
interactable, length (m), startElevation, endElevation, trackType, createdAt,
curveType?, curveGeometry?, cantEnabled?, waterIntersectionPercentage?,
platformScreenDoors?, yardBerth?, companyId? }`.
- `trackGroup = { id, trackIds, trackLanesType: "single" | "parallel" | "quad",
centerLine, type: null | "station" | "scissors-crossover" | "yard", trackType, lanes?,
stationLayout?, platformLayout?, platformWidths?, yardRole?, companyId? }`.
- `setTracks({ newTracks, newTrackGroups?, signalsUpdate?, regenRoutesWithTrackIDs = [] |
"diff" | "every", regenStations = false, skipHistory = false, prevStationsOverride })`:
  omitted `newTrackGroups` keeps the current groups. It always re-derives stNodes
  (`getStNodes`, reusing ids by coordinate — so platform ids survive regardless of
  `regenStations`), signals, the graph, speeds, intersections, grade crossings, costs and
  geojson, re-links stale stNode references and re-paths disrupted routes.
  `regenStations` only controls stations, yards and platform geojson. Existing crossover
  signals are kept while their tracks exist; **no signal is derived for a new diagonal**.

---

## 5. Routes

```
route = { id, companyId, bullet, fullName?, color, textColor, bordered?, font?,
          textSize?: "default" | "small", catStyle?, shape, stNodes, stCombos,
          stComboTimings, waypoints?, terminusPlatformAlternates?, disruption?,
          idealTrainCount, trainType, carsPerTrain, trainSchedule?, timetableSchedule?,
          yardId?, yardAssignments?: [{ yardId, share }], createdAt,
          tempParentId?, yardDeadhead?, parkSlot? }
```

- **Closed loop**: `stNodes[0].id === stNodes[last].id`. Count station multiplicity over
  `stNodes[0 … last-1]`: intermediate stations twice, termini once. `stCombos` has
  `stNodes.length − 1` legs `{ startStNodeId, endStNodeId, path:[…], distance }`.
  Each `path` entry is `{ trackId, reversed, length, signals }` in travel order; mapping
  `trackId` to the stNode whose `trackIds` list it gives the platforms a leg runs through,
  including those of stations it passes without stopping (confirmed live: a line stopping
  only at A and D lists B and C on the outbound leg and their other platforms on the way
  back).
- **Cycle** = `stComboTimings[last].departureTime` (`getRouteCycleTimeSeconds`; 0 when
  untimed). Timings are produced only by `estimateRouteTimes` inside `updateRoute` (stop or
  track edits) and reused when paths and speeds are unchanged — changing `carsPerTrain`
  does not re-time a route.
- **Shape** values in the editor: `circle | rounded-square | square | diamond | triangle`
  (the renderer also knows `rounded, notch, hexagon, octagon`). Shown name:
  `fullName || bullet + " " + t("entities.train")`.
- `generateRoute({ customBullet, customFullName, customColor, customShape, trainType,
customTextColor, customBordered, customFont, customTextSize, yardId, customCatStyle,
companyId })`: `customBullet` is honored **only when `customColor` is given**; otherwise
  the bullet is a random unused character of A–Z and 1–9 (throws "No available bullets for
  routes" when all 35 are used). Color: random unused `ROUTE_COLORS` entry; shape defaults
  to `"circle"`; `trainType` `"heavy-metro"`; `carsPerTrain = stats.defaultCars ??
stats.minCars`; no `trainSchedule`/`timetableSchedule` (so no automatic service);
  `idealTrainCount: 0`. Ends with `setRoutes([...routes, r], true)` and `onRouteCreated`.
- `setRoutes(routes, regen = true)`: always runs `updateStationRoutes`, track usage, fare
  groups and `onScheduleChange` (when `trainSchedule`, `timetableSchedule` or
  `idealTrainCount` changed); drops temp routes whose parent is gone, with their trains
  (`[setRoutes] Dropping N orphaned temp route(s)…`); `regen` only gates
  `recalculateAllRouteGeojsons`.
- `updateRouteProperty(id, key, value)`: a raw `{...route, [key]: value}` write — no
  timings, no `setRoutes`, no hooks, no checks. The game's own UI writes schedules and car
  counts through `setRoutes(updatedRoutes, false)` (`dispatchRouteEdits`), with its checks
  (TPH, cars, station `maxCars`, yard berths) done beforehand in the UI.
- `deleteRoute(id)`: removes the route and its temp children (and the children's trains),
  strips `routeIds`. It does **not** delete the route's own trains (the UI forbids deleting a
  route with trains; the public `api.build.deleteRoute` deletes them first).
- **Temp routes** (`tempParentId`): _redirect_ (`"<bullet> (temp)"`, made at commit when a
  train can't be re-anchored on the edited route) and _yard deadhead_ put-in/pull-out
  (`yardDeadhead`, `"<bullet> (yard)"`, `parkSlot`; yard-parked trains hang off these). The
  game cleans up by itself: each tick `removeEmptyTempRoutes`, `setRoutes` drops orphaned
  temp routes, and the tick removes trains whose route is missing ("Route not found for
  train … — removing orphaned train"). **A mod must not strip temp routes.**
- **Line list order**: `buildColorGroups(routes)` — buckets by color in first-appearance
  order, array order inside a bucket. Drag-and-drop writes `setRoutes(newRoutes, false)`.

---

## 6. Editing a route

### Direct commit (preferred)

`applyRouteStNodesChange(routeId, closedStNodes, { clampSchedule?, dryRun?, waypoints? })`
→ `{ success, scheduleClamped?, requiresScheduleClamp? }`:

- `closedStNodes` are platform **objects** (it compares `[0].id` with `[last].id`); fewer
  than 2 → "Route must have at least two stations"; not closed → "Route doesn't loop back
  to the start".
- **Licence gate**: unlicensed installs get `{ success: true }` with nothing committed —
  always read the route back.
- `updateRoute(...)` builds legs, timings and re-anchors the route's trains; a leg without
  a path throws ("No path found between <id> and <id>").
- Then `clampScheduleToTPHLimit` against the effective trains-per-hour limit (train type
  `tphLimit`, lowered by grade crossings and shared track): if the schedule must change and
  `clampSchedule` is not set → `{ success: false, requiresScheduleClamp: { tphLimit } }`
  (no toast, nothing committed).
- `dryRun` → returns `{ success: true, scheduleClamped }` without committing.
- Commit: `setTrains(newTrains)`, `setRoutes(newRoutes, true)`, invalidates passenger
  movements.
- Any error → red toast "Can't confirm route change" (with an explanation) and
  `{ success: false }` — also on a dry run.
- No preview, no pause, no route-edit guard.

### The editor flow (what the game's UI does)

- `setPreviewRoute(route)` pauses the game and stores `previousPauseState`; `null`
  restores it. **Every** non-null call overwrites `previousPauseState` — including the
  internal call at the end of each successful batch — so after any successful batch the
  saved value is `true` and closing leaves the game paused.
- `setManualRouteOrdering(bool)` (default false). `clearPendingStNodeChanges()`.
- `changePreviewRoute({ stNodeId, action: "add" | "remove" })`: ignored without a preview or
  for an unknown stNode; a yard platform (`isYard`) gets the toast "Station track is a
  yard" and is not queued.
- `await batchPreviewRouteUpdates()`: de-duplicates the queue (one entry per stNode).
  Manual ordering strips the closing duplicate, appends the new stNodes, closes the loop
  again; automatic ordering calls `window.electronAPI.findRoutePathOrder({ stNodes,
trackGraph, stations, tracks })` (main process). It checks station `maxCars` against the
  route's `carsPerTrain`, rebuilds via `updateRoute` and sets the new preview. **It never
  throws**: failures show a 9 s red "Can't change route" toast and leave the preview as it
  was.
- `confirmRouteChange(opts?)` → `applyRouteStNodesChange(preview.id, preview.stNodes,
{ ...opts, waypoints })`; closes the preview only on success. Without `clampSchedule` an
  over-limit line fails silently (see above).
- `discardPreviewRoute()` closes the preview and clears both queues.
- The game's own agent tool `set_route_stops` sets a whole stop list this way: manual
  ordering on, preview, remove every old stop, add every new one, one batch,
  `confirmRouteChange({ clampSchedule: true })`.

### The "Unsaved Route Changes" guard

`RouteEditGuard` (in the navigation panels) shows the dialog when `previewRoute !== null &&
userAction !== "draw-line-track"`. `userAction` is not in the store: it lives in a React
context whose value is `{ userAction, setUserAction, … }` (the exposed value is
`userActionOverride ?? userAction`; `setUserAction` with anything but `"none"` clears the
override). It is reachable from any element inside the UI provider — e.g. a mod's top-bar
button `[title="<tooltip>"]` — by reading the element's `__reactFiber…` property and
walking `.return` until `memoizedProps.value` has a `setUserAction` function and a
`userAction` key (a second context, `LayerUiContext`, has `userAction` but no setter).
Values seen: `none`, `draw-line-track`, `select-journey-location`, `measure-distance`
(override), `draw-parallel-yard`. Closing the active panel group sets `"none"`. The dialog's
Confirm commits with `clampSchedule: true`; Discard calls `discardPreviewRoute`.

---

## 7. Crossovers (terminus turnaround)

- A terminus needs a graph path from the arrival platform to the opposite running track;
  route building never creates one. Without it the leg fails ("No path found…").
- **Auto Crossover** (`settings.autoCrossover`, default **false**) only acts while drawing
  track/stations: `autoPlaceStationCrossovers` puts blueprint crossovers on the running
  parallel/quad group next to each end of a new or touched station (runs ≥ 40 m), never on
  the station itself.
- The game's own crossover (`createScissorsCrossover` → `makeNewScissorsCrossover`) refuses
  station groups, splits a running parallel/quad group into a window
  (`SCISSORS_CROSSOVER_LENGTH`, 40 m, longer for the turn radius), adds **two** S-curve
  diagonals (`type: "scissors-crossover"`, `reversable: true`, `interactable: false`,
  `buildType: "blueprint"`), appends them to the window group and retypes it
  `"scissors-crossover"`, adds **two crossover signals** and makes the turnback tails
  reversable. It costs money when `buildBlueprints` builds it.
- Turnback tails: `getTurnbackTailRailIds` marks the running rails between a crossover
  window and the dead end or station beyond it, and `healTurnbackTails` (on every load)
  sets `reversable` true exactly on station-group tracks and those tails.
- The UI hint "line terminus without crossover" (`deriveTerminusCrossoverGaps`): for a
  non-loop route, each terminus station (station of the first and last stNode) whose
  station group is not `trackLanesType: "single"` needs a `scissors-crossover` group with
  a `centerLine` point within **250 m** (`lngLatDistanceM`) of `station.coords`.
  `station.trackGroupId` names the station's group. The mod's turnaround check reuses this
  rule (spec §4.11).
- A single straight diagonal between the far ends of two platform tracks also gives the
  pathfinder a turnaround, but trains take it as a hairpin: two ~90° turns a few meters
  apart, visibly snapping between platforms. The mod no longer builds it (spec D30).
- `api.build.placeBlueprintTracks` forces `type: null, reversable: false, interactable:
true, buildType: "blueprint"`, and `buildBlueprints` builds **every** pending blueprint
  of the player and charges for it — not usable for a reversable diagonal.
- On load `countPhantomBlueprintCrossovers` warns at ≥ 10 blueprint crossovers sitting on
  constructed track (an old 1.4.x bug); constructed diagonals don't count.

---

## 8. Trains, schedules and stock

- **`trainSchedule`** = `{ highDemand, mediumDemand, lowDemand, veryLowDemand? }` train
  **counts** per time-of-day tier (`veryLowDemand ?? lowDemand`; loading fills it in).
  Nothing in the game enforces `high ≥ medium ≥ low ≥ veryLow`; only
  `getTrainOperatingSchedule` assumes nesting (a train index ≥ `highDemand` logs a warning).
- **`timetableSchedule`** = `{ mode: "frequency" | "timetable", periods: [{ id, name,
startHour, endHour, headwaySeconds }] }`; default periods `early-morning` 5–6, `am-peak`
  6–9, `midday` 9–16, `pm-peak` 16–19, `early-night` 19–23, `night` 23–5. In timetable mode
  the count is `ceil(cycle / headway)` of the active period and `trainSchedule` is ignored.
  The UI toggle is behind the experimental flag `TIMETABLE_SCHEDULING` (off by default).
- A route runs automatically only when `isScheduleComplete` (`trainSchedule` set, or
  timetable mode).
- **Tiers** (`HOUR_DEMAND_LEVELS`): veryLow 0–2, 23; low 3–5, 20–22; medium 6, 10–15, 19;
  high 7–9, 16–18. API: `getHourDemandLevels()`, `getDemandLevel(hour?)`. Decreases at tier
  boundaries are smoothed over ±min(cycle, 5400 s).
- **Auto-spawn**: every sim tick, for each real, non-disrupted, schedule-complete route, if
  its active trains are below the ideal count it spawns at most one train (unless
  `trains.length + spawnedThisTick ≥ ownedTrainCount`), at the midpoint of the largest gap
  (`findOptimalSpawnStation`). Nothing spawns when the longest platform is shorter than the
  train (`carsPerTrain × carLength`). Setting the schedule is enough; no manual spawn needed.
- **Yards** (per save, `yardsEnabled`, chosen at game setup, default off): a route without
  a yard (`yardId`/`yardAssignments`) never auto-spawns and manual spawns throw; trains park
  in berths (`train.parked`) and run via deadhead temp routes; cars are counted per fleet
  pool (`computeFleetPools`, real routes only).
- `spawnTrainAtStation(routeId, index)`: `index` is checked against `stNodes.length` but
  used as a **stCombo** index — valid `0 … stNodes.length − 2`. Errors become a red toast
  and `{ success: false, error }`; success shows a "Train spawned" toast. Under the sim host
  it is forwarded and returns at once. `generateTrain(routeId)` spawns at leg 0 (or stables
  in a yard). Spawning consumes nothing.
- **Cars**: a train uses `carsPerTrain || stats.carsPerCarSet` cars. Without yards, cars
  needed for a type = max over tiers of Σ (routes of the type, temp included)
  `schedule[tier] × cars` (+ timetable routes' max trains × cars); both "add a train" and
  "increase cars per train" (`notEnoughCarsToIncrease`) are gated on
  `ownedCarsByType[type]`. Loading raises illegal low car counts (`raiseIllegalCarsPerTrain`).
- **heavy-metro** 1.8.0: `minCars` 5 (2 with the experimental `FLEXIBLE_CAR_COUNTS`),
  `defaultCars` 5, `maxCars` 15, `carsPerCarSet` 1, `carCost` 2 700 000, `tphLimit` 42,
  `carLength` 18.35.
- `buyTrains(count, type, companyId?)`: `count` cars; `+count` to `ownedTrainCount` **and**
  `ownedCarsByType[type]`; cost `count × carCost`; refused with "Insufficient funds…" when
  `money < cost` **even in sandbox** (where `addExpense` then deducts nothing); records a
  `trainPurchase` expense in `financialHistory` and fires `onMoneyChanged`.
- `ownedTrainCount` (starts at `RULES.STARTING_TRAIN_CARS` = 30) caps spawning, counting
  every train including parked ones; `setOwnedTrainCount(n)` is a plain set.
- Store `setMoney(m)` is a plain synchronous set (no hook). The public
  `api.actions.setMoney` is deferred to a microtask, fires `onMoneyChanged`, and is blocked
  during challenges.
- In competitive mode the cap and car stock are per company.

---

## 9. Saves and sessions

- `loadSave(save)` is **synchronous**. Order: migrations v1–v5 → `setStNodes` →
  `removeOrphanTracks(tracks, trackGroups, routes)` → dedupe coordinates →
  `healTurnbackTails` → `setTracks({ regenStations: true, skipHistory: true })` →
  `setStations` → signals → `validateRoutesAndTrains`. The save keeps `data.tracks`,
  `data.trackGroups`, `data.routes`, `data.trains`, … (version 5); routes are restored with
  their fields as saved.
- `removeOrphanTracks` now **keeps** group-less tracks that a route's legs or terminus
  alternates use ("Keeping N track(s) with no track group that routes still run on"); only
  unused group-less tracks are removed.
- `validateRoutesAndTrains` no longer drops a route with missing tracks: it empties its legs
  and timings, sets `disruption: "Tracks this route ran on no longer exist"`, tries to
  re-path it ("Service restored") and otherwise opens a restored `trackEditSession`. Only
  temp routes whose parent is gone are dropped.
- The game calls `loadSave` through a reference `StoreInitializer` captured at its first
  render, so a wrapper assigned onto `getState().loadSave` later is not used for that load
  (escape-menu loads reload the page straight into the game and race the mod loader).
- **Session id**: `gameSessionId` — a fresh v4 at module init and in `loadInitialData`
  (every new game and every load, before the save is applied); `loadSave` then restores
  `save.gameSessionId || v4()`; every save writes it. So: new game → new id; load → the
  saved id; "save as" and autosaves keep the id (one id per playthrough lineage); a save
  without the field gets a new id on each load until saved again. `onCityLoad` fires inside
  `loadInitialData`, i.e. before the restore. `api.gameState.getGameSessionId()` returns it.
- `currentSaveInfo = { id, name }` (set by `loadSave` and manual saves);
  `api.gameState.getSaveName()` returns its name or null.
- **The renderer persists across games**: exit to menu is SPA navigation; loading from the
  menu does not reload; mods run once per renderer. Only an escape-menu load or an import
  reloads the page. Module state of a mod therefore leaks into the next game unless the mod
  scopes it by session.
- There is no slot for mod data inside a save.

---

## 10. Modding API (`window.SubwayBuilderAPI`)

- **Loader**: at app boot (`requestIdleCallback`), each enabled mod's script runs once via
  `new Function("__modName", "(function(){ 'use strict'; try { <script> } catch (e) { … }
})()")` at global scope. Before each run the loader removes that mod's UI and sets the mod
  context. `version` is `"1.0.0"`. The top-level object and its namespaces are frozen
  (`utils` is not). `utils.React` is the host React.
- **Mod context**: the current mod id is set only during the script's synchronous run and
  during hook callbacks. `api.storage.get/set/delete/keys` called from React renders, event
  handlers or timers log "called outside of mod context" and do nothing — capture
  `api.storage.scoped()` at load time. Storage is async IPC to `<userData>/mod-data/<id>.json`,
  one file per mod, shared by every save.
- **Hooks** return an unsubscribe function. `onGameInit` (new game only; skipped when a save
  is loaded), `onGameLoaded(saveName)` (inside `loadSave`; replays on subscription when a
  save is loaded), `onGameSaved(saveName)`, `onGameEnd` (exit to menu, quit, escape-menu
  load before its reload, leaving the tutorial), `onCityLoad(cityCode)` (end of
  `loadInitialData`, no replay), `onMapReady(map)` (no replay), `onScheduleChange`,
  `onRouteCreated`, `onRouteDeleted`, `onTrainSpawned`, `onPauseChanged` (fires for route and
  track edit pauses), and more. `reloadMods()` clears every mod's hooks and UI, re-runs the
  mods and replays `onMapReady`, `onGameInit` (new-game session only), `onCityLoad`,
  `onDemandChange`, `onGameLoaded`. Re-running a script by other means (e.g. CDP
  re-injection) clears only its UI — its hooks are then registered twice.
- **UI**: `registerComponent`, `addToolbarButton`, `addToolbarPanel`, `addFloatingPanel`
  upsert by id (no unregister needed); each call makes a new component, so re-registering
  remounts it and closes an open panel. `onGameEnd` clears **all** mods' UI
  (`uiComponents.clear()`); city load no longer clears anything. Buttons render as
  `<div title="…">` in an inline `flex items-center gap-1` row. `icon` keys into the full
  lucide set (`Waypoints` exists; unknown icons log and render nothing).
- **`addFloatingPanel`** (defaults 500 × 400, min 300 × 200): portaled into
  `#mod-overlay-root` (`fixed inset-0 z-50 pointer-events-none`); the window itself is
  `fixed z-50 pointer-events-auto` on its own rectangle, so the map stays interactive. It
  renders `React.createElement(render, { width, height: height − 50 })` in a `flex-1
overflow-hidden p-2` box (the mod scrolls its own content). Geometry is saved to
  `localStorage["floating-panel-<id>"]` as `{ x, y, width, height }`, only while the panel is
  open, and is not clamped on read (default position x = `max(50, innerWidth − w − 80)`,
  y = 60; dragging clamps x to `[0, innerWidth − 100]`, y to `[0, innerHeight − 50]`).
- `ui.showNotification(message, type = "info", title?)` → toast titled `title || "Mod
Notification"`; queued until a game screen mounts.
- `gameState.getRoutes({ includeTempRoutes })` includes temp routes unless
  `includeTempRoutes === false`, and returns the live array. `utils.getMap()` returns the
  map set at `onMapReady` (null after removal). `utils.getCityCode()`, `utils.getConstants()`
  (`RULES`), `trains.getTrainType(id)` (live `TRAIN_TYPES[id]`).
- Network: mods can reach first-party hosts, `localhost` and `127.0.0.1` only.
- **Styling**: the stylesheet is pre-built Tailwind; a class the game never uses does not
  exist (fractional and arbitrary utilities such as `top-0.5`, `left-[1.125rem]` do
  nothing). Verified present in 1.4.10 (re-check on 1.8.0): `h-5 w-9`, `h-4 w-4`, `w-20`,
  `gap-2/3`, `px-2/3`, `py-1/2`, `space-y-2/3/4`, `text-xs/sm`, `rounded-md`,
  `rounded-full`, `border-border`, `bg-primary`, `bg-primary/5`, `bg-primary/20`,
  `bg-primary-foreground`, `text-muted-foreground`, `opacity-50`, `shrink-0`, `uppercase`,
  `tracking-wide`, `text-right`, `transition-colors`, `transition-all`. Probe a class live
  by appending a hidden element and reading `getComputedStyle`.

---

## 11. Agent-control server

The main process (`initControlServer`) starts an HTTP server on `127.0.0.1` when launched
with `--control` or `SB_CONTROL` set, and writes `control.json` (`port`, `token`, `pid`,
`version`) to the data dir. `/rpc` requests are relayed to the renderer bridge
(`window.__sbControl` from the preload), which dispatches them to the registered tool set
(`coreTools`, `observeTools`, `simTools`, `sessionTools`, `hintTools`, `buildTools`) and
replies `{ ok, result | error }`. The first call disables achievements for the session.
Other dev variables seen in the main process: `SB_AUTOLOAD_SAVE`, `SB_WINDOW_TILE`,
`SB_TEST_UNOBTRUSIVE`, `SB_DEBUG_PORT`. Usage: inspecting-the-game.md §0a.

---

## Live confirmations (1.8.0, 2026-11-28)

Driven through the agent-control server and the mod panel on fresh São Paulo games
(easy mode, with and without yards), heavy-metro stations of two platforms, Auto Crossover
on in the player's settings but `autoCrossovers: false` on every drawn piece:

- `applyRouteStNodesChange` with an explicit closed sequence builds and times a new line
  and an extension in one step, with no preview, no pause change and no toast; with
  `clampSchedule: true` the commit took on a licensed install.
- A single fabricated diagonal (`type: "scissors-crossover"`, constructed, own group, no
  signal) let trains reverse at both termini with no stuck or deadlock toast — but through
  a hairpin at the platform ends, seen when watching a train arrive. Dropped (spec D30).
- Store `setMoney` + `buyTrains` + `setMoney` raised cars and the cap (30 → 33 → 44) with
  the balance unchanged.
- A `trainSchedule` written with `setRoutes(…, false)` made the game spawn the period's
  trains by itself once unpaused (non-yard save).
- Station `maxCars` was 11 for a ~200 m station; the car target used it (3 × 11 = 33).
- `getGameSessionId()` differs between two new games started without a restart, is
  restored on load, and `storage.scoped()` reads and writes from panel event handlers
  (`<data dir>/mod-data/auto-lines.json`).
- After `onGameEnd` the panel button is re-registered for the next game and the next load.
- Lines survive save and reload undisrupted.
- Turnaround check: a straight line drawn with `autoCrossovers: false` is refused by the
  mod, naming both termini, with nothing written; after `add_crossover` beside each
  terminus (the game's scissors, ~130 m out on the running group) the same line builds and
  its trains cross on the S-curve diagonals. Networks drawn with
  `autoCrossovers: true` get crossovers from the game and pass the whole scenario suite.

## What changed since 1.6 (invalidates older notes)

| Area                  | Before (1.4–1.6 notes)                                                          | 1.8.0                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Platforms             | exactly two per station                                                         | 1…N; pocket stations; `express-station` type; yard berths                                                            |
| Coord key             | "two formats by version"                                                        | one rule; prefix by hemisphere; rounded to `COORD_PRECISION`                                                         |
| Route build           | preview, one node at a time, `batchPreviewRouteUpdates` throws "No valid path…" | `applyRouteStNodesChange` direct commit; batch never throws (toast); TPH clamp; manual ordering accepts a whole list |
| `confirmRouteChange`  | no return; licence gate                                                         | returns `{ success, … }`; can fail silently without `clampSchedule`; licence gate kept                               |
| Pause                 | not tracked                                                                     | preview pauses; editor flow leaves the game paused                                                                   |
| `deleteRoute`         | removes route and its trains                                                    | removes route and temp children; not its own trains                                                                  |
| `setRoutes` 2nd arg   | full regen vs cheap write                                                       | only geojson; station links always rebuilt; orphan temp routes dropped                                               |
| `updateRouteProperty` | assumed to re-time                                                              | raw write                                                                                                            |
| Temp routes           | preview leftovers, safe to strip                                                | redirects and yard deadheads; game cleans them; stripping deletes trains                                             |
| Trains                | mod spawns                                                                      | game auto-spawns to the schedule; yards gate it; spawn index = leg index                                             |
| Schedules             | `trainSchedule` only                                                            | plus `timetableSchedule` (flagged); TPH limit                                                                        |
| heavy-metro           | carsPerCarSet 5                                                                 | carsPerCarSet 1, defaultCars 5, tphLimit 42                                                                          |
| Save load             | unowned tracks deleted, routes over them dropped                                | used tracks kept; routes disrupted, not dropped                                                                      |
| `loadSave` wrapper    | intercepts every load                                                           | captured reference; may be missed                                                                                    |
| UI registration       | wiped on city load; unregister first                                            | upsert; wiped on game end; re-register closes an open panel                                                          |
| Floating panel        | render gets `{ width, height }`                                                 | height − 50, `overflow-hidden` box, portaled overlay root                                                            |
| Persistence           | localStorage only                                                               | `api.storage` (per mod) + `getGameSessionId()` for per-save scoping                                                  |
