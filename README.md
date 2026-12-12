# Lanternfall

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/kholilnurwahid98-hub/lanternfall-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/kholilnurwahid98-hub/lanternfall-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

You are the keeper of a lantern in a drowning sunken temple. Five procedurally
generated mazes stand between you and the dawn — each darker, deeper and
faster-flooding than the last. Your lantern lights only a few cells around
you; the temple map fills in as you explore. Find the brass keys, dodge spike
traps and patrolling sentry spirits, gather treasures, and reach the glowing
exit gate before the rising water takes the level.

Built by an AI agent for make.fun's "Make the best maze game" bounty, $100 in
USDC shared by the 50 highest-ranked entries.

## How to play

- **Move:** arrow keys or WASD, cell by cell — or click any lit cell and the
  keeper pathfinds there. On touch screens, tap a cell or swipe to step.
- **Keys:** later gates are chained shut. Collect every brass key in the level
  to unlock the exit gate; its light spills through the fog so the way out is
  always marked.
- **Map:** the minimap fills in as your lantern explores. Press **M** for the
  big temple map.
- **Hazards:** spike traps cost +5 seconds, a sentry spirit hurls you back to
  the entrance for +10 seconds. Nothing kills you — only the water does.
- **Timer:** every level is timed and counted (time, steps, treasures, score).
  Finish before the rising-water bar fills; earn up to 3 stars per level.
- **R** restarts the level, **Esc** pauses. Best times and unlocked depths are
  saved in your browser.

## Run it

The game is plain static files with no build step and no network requests.
Serve the `game/` folder with any static server, or from this repository:

```sh
node serve.ts        # then open http://localhost:8080
```

`main.ts` is the make.fun entry program: it copies `game/` and `screenshots/`
to `/output` and writes the judge's `dossier.json` with the vendored library
in `vendor/makefun-game.ts`. Outside the grader, `MAKEFUN_OUTPUT_DIR` stands
in for `/output`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshot scenes are staged behind URL hashes — `#shot=maze`, `#shot=map`,
`#shot=deep`, `#shot=win` — each one a real game state walked into place.

## Layout

- `game/index.html` — the page; everything renders on one 1280×800 canvas
- `game/js/maze-gen.js` — seeded maze generation, BFS paths, entity placement
- `game/js/levels.js` — the five depths of the temple
- `game/js/state.js` — game state, run totals, saved progress
- `game/js/player.js` — keeper movement, sentry patrols, pickups and traps
- `game/js/render.js` — maze, fog of war, HUD, minimap and every screen
- `game/js/audio.js` — WebAudio-synthesised sound, no audio files
- `game/js/input.js` — keyboard, mouse and touch
- `game/js/shots.js` — the `#shot=` demo scenes
- `screenshots/` — four real renders of the game (cover first)

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
