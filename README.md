# Auto Lines

[![Sponsor](https://img.shields.io/badge/Sponsor-%E2%9D%A4-db61a2?logo=githubsponsors&logoColor=white&style=for-the-badge)](https://github.com/sponsors/roquerodrigo)

A mod for [Subway Builder](https://www.subwaybuilder.com) that automates building
transit lines: **extend an existing line along its corridor**, or **create a new line
for stations that have none** — each with demand-based trains, in a few clicks.

## Install

Install **Auto Lines** from [Railyard](https://subwaybuildermodded.com), or grab the
ZIP from the [latest release](../../releases/latest) and unpack it into
`<game data>/mods/auto-lines/`. Then enable it in **Settings → Mods** and restart the
game. The toolbar button appears once a city is loaded.

## The panel

A toolbar button (icon **Waypoints**) in the top-right actions opens the panel. Four
tabs: **Extend**, **New line**, **Per line** and **Settings**.

### Extend

1. Pick a line from the dropdown. It lists **only the lines that can grow right
   now** — a line already covering its corridor at both ends is left out, so every
   option in it leads somewhere.
2. The panel shows the **whole line** as a vertical list (a dot per station, in the
   line's color), with the stations that would be **added highlighted** at each end.
3. Each end is **walked outward along its corridor**, auto-including single
   continuations until a **bifurcation** (where you choose the branch) or a dead end.
   Stations are added as a single stop at the new terminus and as through-stops in the
   middle — the train never doubles back.
4. Click **Extend** to apply.

![The Extend tab on Line 5. The panel lists the line from Chácara Klabin to Borba Gato and marks Santo Amaro, Largo Treze, Adolfo Pinheiro and Alto da Boa Vista as the stations it would add at the western end.](docs/images/extend-line-5-santo-amaro.png)

Applying a plan moves the terminus, so running **Extend** again picks the corridor up
where it left off — the same Line 5, now offered four more stations out to Capão
Redondo:

![The same line after the first extension. Santo Amaro is now part of it, and the panel marks Giovanni Gronchi, Vila das Belezas, Campo Limpo and Capão Redondo as the next additions.](docs/images/extend-line-5-capao-redondo.png)

The walk has no length cap: Line 9 gains nine stations in a single click, all the way
out to Osasco.

![The Extend tab on Line 9, which runs Santo Amaro to Berrini. Nine stations from Vila Olímpia to Osasco are marked as additions, and the map shows the line's corridor in green.](docs/images/extend-line-9-osasco.png)

Both ends are planned at once, and a line long enough simply scrolls the list.

![The Extend tab on Line 1, a long north–south line. The station list scrolls, with the additions running up to Tucuruvi.](docs/images/extend-line-1-tucuruvi.png)

### New line

1. The dropdown lists **groups of connected stations that have no line**, labeled by
   the line's terminals ("A ↔ B"). It's hidden when there are none.
2. Pick a group and the panel previews the line it would build: the group's **longest
   corridor**, stopping at bifurcations so a junction becomes a terminus rather than a
   pass-through.
3. Click **Create line**. Lines are numbered 1, 2, 3… and named after their color
   ("Line 1 - Blue"); **Change color** steps through 25 named colors. Where the group branches, pick
   where the line continues; the stations it leaves out stay available for another line.

![The New line tab previewing the group Santo Amaro ↔ Berrini: five stations, a Change color control, and a Create line button. The previewed corridor is drawn on the map in the line's color.](docs/images/new-line-berrini.png)

## What it does under the hood

- **Single-stop termini, no backtrack.** A line is a closed loop along tracks; the mod
  lays it so the train reverses cleanly (one platform at each terminus, one in each
  direction in the middle), never running through a junction or stopping twice at an
  end. Stations with any number of platforms are supported.
- **Direct route commit.** Lines are written in one step through the game's own route
  commit: the game is not paused, no "unsaved route changes" dialog appears, and the
  schedule is held to the line's trains-per-hour limit.
- **Turnaround check.** Trains need a crossover to turn at a terminus. The mod never
  draws one: if a terminus of the line has no crossover nearby, it names the station and
  builds nothing, so you can add one where you want it (or draw the stations with the
  game's **Auto crossovers** on).
- **Demand-based service.** On create/extend it sets ten-car trains (held to what the
  train type and the stations' platforms allow) and a schedule for
  5 / 15 / 30 / 60-minute headways (peak / midday / off-peak / night), computed from the
  line's round trip. The game then runs the trains itself. Timetable-mode lines get
  their periods updated; in a save with yards, the mod reminds you to assign one.
- **Free rolling stock.** A line only runs if the game has the cars and the fleet cap
  for it, so the mod tops both up for free whenever they fall short — no money spent,
  and no "Not enough train cars" wall when lengthening a train.
- **Service settings, per save.** The **Settings** tab tunes all of it in-game: cars per
  train, the headway of each period, and a switch that turns the whole thing off — with
  it off, lines are still built and extended, they just come without a schedule.
  Settings belong to the save you are playing: a new game starts from the defaults.
  **Apply to every line** puts them on every line of the save at once.
- **Per-line service.** The **Per line** tab gives a single line its own train length
  and headways, and shows what it actually runs today beside them. A line served this
  way keeps its own service when it is later extended; typing the save-wide numbers
  back in puts it on those again.

None of this is in the public API. See
[`docs/game-internals.md`](docs/game-internals.md) for the exact mechanisms and
[`docs/functional-spec.md`](docs/functional-spec.md) for the complete behavior.

## Development

Requires Node. The dev scripts are macOS-only (they use the macOS app paths).

```bash
npm install
npm run install-mod    # build + copy the mod into the game
npm run debug          # relaunch the game with DevTools + a CDP port
npm run play           # install-mod, then debug
npm run package        # build the release assets into dist/release/
npm test               # vitest run
npm run test:coverage  # vitest + coverage (90% floor)
npm run lint           # tsc (with tests/live), oxlint and prettier --check; fixes nothing
npm run format         # apply the oxlint fixes and Prettier
npm run test:live      # replay the scenario catalog in the running game (after npm run debug)
```

```
subway-builder-auto-lines/
├── src/                  # the mod, in TypeScript (bundled to one index.js)
│   ├── manifest.json
│   ├── main.tsx          #   composition root
│   ├── game/             #   typed 1.8.0 game contracts and the store handle
│   ├── network/          #   track graph, adjacency, corridors, platform choice
│   ├── turnaround/       #   terminus turnaround check
│   ├── extend/           #   extension planning and sequence splicing
│   ├── newline/          #   orphan groups, corridors, new-line sequences, colors
│   ├── service/          #   schedules, rolling stock, per-save settings, sorting
│   ├── building/         #   extend/create pipelines through the route commit
│   ├── application/      #   the facade the panel uses
│   └── ui/               #   the React panel, map overlay and registration
├── scripts/              # dev workflow (Node, macOS)
├── tests/                # vitest + jsdom, mirrors src/ (90% coverage floor)
├── docs/
│   ├── functional-spec.md      # what the mod does, in full
│   ├── scenarios/              # drawn planning scenarios, asserted by the tests
│   ├── game-internals.md       # the 1.8.0 game internals the mod relies on
│   └── inspecting-the-game.md  # reading the game bundle and driving the live game
└── package.json
```

API reference: <https://www.subwaybuilder.com/docs/v1.0.0/api-reference>

### Inspecting / driving the running game

`npm run debug` opens a Chrome DevTools Protocol port; `scripts/cdp-eval.mjs`
(`npm run inspect`) evaluates JS in the live renderer. This is how the mod was built
and verified. See [`docs/inspecting-the-game.md`](docs/inspecting-the-game.md).

```bash
node scripts/cdp-eval.mjs 'Object.keys(window.__subwayBuilder_storeCallbacks__.getState())'
```

### Paths & overrides

| Var             | Default                                      | Used by                                               |
| --------------- | -------------------------------------------- | ----------------------------------------------------- |
| `SB_DATA_DIR`   | `~/Library/Application Support/metro-maker4` | `install-mod` (mod lands in `<dir>/mods/auto-lines/`) |
| `SB_APP`        | `/Applications/Subway Builder.app`           | `debug` (the `.app` bundle to launch)                 |
| `SB_DEBUG_PORT` | `9222`                                       | `debug` / `cdp-eval` (Chrome DevTools Protocol port)  |

## Known limitations

- macOS-only dev scripts.
- The track/route/train internals are **undocumented** and version-specific (written
  for game 1.8.0); verify against a new game version before trusting them.
- New lines can only be made from stations with **no** line; branched groups need one
  line per corridor (run it again for the rest).
- Yards are not assigned automatically.

## Support

This mod is built and maintained on personal time. If it is useful to you, consider [sponsoring the work](https://github.com/sponsors/roquerodrigo) — it keeps the development, the testing and the releases coming.

## License

[MIT](LICENSE)
