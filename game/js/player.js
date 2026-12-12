// The keeper and the sentry spirits: smooth cell-to-cell movement, click-to-
// walk pathfinding over explored cells, sentry patrols, and everything that
// happens when the keeper arrives on a cell — keys, treasures, spike traps,
// the locked exit gate, and being caught.

import { DIRS, canStep, openNeighbours, bfsPath, cellKey } from './maze-gen.js';
import { PENALTY_SECONDS, SCORE } from './levels.js';
import { markExplored, showToast, completeLevel } from './state.js';
import {
  sfxStep, sfxSplash, sfxKey, sfxUnlock, sfxLocked,
  sfxTreasure, sfxTrap, sfxCaught, sfxWin,
} from './audio.js';

export const STEP_SECONDS = 0.115; // keeper speed: one cell per step
const SENTRY_STEP_SECONDS = 0.38; // sentry glide per cell
const SENTRY_PAUSE_SECONDS = 0.34; // sentry pause between cells

const DIR_BY_NAME = Object.fromEntries(DIRS.map((d) => [d.name, d]));

/** Start gliding the keeper one cell in `dirName`; false if a wall blocks it. */
export function tryStep(state, dirName) {
  const player = state.player;
  if (player.moving || state.screen !== 'playing' || state.mapOpen) return false;
  if (!canStep(state.maze, player.x, player.y, dirName)) return false;
  const dir = DIR_BY_NAME[dirName];
  player.dir = dirName;
  player.fromX = player.x;
  player.fromY = player.y;
  player.toX = player.x + dir.dx;
  player.toY = player.y + dir.dy;
  player.moveT = 0;
  player.moving = true;
  return true;
}

/**
 * Walk to an explored cell along the shortest known path. Returns false (and
 * explains why) when the cell is still dark or no explored route reaches it.
 */
export function walkTo(state, tx, ty) {
  const player = state.player;
  if (state.screen !== 'playing' || state.mapOpen) return false;
  if (tx < 0 || ty < 0 || tx >= state.maze.cols || ty >= state.maze.rows) return false;
  if (!state.explored[ty][tx]) {
    showToast(state, 'That way is still dark. Explore toward it first.');
    return false;
  }
  const path = exploredPath(state, player.x, player.y, tx, ty);
  if (!path || path.length < 2) return false;
  player.path = path.slice(1);
  return true;
}

/** BFS shortest path that only crosses explored cells. */
function exploredPath(state, sx, sy, tx, ty) {
  const prev = new Map([[cellKey(sx, sy), null]]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head += 1) {
    const { x, y } = queue[head];
    if (x === tx && y === ty) break;
    for (const next of openNeighbours(state.maze, x, y)) {
      const key = cellKey(next.x, next.y);
      if (prev.has(key) || !state.explored[next.y][next.x]) continue;
      prev.set(key, { x, y });
      queue.push(next);
    }
  }
  if (!prev.has(cellKey(tx, ty))) return null;
  const path = [];
  let cursor = { x: tx, y: ty };
  while (cursor) {
    path.push(cursor);
    cursor = prev.get(cellKey(cursor.x, cursor.y));
  }
  return path.reverse();
}

/** Advance the keeper: held keys, queued click-path, glide tween, arrivals. */
export function updatePlayer(state, dt) {
  const player = state.player;
  if (!player.moving) {
    if (player.path.length > 0) {
      const next = player.path[0];
      const dir = DIRS.find((d) => player.x + d.dx === next.x && player.y + d.dy === next.y);
      if (dir && tryStep(state, dir.name)) player.path.shift();
      else player.path = [];
    } else if (state.heldDir) {
      tryStep(state, state.heldDir);
    }
  }
  if (!player.moving) return;

  player.moveT += dt / STEP_SECONDS;
  player.walkPhase += dt * 11;
  const t = Math.min(1, player.moveT);
  player.px = player.fromX + (player.toX - player.fromX) * t;
  player.py = player.fromY + (player.toY - player.fromY) * t;
  if (player.moveT >= 1) {
    player.x = player.toX;
    player.y = player.toY;
    player.px = player.x;
    player.py = player.y;
    player.moving = false;
    arriveOnCell(state);
  }
}

/** Everything that triggers when the keeper steps onto a new cell. */
function arriveOnCell(state) {
  const { x, y } = state.player;
  state.steps += 1;
  markExplored(state, x, y);

  if (state.maze.waterCells.has(cellKey(x, y))) {
    sfxSplash();
    spawnParticles(state, x, y, 'splash', 7);
  } else {
    sfxStep();
  }

  for (const key of state.keys) {
    if (!key.taken && key.x === x && key.y === y) {
      key.taken = true;
      state.keysHeld += 1;
      state.levelScore += SCORE.key;
      spawnParticles(state, x, y, 'sparkle', 16);
      addFloater(state, x, y, 'KEY!', '#ffc93c');
      if (state.keysHeld >= state.keys.length) {
        sfxUnlock();
        showToast(state, 'The exit gate is unlocked. Run for the light!');
      } else {
        sfxKey();
        showToast(state, `Brass key found (${state.keysHeld}/${state.keys.length}).`);
      }
    }
  }

  for (const treasure of state.treasures) {
    if (!treasure.taken && treasure.x === x && treasure.y === y) {
      treasure.taken = true;
      state.treasuresGot += 1;
      state.levelScore += SCORE.treasure;
      sfxTreasure();
      spawnParticles(state, x, y, 'sparkle', 14);
      addFloater(state, x, y, `+${SCORE.treasure}`, '#ff8fb5');
    }
  }

  for (const trap of state.traps) {
    if (!trap.sprung && trap.x === x && trap.y === y) {
      trap.sprung = true;
      state.elapsed += PENALTY_SECONDS.trap;
      state.levelScore = Math.max(0, state.levelScore - SCORE.trapPenalty);
      state.shake = Math.max(state.shake, 0.35);
      state.flash = 0.55;
      state.flashColor = '255,80,60';
      sfxTrap();
      spawnParticles(state, x, y, 'sparks', 12);
      addFloater(state, x, y, `+${PENALTY_SECONDS.trap}s`, '#ff7a5c');
      showToast(state, `Spike trap! The water surges (+${PENALTY_SECONDS.trap}s).`);
    }
  }

  if (x === state.maze.exit.x && y === state.maze.exit.y) {
    if (state.keysHeld >= state.keys.length) {
      sfxWin();
      spawnParticles(state, x, y, 'burst', 42);
      completeLevel(state);
    } else if (state.animTime - state.gateWarnedAt > 2) {
      state.gateWarnedAt = state.animTime;
      sfxLocked();
      state.shake = Math.max(state.shake, 0.18);
      const missing = state.keys.length - state.keysHeld;
      showToast(state, `The gate is chained shut. Find ${missing} more key${missing > 1 ? 's' : ''}.`);
    }
  }
}

/** Sentry spirits glide along patrol paths; touching one sends you back. */
export function updateSentries(state, dt) {
  for (const sentry of state.sentries) {
    if (sentry.moving) {
      sentry.moveT += dt / SENTRY_STEP_SECONDS;
      const t = Math.min(1, sentry.moveT);
      const eased = t * t * (3 - 2 * t);
      sentry.px = sentry.fromX + (sentry.toX - sentry.fromX) * eased;
      sentry.py = sentry.fromY + (sentry.toY - sentry.fromY) * eased;
      if (sentry.moveT >= 1) {
        sentry.x = sentry.toX;
        sentry.y = sentry.toY;
        sentry.px = sentry.x;
        sentry.py = sentry.y;
        sentry.moving = false;
        sentry.wait = SENTRY_PAUSE_SECONDS;
      }
    } else if (sentry.wait > 0) {
      sentry.wait -= dt;
    } else {
      if (sentry.path.length === 0) sentry.path = choosePatrol(state, sentry);
      const next = sentry.path.shift();
      if (next) {
        sentry.fromX = sentry.x;
        sentry.fromY = sentry.y;
        sentry.toX = next.x;
        sentry.toY = next.y;
        sentry.moveT = 0;
        sentry.moving = true;
      } else {
        sentry.wait = SENTRY_PAUSE_SECONDS;
      }
    }

    const player = state.player;
    const touching = Math.hypot(sentry.px - player.px, sentry.py - player.py) < 0.45;
    if (touching && state.animTime > player.invulnUntil && state.screen === 'playing') {
      caughtBySentry(state);
    }
  }
}

/** Pick a patrol destination a few cells away and path to it. */
function choosePatrol(state, sentry) {
  const { cols, rows } = state.maze;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const tx = Math.floor(Math.random() * cols);
    const ty = Math.floor(Math.random() * rows);
    const manhattan = Math.abs(tx - sentry.x) + Math.abs(ty - sentry.y);
    if (manhattan < 4 || manhattan > 11) continue;
    if (tx === state.maze.start.x && ty === state.maze.start.y) continue;
    const path = bfsPath(state.maze, sentry.x, sentry.y, tx, ty);
    if (path && path.length > 2) return path.slice(1);
  }
  return [];
}

function caughtBySentry(state) {
  const player = state.player;
  sfxCaught();
  state.elapsed += PENALTY_SECONDS.caught;
  state.levelScore = Math.max(0, state.levelScore - SCORE.caughtPenalty);
  state.flash = 0.8;
  state.flashColor = '150,120,255';
  state.shake = Math.max(state.shake, 0.4);
  spawnParticles(state, player.x, player.y, 'burst', 26);
  player.x = state.maze.start.x;
  player.y = state.maze.start.y;
  player.px = player.x;
  player.py = player.y;
  player.moving = false;
  player.path = [];
  player.invulnUntil = state.animTime + 2.5;
  markExplored(state, player.x, player.y);
  showToast(state, `A sentry spirit hurled you back to the entrance (+${PENALTY_SECONDS.caught}s).`, 3.4);
}

/** Burst of particles at a cell: sparkle, splash, sparks or a celebration. */
export function spawnParticles(state, cellX, cellY, kind, count) {
  const palettes = {
    sparkle: ['#ffd98a', '#ffc93c', '#fff3c4'],
    splash: ['#7fd4ea', '#3fa7c4', '#c9f2fb'],
    sparks: ['#ffb37a', '#ff7a5c', '#ffe1b0'],
    burst: ['#37e0c8', '#ffd98a', '#ff8fb5', '#b9a7ff'],
  };
  const colors = palettes[kind] || palettes.sparkle;
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 1.9;
    state.particles.push({
      x: cellX + 0.5, y: cellY + 0.5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === 'splash' ? 1.6 : 0.7),
      life: 0, maxLife: 0.45 + Math.random() * 0.55,
      size: 0.035 + Math.random() * 0.05,
      color: colors[i % colors.length],
      gravity: kind === 'sparkle' ? -0.4 : 3.2,
    });
  }
}

export function addFloater(state, cellX, cellY, text, color) {
  state.floaters.push({ x: cellX + 0.5, y: cellY + 0.1, text, color, life: 0, maxLife: 1.25 });
}

export function updateParticles(state, dt) {
  for (const p of state.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
  }
  state.particles = state.particles.filter((p) => p.life < p.maxLife);
  for (const f of state.floaters) f.life += dt;
  state.floaters = state.floaters.filter((f) => f.life < f.maxLife);
}
