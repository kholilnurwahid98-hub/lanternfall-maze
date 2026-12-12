// Screenshot scenes behind #shot=maze|map|deep|win. Each one stages a real
// game state by actually walking the keeper through the maze (collecting keys
// and treasures, springing traps, filling the explored map), then freezes the
// clock so the frame is deterministic. The same staging doubles as a demo of
// mid-game states for anyone opening the game with those hashes.

import { startRun, markExplored, completeLevel } from './state.js';
import { bfsPath, cellKey } from './maze-gen.js';
import { SCORE } from './levels.js';

/** Concatenated BFS route visiting each target cell in order. */
function routeThrough(state, targets) {
  let cursor = { x: state.player.x, y: state.player.y };
  const route = [cursor];
  for (const target of targets) {
    const path = bfsPath(state.maze, cursor.x, cursor.y, target.x, target.y);
    if (!path) continue;
    route.push(...path.slice(1));
    cursor = target;
  }
  return route;
}

/** Order targets nearest-first from `from`, by true maze distance. */
function greedyOrder(state, from, targets) {
  const remaining = targets.slice();
  const ordered = [];
  let cursor = from;
  while (remaining.length > 0) {
    let best = null;
    let bestLength = Infinity;
    for (const target of remaining) {
      const path = bfsPath(state.maze, cursor.x, cursor.y, target.x, target.y);
      const length = path ? path.length : Infinity;
      if (length < bestLength) {
        bestLength = length;
        best = target;
      }
    }
    ordered.push(best);
    remaining.splice(remaining.indexOf(best), 1);
    cursor = best;
  }
  return ordered;
}

/**
 * Walk the keeper along `route` instantly, applying the real rules silently:
 * explored fog, step count, key/treasure pickups, sprung traps.
 */
function simulateWalk(state, route) {
  for (let i = 1; i < route.length; i += 1) {
    const cell = route[i];
    const prev = route[i - 1];
    state.player.dir = cell.x > prev.x ? 'e' : cell.x < prev.x ? 'w' : cell.y > prev.y ? 's' : 'n';
    state.player.x = cell.x;
    state.player.y = cell.y;
    state.steps += 1;
    markExplored(state, cell.x, cell.y);
    for (const key of state.keys) {
      if (!key.taken && key.x === cell.x && key.y === cell.y) {
        key.taken = true;
        state.keysHeld += 1;
        state.levelScore += SCORE.key;
      }
    }
    for (const treasure of state.treasures) {
      if (!treasure.taken && treasure.x === cell.x && treasure.y === cell.y) {
        treasure.taken = true;
        state.treasuresGot += 1;
        state.levelScore += SCORE.treasure;
      }
    }
    for (const trap of state.traps) {
      if (!trap.sprung && trap.x === cell.x && trap.y === cell.y) trap.sprung = true;
    }
  }
  state.player.px = state.player.x;
  state.player.py = state.player.y;
  state.player.moving = false;
  state.player.path = [];
}

/** A cell `fraction` of the way along the shortest path from a to b. */
function pointAlong(state, a, b, fraction) {
  const path = bfsPath(state.maze, a.x, a.y, b.x, b.y);
  if (!path) return b;
  return path[Math.min(path.length - 1, Math.floor(path.length * fraction))];
}

/** Move a sentry to an explored cell near the keeper so it shows in frame. */
function placeSentryNear(state, sentry, placed) {
  const player = state.player;
  const candidates = [];
  for (let y = 0; y < state.maze.rows; y += 1) {
    for (let x = 0; x < state.maze.cols; x += 1) {
      if (!state.explored[y][x]) continue;
      const dist = Math.hypot(x - player.x, y - player.y);
      if (dist < 2.4 || dist > 3.4) continue;
      if (x === state.maze.exit.x && y === state.maze.exit.y) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 2.2)) continue;
      candidates.push({ x, y, dist });
    }
  }
  candidates.sort((a, b) => Math.abs(a.dist - 3) - Math.abs(b.dist - 3));
  const spot = candidates[0];
  if (!spot) return;
  sentry.x = spot.x;
  sentry.y = spot.y;
  sentry.px = spot.x;
  sentry.py = spot.y;
  sentry.moving = false;
  sentry.path = [];
  placed.push(spot);
}

function finishStaging(state) {
  state.shotMode = true;
  state.animTime = 2.35;
  state.toast = { text: '', until: 0 };
  state.heldDir = null;
  state.shake = 0;
  state.flash = 0;
}

/**
 * Stage the named screenshot scene on `state`. Unknown names stage the cover
 * scene (mid-level maze). The game clock is frozen afterwards.
 */
export function stageShot(state, name) {
  if (name === 'map') {
    // Level 4, most of the temple explored, big map overlay open.
    startRun(state, 3);
    state.run.score = 3200;
    const targets = greedyOrder(state, state.maze.start, [...state.keys, ...state.treasures.slice(0, 3)]);
    const last = targets[targets.length - 1];
    const towardExit = pointAlong(state, last, state.maze.exit, 0.6);
    simulateWalk(state, routeThrough(state, [...targets, towardExit]));
    state.elapsed = 128;
    state.mapOpen = true;
  } else if (name === 'deep') {
    // Level 5, one key held, sentries closing in through the lantern light.
    startRun(state, 4);
    state.run.score = 5100;
    const [keyA, keyB] = state.keys;
    const treasureNearKey = greedyOrder(state, keyA, state.treasures)[0];
    const towardKeyB = pointAlong(state, treasureNearKey, keyB, 0.85);
    simulateWalk(state, routeThrough(state, [keyA, treasureNearKey, towardKeyB]));
    state.elapsed = 156;
    const placed = [];
    placeSentryNear(state, state.sentries[0], placed);
    placeSentryNear(state, state.sentries[1], placed);
  } else if (name === 'win') {
    // Level 3 completed with every treasure: stars and stats on show.
    startRun(state, 2);
    state.run.score = 1450;
    const targets = greedyOrder(state, state.maze.start, [...state.treasures, ...state.keys]);
    simulateWalk(state, routeThrough(state, [...targets, state.maze.exit]));
    state.elapsed = 74;
    completeLevel(state);
  } else {
    // Cover scene: level 3 mid-run, key in hand, gate beacon in the dark.
    startRun(state, 2);
    state.run.score = 1450;
    const key = state.keys[0];
    const treasureFirst = greedyOrder(state, state.maze.start, state.treasures)[0];
    const towardExit = pointAlong(state, key, state.maze.exit, 0.58);
    simulateWalk(state, routeThrough(state, [treasureFirst, key, towardExit]));
    state.elapsed = 74;
    placeSentryNear(state, state.sentries[0], []);
  }
  finishStaging(state);
}

export { cellKey };
