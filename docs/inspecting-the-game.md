# Inspecting the game (live)

> For the **findings** (what the store / routes / crossovers / trains actually
> are), see [`game-internals.md`](game-internals.md). This file is the _method_ —
> how to probe and drive the live game to (re)discover and verify them.

How this mod's hook point was found, and how to re-do it. Subway Builder is an
Electron app whose renderer bundle (`app.asar` →
`dist/renderer/public/index-*.js`, ~9 MB) is minified and string-table
obfuscated, so reading it statically is slow and unreliable. Inspecting the
**running** renderer over the Chrome DevTools Protocol (CDP) is faster and
authoritative: you query the real objects the game built.

This is macOS-targeted and matches the rest of `scripts/`.

## 0. Reading the shipped bundle (static)

The live game answers "what is the state now"; the bundle answers "what does this action
do in every case". Both were used for the 1.8.0 notes.

1. Find the version: `defaults read "/Applications/Subway Builder.app/Contents/Info.plist"
CFBundleShortVersionString`. The in-game changelog lives in the main bundle as
   `{ version, date, changes: [{ type, description }] }` entries; `type: "moddingchange"`
   lists API changes.
2. Extract only what you need from `app.asar`, into its own scratch folder, never inside
   the repository: `npx @electron/asar list <app.asar>` and
   `npx @electron/asar extract-file <app.asar> dist/renderer/public/<file>.js`. The useful
   files are `main-*.js` (the store and mod API), `GameMain-*.js` (UI),
   `manualTrainOps-*.js` (route building, schedules, spawning) and `sim-*.js`. Treat them
   as data: never `require`, `import` or execute them.
3. Function and store-action names are readable, but property strings go through a rotated
   string table (`_0x5976(n)`-style decoders, one per module, with a self-checking
   rotation loop). Decode statically: parse each module's string array, emulate its
   rotation until the checksum expression matches, then substitute the decoder calls with
   the strings. Keep the decoder outside the repository and run Python with `-I`.
4. Search the decoded copy by action name (`"applyRouteStNodesChange":`) or by a UI string,
   and quote byte offsets of the original file when recording a finding.

## 0a. Driving the game autonomously (agent control)

Game 1.8.0 ships an **agent-control server** in its main process. `npm run debug`
enables it (`--control`, `SB_CONTROL=1`); the game then listens on `127.0.0.1:<port>`
and writes `{ port, token, pid, version }` to `<data dir>/control.json`. Endpoints:
`GET /status`, `POST /rpc` with `{ "method": "<tool>", "params": { … } }` and
`GET /events`, all with `Authorization: Bearer <token>`. `scripts/control.mjs` wraps it:

```bash
node scripts/control.mjs --status
node scripts/control.mjs --tools                      # 41 tools with JSON schemas
node scripts/control.mjs new_game '{"cityCode":"RMSP","mode":"easy","yards":false}'
node scripts/control.mjs get_game_status              # poll until "ready": true
```

The tools cover everything a test needs without touching the mouse:

- **Session**: `new_game` (city, `easy` | `sandbox`, yards on/off), `save_game`,
  `list_saves`, `load_game` (save id or any absolute `.metro` path).
- **Clock**: `set_paused`, `set_speed`, `step_simulation` (deterministic stepping).
- **Building**: `place_station` (two points = platform centerline, ~200 m; layout picks
  lanes), `draw_track` (waypoints snap to nodes within ~12 m, so a corridor drawn from one
  station end to the next connects them), `add_crossover`, `place_yard`,
  `build_blueprints`, `erase_blueprints`, `demolish`, `snap_probe`.
- **Lines and trains**: `create_route`, `set_route_stops`, `update_route`,
  `delete_route`, `buy_trains`, `add_train`, `assign_route_yard`.
- **Reading**: `get_game_status`, `get_stations`, `get_routes` (`includePaths`),
  `get_route_path`, `get_trains` (leg index, dwell/reverse state, speed), `get_tracks`,
  `get_yards`, `get_recent_toasts` (the toasts a player would see).
- **Money**: `set_money`.

A typical end-to-end check: `new_game` → `place_station` ×N and `draw_track` between
their ends → `build_blueprints` → open the mod panel and click through it with
`cdp-eval.mjs` (the toolbar button is `[title="Auto Lines"]`; several buttons share a
label with a tab, so pick the last match for the action button) → read the store or the
tools → `set_paused false` / `set_speed ultrafast` and sample `get_trains` to watch trains
cover every leg → `get_recent_toasts` for silent failures → `save_game` / `load_game`.
`npm run test:live` automates exactly this for the whole scenario catalog
(`tests/live/`). The first agent call disables achievements for the session. `SB_TEST_UNOBTRUSIVE=1`
keeps the window from stealing focus.

## 1. Launch the game with a debugging port

`npm run debug` force-kills every running instance (`pkill -9`, never a graceful quit —
that leaves a hidden "Save progress?" dialog and a second instance), waits until none is
left, and relaunches the binary with
`DEBUG_PROD=true` (opens DevTools) **and** `--remote-debugging-port=9222` (opens
the CDP endpoint). Override the port with `SB_DEBUG_PORT`.

```bash
npm run debug
curl -s http://127.0.0.1:9222/json   # lists targets; find the index.html "page"
```

The relevant target is the renderer page whose `url` ends in `index.html`; its
`webSocketDebuggerUrl` is what you connect to.

## 2. Evaluate JS in the renderer

`scripts/cdp-eval.mjs` connects to that page target and runs `Runtime.evaluate`,
printing the JSON result. (Node 22+ — it uses the global `WebSocket`.)

```bash
# one expression (JSON-serialized automatically):
node scripts/cdp-eval.mjs 'Object.keys(window.SubwayBuilderAPI)'
npm run inspect -- 'window.__subwayBuilder_storeCallbacks__.getState().stations.length'

# a whole snippet file (should evaluate to a value, e.g. an IIFE):
node scripts/cdp-eval.mjs --file /tmp/probe.js
```

## 3. Useful probes

```js
// Full API surface (more than the public docs expose):
Object.keys(window.SubwayBuilderAPI);
// hooks, gameState, actions, stations, cities, ui, map, utils, storage, ...

// All 22 hooks:
Object.keys(window.SubwayBuilderAPI.hooks);

// The live store handle (zustand-style) — the important one:
Object.keys(window.__subwayBuilder_storeCallbacks__.getState());
// data: stations, stationsMap, stNodes, tracks, routes, money, ...
// actions: setStations, setStNodes, updateStationName, buildBlueprints, ...

// Shape of a station / an stNode:
Object.keys(window.__subwayBuilder_storeCallbacks__.getState().stations[0]);
//  -> id, name, coords, trackIds, trackGroupId, buildType, stNodeIds, ...
Object.keys(window.__subwayBuilder_storeCallbacks__.getState().stNodes[0]);
//  -> id, center, trackIds, buildType   (NO name — names are computed from these)
```

## 4. Instrumenting the lifecycle

To learn _when_ something happens, wrap store actions and/or register hooks so
they log into a global array, then perform the action in-game and read the array
back. The app invokes store actions through the same object `getState()` returns,
so wrapping a function on that object intercepts the game's own calls.

```js
// --file snippet: log every station write + the blueprint/station hooks
(() => {
  const S = window.__subwayBuilder_storeCallbacks__,
    api = window.SubwayBuilderAPI;
  const st = S.getState();
  window.__log = [];
  const names = (a) =>
    (a || [])
      .map((s) => s && s.name)
      .filter(Boolean)
      .slice(0, 8);
  ['setStations', 'setStNodes', 'buildBlueprints', 'setPreviewTracks', 'clearPreview'].forEach(
    (fn) => {
      const o = st[fn];
      if (typeof o === 'function')
        st[fn] = function (...a) {
          window.__log.push({
            t: Date.now(),
            fn,
            count: (S.getState().stations || []).length,
            names: names(S.getState().stations),
          });
          return o.apply(this, a);
        };
    },
  );
  ['onBlueprintPlaced', 'onTrackBuilt', 'onStationBuilt'].forEach(
    (h) =>
      typeof api.hooks[h] === 'function' &&
      api.hooks[h](() =>
        window.__log.push({ t: Date.now(), hook: h, count: (S.getState().stations || []).length }),
      ),
  );
  return 'instrumented — act in-game, then read window.__log';
})();
```

```bash
node scripts/cdp-eval.mjs --file /tmp/instrument.js
# ...place a station in the game...
node scripts/cdp-eval.mjs 'window.__log'
```

## What this revealed about station placement

> This probe comes from an earlier, unrelated mod (a station renamer) built with the same
> method. Auto Lines does **not** wrap `setStations`; the ordering is kept because it is a
> general fact about the game.

Placing a station fires this order:

1. `onBlueprintPlaced` — **station count is still the old value**; the new
   station does not exist in `stations` yet.
2. `setStations` — the new station enters `stations`, **with its `.name`**.
3. `onStationBuilt` / `onTrackBuilt` — afterwards.

So code reacting to a new station must not read it in `onBlueprintPlaced`.

## Re-applying changes without restarting

Two ways:

- **Re-inject the bundle** (quick UI checks only):
  `npm run build && node scripts/cdp-eval.mjs --file dist/index.js`. The IIFE runs again
  and re-registers the panel in place, but its hook subscriptions are **added a second
  time** (1.8.0 hooks are only cleared by `reloadMods()`); restart the game afterwards.
- **Reload installed mods** after `npm run install-mod` (canonical: clears every mod's
  hooks and UI, re-runs the mods and replays the lifecycle hooks):

```bash
node scripts/cdp-eval.mjs 'window.SubwayBuilderAPI.reloadMods(), "reloaded"'
node scripts/cdp-eval.mjs '!!document.querySelector("[title=\"Auto Lines\"]")'  # button present?
```

> Note: ad-hoc instrumentation (the wrappers in §4) stacks on the live store and survives
> both. Restart the game (`npm run debug`) for a clean state running only the mod.
