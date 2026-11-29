# Changelog

## [1.4.1](https://github.com/roquerodrigo/subway-builder-auto-lines/compare/v1.4.0...v1.4.1) (2026-11-29)

Line building and extension now plan over the platforms trains can actually use, fixing "No path found" failures and early stops at shared and quad stations.

### Improvements

- New lines can now pass through stations already served by another line when two of their platforms are free, so such stations no longer split a corridor into separate groups. ([#36](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/36))

### Bug fixes

- Lines no longer fail to build with "No path found" on networks with quad stations or stations shared by several lines, because return platforms are now chosen from those the line can actually reach. ([#36](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/36))
- Extending a line through a station shared with another line no longer offers false branches on the other line's tracks. ([#36](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/36))
- Extend no longer stops early beside a parallel line running through the same stations, such as express tracks, and now reaches the full end of the corridor. ([#38](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/38))

## [1.4.0](https://github.com/roquerodrigo/subway-builder-auto-lines/compare/v1.3.0...v1.4.0) (2026-11-29)

The mod was rebuilt for Subway Builder 1.8.0, with per-save settings, direct route commits, named line colors and several fixes to extending and creating lines.

### Breaking changes

- The mod was rebuilt for Subway Builder 1.8.0 and no longer targets earlier game versions; update the game before installing this release. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))
- The mod no longer draws crossovers at line termini. If the game refuses a line because trains cannot turn back, the panel names the termini, so add a crossover there or draw the stations with Auto crossovers on. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))

### New features

- New lines are named after their color, for example "Line 1 - Blue", with a palette of 25 named colors. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))

### Improvements

- Service settings are now stored per save, so a new game starts from the defaults and never inherits another game's settings. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))
- Lines are written through the game's direct route commit: no pause, no unsaved-changes dialog and no error toast per rejected stop. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))
- Schedules now respect the train type's trains-per-hour limit, station platform lengths, timetable mode and saves with yards, and the mod reminds you to assign a yard to lines without one. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))
- The station list in the panel now follows the look of the game's own route list. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))
- Stations with any number of platforms are supported, and turnaround (pocket) stations are left out of line planning. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))

### Bug fixes

- A new line now takes the smallest number no line uses, so the number of a deleted line is reused instead of skipped. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))
- Extend now offers stations that a line passes without stopping, in place and on the platforms its trains already use, instead of treating them as a dead-end branch. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))
- New line ends are laid on a platform trains can turn back from, so lines to express or quad stations with one-way lanes are no longer refused by the game. ([#34](https://github.com/roquerodrigo/subway-builder-auto-lines/pull/34))

## [1.3.0](https://github.com/roquerodrigo/subway-builder-auto-lines/compare/v1.2.0...v1.3.0) (2026-08-17)


### Features

* apply the settings city-wide, and give a line its own service ([d3e6905](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/d3e690553fab845f5fa9196cad86f013e9f8f567))
* configure service from the panel and grant rolling stock for free ([fb1e6b1](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/fb1e6b108ede18fa0e30c04ac4b5bc2d2e0fe863))
* keep the line list sorted by name ([bd8f326](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/bd8f326be56d286486b685d6e9d0927669f2ed2b))
* list only the lines that can be extended ([af4bf51](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/af4bf5132d6a6711c1a680660512a55276a9f078))
* run full ten-car trains on 5/15/30/60-minute headways ([bec3522](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/bec3522fffa548d07ed3378d2f248ba39397a951))


### Bug Fixes

* keep a built line through a save reload ([58fb4c2](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/58fb4c29ce2787e874f1c4f97757fff52d58960d))
* place the settings switch knob inside its track ([2294516](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/22945168a73d484028f577cbb74fd16d756a2c1a))


### Documentation

* update CLAUDE.md ([c23a2dc](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/c23a2dc7d6da14cea59e06a491d209dad4929304))


### Continuous Integration

* assign open issues and pull requests to the repository owner ([14ed644](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/14ed644b71bcaa24e8f12bf4e7df3730e882ceb9))
* call the shared auto-assign workflow instead of duplicating it ([8357e59](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/8357e59cc2ef0020ca854d103393bdc1ff660fe4))


### Miscellaneous Chores

* move CI to the shared workflows repository ([a32611a](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/a32611aa87f3467a177982694b48da5e8e19754a))
* release on every conventional commit type ([1f70fc3](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/1f70fc3aedc2941140330cb670f240cf5dd3d109))

## [1.2.0](https://github.com/roquerodrigo/subway-builder-auto-lines/compare/v1.1.0...v1.2.0) (2026-07-19)


### Features

* widen the subway-builder range to 1.4.0 and up ([7d0a7e1](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/7d0a7e1880277d13cff0d41184acf67188ad6c6b))

## [1.1.0](https://github.com/roquerodrigo/subway-builder-auto-lines/compare/v1.0.1...v1.1.0) (2026-07-19)


### Features

* widen the subway-builder range to any 1.4.x ([ce1b771](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/ce1b771812838d245f51bea29ab6ee82db094d63))

## [1.0.1](https://github.com/roquerodrigo/subway-builder-auto-lines/compare/v1.0.0...v1.0.1) (2026-07-18)


### Miscellaneous Chores

* support Subway Builder 1.4.12 ([e514b1b](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/e514b1b41a67c4b71e6e45a312b5c6ba6788544f))

## 1.0.0 (2026-07-16)


### Features

* automate building transit lines ([1204fef](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/1204fefa029931829d8d0855cbeb671a07691cc8))


### Bug Fixes

* call the lifecycle hooks on the API, and report a failure ([3871d0a](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/3871d0a01e0ed0a80a1345b3d7c96c072c7a6efb))
* clear an abandoned attempt's leftovers, not just its preview ([1116579](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/11165797150a54091169328a77ee4cc048d02e1d))
* count new stops by station, not by name ([1c32129](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/1c32129ba32808572608fb59541e76fd6fc9d029))
* don't claim a line was built when the game refused the commit ([c3ecd2c](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/c3ecd2c5cdf131f7fc4556c4eff46c8d82807415))
* don't hand the player free money when buying trains fails ([818ac82](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/818ac821a80e19a6fa3c2f499c78212f7f4a3eaf))
* pull the panel back on screen when it opens off it ([0c44a33](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/0c44a338793d8849005693a9b97fb0e552828540))
* retry the preview draw when the map style can't be read ([dd53554](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/dd5355427eb469c337c4272669f04e63450db0a7))
* stop the corridor walk from circling back to where it started ([d5265d8](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/d5265d81852551f5533e3a72318925c8ef71e283))
* unwind the preview when applying an extension fails ([9e071fe](https://github.com/roquerodrigo/subway-builder-auto-lines/commit/9e071feb3b41c9676c112a974a722f87ce740786))
