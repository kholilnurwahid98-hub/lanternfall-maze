// Maze generation for Lanternfall: a recursive-backtracker maze, lightly
// braided so there are loops to flee through, with the exit, keys, treasures,
// spike traps, sentry spawns and decorative water channels placed by BFS
// distance from the start. Pure and seeded — the same level definition always
// produces the same temple, and every placement is reachable by construction
// (the only locked thing in a level is the exit gate itself).

import { mulberry32, shuffled } from './rng.js';

export const DIRS = [
  { name: 'n', dx: 0, dy: -1, opposite: 's' },
  { name: 'e', dx: 1, dy: 0, opposite: 'w' },
  { name: 's', dx: 0, dy: 1, opposite: 'n' },
  { name: 'w', dx: -1, dy: 0, opposite: 'e' },
];

export function cellKey(x, y) {
  return `${x},${y}`;
}

function makeCells(cols, rows) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    const row = [];
    for (let x = 0; x < cols; x += 1) {
      row.push({ x, y, walls: { n: true, e: true, s: true, w: true } });
    }
    cells.push(row);
  }
  return cells;
}

function knockWall(cells, x, y, dir) {
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  cells[y][x].walls[dir.name] = false;
  cells[ny][nx].walls[dir.opposite] = false;
}

/** Open neighbours of a cell: [{ x, y, dir }] for each missing wall. */
export function openNeighbours(maze, x, y) {
  const out = [];
  for (const dir of DIRS) {
    if (!maze.cells[y][x].walls[dir.name]) {
      out.push({ x: x + dir.dx, y: y + dir.dy, dir: dir.name });
    }
  }
  return out;
}

/** Can the player step from (x, y) in direction `dirName`? */
export function canStep(maze, x, y, dirName) {
  return !maze.cells[y][x].walls[dirName];
}

/** BFS distance from (sx, sy) to every cell; -1 where unreachable. */
export function bfsDistances(maze, sx, sy) {
  const dist = Array.from({ length: maze.rows }, () => new Array(maze.cols).fill(-1));
  const queue = [{ x: sx, y: sy }];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const { x, y } = queue[head];
    for (const next of openNeighbours(maze, x, y)) {
      if (dist[next.y][next.x] === -1) {
        dist[next.y][next.x] = dist[y][x] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/** Shortest path from (sx, sy) to (tx, ty) as a list of cells, or null. */
export function bfsPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const prev = new Map([[cellKey(sx, sy), null]]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head += 1) {
    const { x, y } = queue[head];
    for (const next of openNeighbours(maze, x, y)) {
      const key = cellKey(next.x, next.y);
      if (prev.has(key)) continue;
      prev.set(key, { x, y });
      if (next.x === tx && next.y === ty) {
        const path = [{ x: tx, y: ty }];
        let cursor = { x, y };
        while (cursor) {
          path.push(cursor);
          cursor = prev.get(cellKey(cursor.x, cursor.y));
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

function carveMaze(rand, cols, rows) {
  const cells = makeCells(cols, rows);
  const visited = Array.from({ length: rows }, () => new Array(cols).fill(false));
  const stack = [{ x: 0, y: 0 }];
  visited[0][0] = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS.filter((dir) => {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny][nx];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(rand() * options.length)];
    knockWall(cells, current.x, current.y, dir);
    const nx = current.x + dir.dx;
    const ny = current.y + dir.dy;
    visited[ny][nx] = true;
    stack.push({ x: nx, y: ny });
  }
  return cells;
}

/** Knock extra walls so the maze has loops: fewer dead ends, more escape routes. */
function braidMaze(rand, cells, cols, rows, braid) {
  const maze = { cols, rows, cells };
  const deadEnds = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (openNeighbours(maze, x, y).length === 1) deadEnds.push({ x, y });
    }
  }
  for (const cell of shuffled(rand, deadEnds)) {
    if (rand() > 0.72) continue;
    const options = DIRS.filter((dir) => {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && cells[cell.y][cell.x].walls[dir.name];
    });
    if (options.length > 0) {
      knockWall(cells, cell.x, cell.y, options[Math.floor(rand() * options.length)]);
    }
  }
  const extra = Math.floor(cols * rows * braid * 0.4);
  for (let i = 0; i < extra; i += 1) {
    const x = Math.floor(rand() * cols);
    const y = Math.floor(rand() * rows);
    const options = DIRS.filter((dir) => {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && cells[y][x].walls[dir.name];
    });
    if (options.length > 0) {
      knockWall(cells, x, y, options[Math.floor(rand() * options.length)]);
    }
  }
}

/**
 * Choose `count` cells from `candidates` spread far apart (greedy max-min
 * Manhattan distance from everything already chosen and from `anchors`).
 */
function spreadPick(rand, candidates, count, anchors) {
  const chosen = [];
  const pool = shuffled(rand, candidates);
  while (chosen.length < count && pool.length > 0) {
    let best = null;
    let bestScore = -1;
    for (const cell of pool) {
      let nearest = Infinity;
      for (const other of [...anchors, ...chosen]) {
        nearest = Math.min(nearest, Math.abs(cell.x - other.x) + Math.abs(cell.y - other.y));
      }
      const score = nearest + rand() * 2;
      if (score > bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    chosen.push(best);
    pool.splice(pool.indexOf(best), 1);
  }
  return chosen;
}

/**
 * Generate one level's maze and placements from its definition in levels.js.
 * Returns everything the game needs; entity lists are plain {x, y} cells.
 */
export function generateMaze(level) {
  const rand = mulberry32(level.seed);
  const { cols, rows } = level;
  const cells = carveMaze(rand, cols, rows);
  braidMaze(rand, cells, cols, rows, level.braid);
  const maze = { cols, rows, cells };

  const start = { x: 0, y: 0 };
  const dist = bfsDistances(maze, start.x, start.y);
  let maxDist = 0;
  let exit = { x: cols - 1, y: rows - 1 };
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (dist[y][x] > maxDist || (dist[y][x] === maxDist && x + y > exit.x + exit.y)) {
        maxDist = dist[y][x];
        exit = { x, y };
      }
    }
  }
  const solution = bfsPath(maze, start.x, start.y, exit.x, exit.y);

  const taken = new Set([cellKey(start.x, start.y), cellKey(exit.x, exit.y)]);
  const degree = (x, y) => openNeighbours(maze, x, y).length;
  const allCells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) allCells.push({ x, y });
  }
  const free = (cell) => !taken.has(cellKey(cell.x, cell.y));
  const claim = (list) => list.forEach((cell) => taken.add(cellKey(cell.x, cell.y)));

  // Keys: far from the start, dead ends preferred, spread apart.
  const keyCandidates = allCells.filter(
    (cell) => free(cell) && dist[cell.y][cell.x] >= maxDist * 0.42,
  );
  keyCandidates.sort((a, b) => degree(a.x, a.y) - degree(b.x, b.y));
  const keys = spreadPick(rand, keyCandidates.slice(0, Math.max(10, keyCandidates.length >> 1)), level.keys, [start, exit]);
  claim(keys);

  // Treasures: remaining dead ends first, then far cells.
  const treasureCandidates = allCells
    .filter((cell) => free(cell) && dist[cell.y][cell.x] >= 4)
    .sort((a, b) => degree(a.x, a.y) - degree(b.x, b.y) || dist[b.y][b.x] - dist[a.y][a.x]);
  const treasures = spreadPick(rand, treasureCandidates.slice(0, Math.max(12, treasureCandidates.length >> 1)), level.treasures, [start, exit, ...keys]);
  claim(treasures);

  // Spike traps: mostly on the solution path so they matter, spaced apart.
  const traps = [];
  const pathCells = solution.filter((cell, i) => i >= 4 && i < solution.length - 2 && free(cell));
  for (const cell of shuffled(rand, pathCells)) {
    if (traps.length >= level.traps) break;
    if (traps.some((t) => Math.abs(t.x - cell.x) + Math.abs(t.y - cell.y) < 3)) continue;
    traps.push(cell);
  }
  if (traps.length < level.traps) {
    const rest = allCells.filter((cell) => free(cell) && dist[cell.y][cell.x] >= 5 && degree(cell.x, cell.y) >= 2);
    traps.push(...spreadPick(rand, rest, level.traps - traps.length, [start, exit, ...traps]));
  }
  claim(traps);

  // Sentry spawns: deep in the maze, away from the start and each other.
  const sentryCandidates = allCells.filter(
    (cell) => free(cell) && dist[cell.y][cell.x] >= maxDist * 0.55,
  );
  const sentrySpawns = spreadPick(rand, sentryCandidates, level.sentries, [start]);
  claim(sentrySpawns);

  // Decorative shallow-water channels on otherwise plain floor.
  const waterCells = new Set();
  for (const cell of allCells) {
    if (free(cell) && rand() < 0.15) waterCells.add(cellKey(cell.x, cell.y));
  }

  return { cols, rows, cells, start, exit, keys, treasures, traps, sentrySpawns, waterCells, solution, maxDist };
}
