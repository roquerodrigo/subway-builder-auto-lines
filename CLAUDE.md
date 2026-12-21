# CLAUDE.md

A [Subway Builder](https://www.subwaybuilder.com) mod targeting **game 1.8.0**, bundled
by esbuild into one IIFE (`dist/index.js`) — the single file the game loads. React comes
from the host at runtime (`SubwayBuilderAPI.utils.React`), never bundled.

**The mod was rebuilt from scratch for game 1.8.0** (first shipped as 1.4.0; the previous
implementation is gone). What it must do is fully specified in
[`docs/functional-spec.md`](docs/functional-spec.md) — the source of truth for behavior,
copy, pipelines and decisions (§13). The game facts it relies on are in
[`docs/game-internals.md`](docs/game-internals.md) (1.8.0, read from the shipped bundle);
how to read the bundle and drive the live game is in
[`docs/inspecting-the-game.md`](docs/inspecting-the-game.md). Read the spec before
touching code, and update it in the same change when behavior changes.

**Lint and formatting** come from `@roquerodrigo/lint-config`: oxlint with the `base`, `react`
and `vitest` presets (type-aware on TypeScript 7.1 through `tsrs`) and Prettier.
`npm run lint` type-checks the project and `tests/live`, then runs oxlint and
`prettier --check`, and fixes nothing; `npm run format` applies the fixes. `scripts/` has its
own `tsconfig.json` so the type-aware rules know the Node types there.

**Imports use the `@/*` alias for anything under `src/`**, never `../../`. Declared in
`tsconfig.json` (`paths`), which esbuild reads; `vitest.config.ts` mirrors it in
`resolve.alias`.

## Commits & releases

**Commits follow [Conventional Commits](https://www.conventionalcommits.org)** — Release
Autopilot parses the subject to decide the next version. `feat:` (minor), any other type
(patch). Whether a release opens at all is decided by what the commits change for the
people who play with the mod.

`.github/workflows/release.yml` runs Release Autopilot on every push to main; merging its
release PR bumps the version, writes `CHANGELOG.md` and tags, and the `publish` job attaches
the Railyard assets. Versions stay in step across `package.json` and `src/manifest.json`
(`version_files` in `.release-autopilot.yml`) — never bump them by hand. Tags are `vX.Y.Z`.

## Publishing to Railyard

`npm run package` writes the two assets a release needs to `dist/release/`: the flat ZIP
(`index.js` + `manifest.json` at the archive root) and the standalone `manifest.json`. A
release missing either is rejected.

> ### ⚠️ `manifest.json`'s `id` must equal the Railyard mod id (`auto-lines`)
>
> Kebab-case, permanent, and also the install folder name. The registry rejects the
> reverse-DNS ids of the official template. The manifest must carry `dependencies` with a
> `subway-builder` semver range (the game ignores it; Railyard requires it).

## Workflow — ALWAYS verify live

The game internals are undocumented; **don't trust a change until it ran in the game**.
Scripts assume **macOS**; override with `SB_DATA_DIR` (game data dir), `SB_APP` (app
bundle) and `SB_DEBUG_PORT` (CDP port, default `9222`).

- `npm run install-mod` builds and copies the mod into the game; then
  `node scripts/cdp-eval.mjs 'window.SubwayBuilderAPI.reloadMods(), "ok"'` reloads it in
  place (clears and replays hooks). Re-injecting `dist/index.js` over CDP duplicates hook
  subscriptions — quick UI checks only.
- `npm run debug` force-kills every game instance and relaunches with DevTools, CDP and the
  game's agent-control server; `npm run control -- <tool> '<json>'` then starts games,
  builds stations and track, steps the clock and reads state without the mouse
  (docs/inspecting-the-game.md §0a). Test on fresh games, never on a player's save.

> ### ⚠️ Quitting the game pops a blocking "save progress?" dialog — kill it, don't `quit`
>
> A graceful quit leaves a hidden dialog and the next launch starts a **second** instance;
> two instances fight over the CDP port and the autosave. If a live test behaves
> impossibly, suspect a stray second instance first. Before any manual launch,
> `pkill -9 -f "Subway Builder.app/Contents/MacOS"` and confirm `pgrep -fl` prints nothing.

> ### ⚠️ The game serves a **pre-built** Tailwind stylesheet
>
> Only classes the game's own UI uses exist; fractional and arbitrary utilities silently do
> nothing. Style geometry inline and probe unknown classes live (game-internals §10).

- The game **autosaves** — never leave a test save broken. Use a scratch save.
- Tests (`tests/`, vitest + jsdom) fake every game surface; they never replace a live run.
  Planning behavior is pinned by the drawn scenario catalog (`tests/scenarios/`, drawings in
  `docs/scenarios/`): after an intended change run `npx vitest run tests/scenarios -u` and
  review the diagram diff. `npm run test:live` replays the catalog in the running game (needs
  `npm run debug`; never runs in CI).
  Run `npm run lint` before trusting a build — esbuild strips types
  without checking them.
