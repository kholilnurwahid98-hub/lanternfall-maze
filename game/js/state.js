// Lanternfall game state: screens, the current level's maze and entities,
// run totals across levels, and saved progress (unlocked levels, best times).
// Rendering reads this state; player.js mutates it as the keeper moves.

import { LEVELS, SCORE } from './levels.js';
import { generateMaze, cellKey } from './maze-gen.js';

/** How far the lantern light reaches, in cells. Explored cells match it. */
export const LANTERN_RADIUS = 3.4;

const SAVE_KEY = 'lanternfall-progress-v1';

export function loadProgress() {
  const fallback = { unlocked: 1, bestTimes: {}, bestScore: 0, muted: false };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      unlocked: Math.min(LEVELS.length, Math.max(1, parsed.unlocked || 1)),
      bestTimes: parsed.bestTimes || {},
      bestScore: parsed.bestScore || 0,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch {
    // Private browsing or a locked-down file origin: progress just won't persist.
  }
}

export function createGame() {
  return {
    screen: 'title', // title | playing | paused | complete | victory | fail
    mapOpen: false,
    shotMode: false,
    animTime: 0,
    levelIndex: 0,
    level: LEVELS[0],
    maze: null,
    explored: [],
    player: freshPlayer(0, 0),
    sentries: [],
    keys: [],
    treasures: [],
    traps: [],
    keysHeld: 0,
    treasuresGot: 0,
    elapsed: 0,
    steps: 0,
    levelScore: 0,
    run: { score: 0, time: 0, steps: 0, treasures: 0, active: false, fromLevel: 0 },
    lastResult: null,
    particles: [],
    floaters: [],
    shake: 0,
    flash: 0,
    flashColor: '255,80,60',
    toast: { text: '', until: 0 },
    buttons: [],
    hover: { x: -1, y: -1 },
    heldDir: null,
    gateWarnedAt: -9,
    progress: loadProgress(),
  };
}

function freshPlayer(x, y) {
  return {
    x, y, px: x, py: y, dir: 's',
    moving: false, fromX: x, fromY: y, toX: x, toY: y, moveT: 0,
    path: [], invulnUntil: 0, walkPhase: 0,
  };
}

/** Mark every cell within lantern radius of (cx, cy) as explored. */
export function markExplored(state, cx, cy) {
  const r = Math.ceil(LANTERN_RADIUS);
  for (let y = cy - r; y <= cy + r; y += 1) {
    for (let x = cx - r; x <= cx + r; x += 1) {
      if (x < 0 || y < 0 || x >= state.maze.cols || y >= state.maze.rows) continue;
      if (Math.hypot(x - cx, y - cy) <= LANTERN_RADIUS + 0.35) {
        state.explored[y][x] = true;
      }
    }
  }
}

/** Begin a fresh run from `fromLevel` (0 for a full run) and enter that level. */
export function startRun(state, fromLevel = 0) {
  state.run = { score: 0, time: 0, steps: 0, treasures: 0, active: true, fromLevel };
  startLevel(state, fromLevel);
}

/** Generate and enter level `index`, resetting its timer, entities and fog. */
export function startLevel(state, index) {
  const level = LEVELS[index];
  const maze = generateMaze(level);
  state.levelIndex = index;
  state.level = level;
  state.maze = maze;
  state.explored = Array.from({ length: maze.rows }, () => new Array(maze.cols).fill(false));
  state.player = freshPlayer(maze.start.x, maze.start.y);
  state.sentries = maze.sentrySpawns.map((spawn, i) => ({
    x: spawn.x, y: spawn.y, px: spawn.x, py: spawn.y,
    fromX: spawn.x, fromY: spawn.y, toX: spawn.x, toY: spawn.y,
    moveT: 0, moving: false, wait: 0.6 + i * 0.7, path: [], seedPhase: i * 1.7,
  }));
  state.keys = maze.keys.map((k) => ({ ...k, taken: false }));
  state.treasures = maze.treasures.map((t) => ({ ...t, taken: false }));
  state.traps = maze.traps.map((t) => ({ ...t, sprung: false }));
  state.keysHeld = 0;
  state.treasuresGot = 0;
  state.elapsed = 0;
  state.steps = 0;
  state.levelScore = 0;
  state.particles = [];
  state.floaters = [];
  state.shake = 0;
  state.flash = 0;
  state.mapOpen = false;
  state.heldDir = null;
  state.gateWarnedAt = -9;
  markExplored(state, maze.start.x, maze.start.y);
  state.screen = 'playing';
  showToast(state, level.intro, 4.2);
}

export function showToast(state, text, seconds = 2.6) {
  state.toast = { text, until: state.animTime + seconds };
}

/** What the keeper should do next, for the objective panel. */
export function objectiveText(state) {
  const total = state.keys.length;
  if (total > 0 && state.keysHeld < total) {
    return total === 1
      ? 'Find the brass key to unlock the exit gate.'
      : `Find ${total} brass keys (${state.keysHeld}/${total}) to unlock the exit gate.`;
  }
  return 'Reach the glowing exit gate before the water rises.';
}

/** Rising-water fraction 0..1 for the current level. */
export function waterFraction(state) {
  return Math.min(1, state.elapsed / state.level.waterSeconds);
}

/** Total score to display: finished levels plus the current level so far. */
export function displayScore(state) {
  return state.run.score + state.levelScore;
}

/**
 * Finish the current level: time bonus, stars, run totals, saved progress.
 * Sets screen to 'complete', or 'victory' after the final level.
 */
export function completeLevel(state) {
  const timeLeft = Math.max(0, state.level.waterSeconds - state.elapsed);
  const timeBonus = Math.floor(timeLeft) * SCORE.perSecondLeft;
  state.levelScore += SCORE.levelClear + timeBonus;
  const fractionUsed = state.elapsed / state.level.waterSeconds;
  const stars = fractionUsed < 0.45 ? 3 : fractionUsed < 0.7 ? 2 : 1;

  state.run.score += state.levelScore;
  state.run.time += state.elapsed;
  state.run.steps += state.steps;
  state.run.treasures += state.treasuresGot;

  const previousBest = state.progress.bestTimes[state.levelIndex];
  const isBest = previousBest === undefined || state.elapsed < previousBest;
  if (isBest) state.progress.bestTimes[state.levelIndex] = state.elapsed;
  state.progress.unlocked = Math.max(
    state.progress.unlocked,
    Math.min(LEVELS.length, state.levelIndex + 2),
  );
  if (state.run.score > state.progress.bestScore) {
    state.progress.bestScore = state.run.score;
  }
  saveProgress(state.progress);

  state.lastResult = {
    levelIndex: state.levelIndex,
    levelName: state.level.name,
    time: state.elapsed,
    steps: state.steps,
    treasures: state.treasuresGot,
    treasuresTotal: state.treasures.length,
    score: state.levelScore,
    timeBonus,
    stars,
    isBest,
    bestTime: state.progress.bestTimes[state.levelIndex],
  };
  state.levelScore = 0;
  state.screen = state.levelIndex >= LEVELS.length - 1 ? 'victory' : 'complete';
}

/** The water reached the ceiling: the level must be retried. */
export function failLevel(state) {
  state.screen = 'fail';
}

/** Seconds as m:ss, e.g. 83.4 -> "1:23". */
export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export { cellKey };
