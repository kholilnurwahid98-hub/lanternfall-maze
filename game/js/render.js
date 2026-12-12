// Lanternfall rendering: everything is drawn on one 1280x800 canvas — the
// stone maze with lantern fog of war, the keeper and sentry spirits, a HUD
// with timer/steps/water, a minimap that fills as you explore, and the title,
// map, complete, victory, fail and pause screens. Buttons drawn here register
// their hit rectangles in state.buttons for input.js to click.

import { LEVELS } from './levels.js';
import { LANTERN_RADIUS, objectiveText, waterFraction, displayScore, formatTime } from './state.js';
import { cellHash } from './rng.js';
import { cellKey } from './maze-gen.js';

export const VIEW = { w: 1280, h: 800 };
const HUD_H = 72;
const MAZE_AREA = { x: 24, y: 88, w: 972, h: 688 };
const SIDE_X = 1012;
const SIDE_W = 244;

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'system-ui, "Segoe UI", sans-serif';
const MONO = 'ui-monospace, Menlo, Consolas, monospace';

const INK = '#e8f2f5';
const DIM = '#9db8c4';
const GOLD = '#ffc93c';
const TEAL = '#37e0c8';
const PANEL = 'rgba(9, 22, 32, 0.92)';
const PANEL_EDGE = '#2b4a5e';

/** Pixel geometry of the maze viewport for the current level. */
export function mazeGeometry(state) {
  const { cols, rows } = state.maze;
  const cell = Math.floor(Math.min(MAZE_AREA.w / cols, MAZE_AREA.h / rows));
  const w = cell * cols;
  const h = cell * rows;
  return {
    cell, w, h,
    ox: MAZE_AREA.x + Math.floor((MAZE_AREA.w - w) / 2),
    oy: MAZE_AREA.y + Math.floor((MAZE_AREA.h - h) / 2),
  };
}

/** Maze cell under a canvas pixel, or null when outside the maze. */
export function cellAtPixel(state, px, py) {
  if (!state.maze) return null;
  const g = mazeGeometry(state);
  const x = Math.floor((px - g.ox) / g.cell);
  const y = Math.floor((py - g.oy) / g.cell);
  if (x < 0 || y < 0 || x >= state.maze.cols || y >= state.maze.rows) return null;
  return { x, y };
}

function cellCenter(g, x, y) {
  return { x: g.ox + (x + 0.5) * g.cell, y: g.oy + (y + 0.5) * g.cell };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, r = 12) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, { size = 16, color = INK, align = 'left', font = SANS, weight = 400 } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function label(ctx, str, x, y, align = 'left') {
  text(ctx, str, x, y, { size: 11, color: DIM, align, weight: 700 });
}

/** Draw a button and register its hit rectangle. Returns nothing. */
function button(ctx, state, id, x, y, w, h, str, { primary = false, size = 17 } = {}) {
  const hovered = state.hover.x >= x && state.hover.x <= x + w
    && state.hover.y >= y && state.hover.y <= y + h;
  roundRect(ctx, x, y, w, h, 10);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) {
    grad.addColorStop(0, hovered ? '#ffd968' : '#f5b93c');
    grad.addColorStop(1, hovered ? '#eda92c' : '#d98f1d');
  } else {
    grad.addColorStop(0, hovered ? '#1d3d50' : '#142c3c');
    grad.addColorStop(1, hovered ? '#16303f' : '#0e2230');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = primary ? '#ffe1a0' : PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, str, x + w / 2, y + h / 2 + 1, {
    size, color: primary ? '#3a2703' : INK, align: 'center', weight: 700,
  });
  state.buttons.push({ id, x, y, w, h });
}

/** Main entry: draw the whole frame for the current screen. */
export function drawScene(ctx, state) {
  state.buttons = [];
  ctx.save();
  if (state.shake > 0.01) {
    const amp = state.shake * 9;
    ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
  }
  drawBackground(ctx, state);
  if (state.screen === 'title') {
    drawTitle(ctx, state);
  } else {
    drawMaze(ctx, state);
    drawHud(ctx, state);
    drawSideColumn(ctx, state);
    if (state.mapOpen) drawMapOverlay(ctx, state);
    if (state.screen === 'complete') drawComplete(ctx, state, false);
    if (state.screen === 'victory') drawComplete(ctx, state, true);
    if (state.screen === 'fail') drawFail(ctx, state);
    if (state.screen === 'paused') drawPaused(ctx, state);
    drawToast(ctx, state);
  }
  ctx.restore();
  if (state.flash > 0.01) {
    ctx.fillStyle = `rgba(${state.flashColor},${(state.flash * 0.4).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
}

function drawBackground(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#0c2231');
  grad.addColorStop(0.55, '#081824');
  grad.addColorStop(1, '#040d13');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Faint stone-block texture behind everything.
  ctx.strokeStyle = 'rgba(120, 170, 195, 0.05)';
  ctx.lineWidth = 1;
  for (let y = 0; y <= VIEW.h; y += 46) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(VIEW.w, y); ctx.stroke();
  }
  for (let row = 0; row < VIEW.h / 46; row += 1) {
    const offset = row % 2 ? 46 : 0;
    for (let x = offset; x <= VIEW.w; x += 92) {
      ctx.beginPath(); ctx.moveTo(x, row * 46); ctx.lineTo(x, row * 46 + 46); ctx.stroke();
    }
  }
  // Drifting motes in the dark.
  ctx.fillStyle = 'rgba(190, 225, 240, 0.16)';
  for (let i = 0; i < 46; i += 1) {
    const hx = cellHash(i, 7, 31);
    const hy = cellHash(i, 13, 37);
    const x = hx * VIEW.w + Math.sin(state.animTime * 0.24 + i) * 9;
    const y = ((hy + state.animTime * 0.006 * (0.5 + hx)) % 1) * VIEW.h;
    ctx.beginPath();
    ctx.arc(x, y, 1 + hx * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- maze view

function drawMaze(ctx, state) {
  const g = mazeGeometry(state);
  // Frame around the maze.
  roundRect(ctx, g.ox - 10, g.oy - 10, g.w + 20, g.h + 20, 14);
  ctx.fillStyle = '#0a1a26';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  roundRect(ctx, g.ox, g.oy, g.w, g.h, 6);
  ctx.clip();
  drawFloors(ctx, state, g);
  drawTraps(ctx, state, g);
  drawPickups(ctx, state, g);
  drawWalls(ctx, state, g);
  drawExitGate(ctx, state, g);
  for (const sentry of state.sentries) drawSentry(ctx, state, g, sentry);
  drawPlayer(ctx, state, g);
  drawParticles(ctx, state, g);
  drawFog(ctx, state, g);
  drawExitBeacon(ctx, state, g);
  drawLanternGlow(ctx, state, g);
  drawRisingWater(ctx, state, g);
  drawFloaters(ctx, state, g);
  ctx.restore();

  // Hover outline on an explored cell the keeper could walk to.
  if (state.screen === 'playing' && !state.mapOpen && state.hoverCell
      && state.explored[state.hoverCell.y][state.hoverCell.x]) {
    const { x, y } = state.hoverCell;
    ctx.strokeStyle = 'rgba(255, 217, 138, 0.75)';
    ctx.lineWidth = 2;
    roundRect(ctx, g.ox + x * g.cell + 2, g.oy + y * g.cell + 2, g.cell - 4, g.cell - 4, 6);
    ctx.stroke();
  }
}

function drawFloors(ctx, state, g) {
  const { maze } = state;
  const t = state.animTime;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const px = g.ox + x * g.cell;
      const py = g.oy + y * g.cell;
      const vary = cellHash(x, y, 3);
      const base = 38 + Math.floor(vary * 14);
      ctx.fillStyle = `rgb(${base - 6},${base + 16},${base + 26})`;
      ctx.fillRect(px, py, g.cell, g.cell);
      // Tile inset lines.
      ctx.strokeStyle = 'rgba(6, 14, 20, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, g.cell - 1, g.cell - 1);
      ctx.strokeStyle = 'rgba(170, 205, 220, 0.07)';
      ctx.strokeRect(px + 3.5, py + 3.5, g.cell - 7, g.cell - 7);
      // Cracks and moss on some tiles.
      if (cellHash(x, y, 5) < 0.3) {
        ctx.strokeStyle = 'rgba(8, 16, 22, 0.55)';
        ctx.beginPath();
        let cx = px + g.cell * (0.2 + vary * 0.4);
        let cy = py + g.cell * 0.18;
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 3; s += 1) {
          cx += (cellHash(x, y, 20 + s) - 0.5) * g.cell * 0.4;
          cy += g.cell * 0.22;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      if (cellHash(x, y, 9) < 0.26) {
        ctx.fillStyle = 'rgba(74, 122, 82, 0.28)';
        for (let s = 0; s < 3; s += 1) {
          const mx = px + g.cell * (0.15 + cellHash(x, y, 40 + s) * 0.7);
          const my = py + g.cell * (0.15 + cellHash(x, y, 50 + s) * 0.7);
          ctx.beginPath();
          ctx.arc(mx, my, g.cell * (0.06 + cellHash(x, y, 60 + s) * 0.09), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Shallow water channel with animated shimmer.
      if (maze.waterCells.has(cellKey(x, y))) {
        const grad = ctx.createLinearGradient(px, py, px, py + g.cell);
        grad.addColorStop(0, 'rgba(23, 92, 122, 0.88)');
        grad.addColorStop(1, 'rgba(13, 62, 92, 0.94)');
        ctx.fillStyle = grad;
        ctx.fillRect(px + 1, py + 1, g.cell - 2, g.cell - 2);
        ctx.strokeStyle = 'rgba(127, 212, 234, 0.5)';
        ctx.lineWidth = 1.6;
        for (let s = 0; s < 2; s += 1) {
          const wy = py + g.cell * (0.32 + s * 0.34)
            + Math.sin(t * 2.2 + x * 1.3 + y + s * 2.1) * g.cell * 0.045;
          ctx.beginPath();
          for (let wx = 0; wx <= g.cell; wx += 6) {
            const yy = wy + Math.sin(t * 3 + wx * 0.16 + x) * 1.6;
            if (wx === 0) ctx.moveTo(px + 4 + wx, yy);
            else ctx.lineTo(px + 4 + wx, yy);
          }
          ctx.stroke();
        }
      }
    }
  }
  // Entrance dais under the start cell.
  const start = cellCenter(g, maze.start.x, maze.start.y);
  ctx.strokeStyle = 'rgba(255, 201, 60, 0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(start.x, start.y, g.cell * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 201, 60, 0.18)';
  ctx.beginPath();
  ctx.arc(start.x, start.y, g.cell * 0.24, 0, Math.PI * 2);
  ctx.stroke();
}

function wallBar(ctx, x, y, w, h, horizontal, seed) {
  const grad = horizontal
    ? ctx.createLinearGradient(x, y, x, y + h)
    : ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, '#8ba3b5');
  grad.addColorStop(0.34, '#5d7488');
  grad.addColorStop(1, '#33465a');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  // Lit top edge and shadowed base.
  ctx.fillStyle = 'rgba(220, 240, 250, 0.5)';
  if (horizontal) ctx.fillRect(x, y, w, 2.5);
  else ctx.fillRect(x, y, 2.5, h);
  ctx.fillStyle = 'rgba(4, 10, 16, 0.45)';
  if (horizontal) ctx.fillRect(x, y + h - 3, w, 3);
  else ctx.fillRect(x + w - 3, y, 3, h);
  // Brick seams.
  ctx.strokeStyle = 'rgba(10, 20, 28, 0.4)';
  ctx.lineWidth = 1.2;
  const length = horizontal ? w : h;
  const seams = Math.max(1, Math.round(length / 26));
  for (let i = 1; i < seams; i += 1) {
    const at = (length / seams) * i + (seed % 5);
    ctx.beginPath();
    if (horizontal) { ctx.moveTo(x + at, y + 2); ctx.lineTo(x + at, y + h - 2); }
    else { ctx.moveTo(x + 2, y + at); ctx.lineTo(x + w - 2, y + at); }
    ctx.stroke();
  }
  // Moss creeping over some stones.
  if (seed % 4 === 0) {
    ctx.fillStyle = 'rgba(84, 138, 90, 0.4)';
    ctx.beginPath();
    ctx.arc(x + w * (0.25 + (seed % 7) * 0.08), y + h * 0.4, Math.min(w, h) * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWalls(ctx, state, g) {
  const { maze } = state;
  const t = Math.max(9, g.cell * 0.3);
  const half = t * 0.62;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const px = g.ox + x * g.cell;
      const py = g.oy + y * g.cell;
      const walls = maze.cells[y][x].walls;
      if (walls.n) wallBar(ctx, px - half * 0.4, py - half, g.cell + half * 0.8, t, true, x * 7 + y * 13);
      if (walls.w) wallBar(ctx, px - half, py - half * 0.4, t, g.cell + half * 0.8, false, x * 11 + y * 5);
      if (x === maze.cols - 1 && walls.e) {
        wallBar(ctx, px + g.cell - half, py - half * 0.4, t, g.cell + half * 0.8, false, x * 3 + y * 17);
      }
      if (y === maze.rows - 1 && walls.s) {
        wallBar(ctx, px - half * 0.4, py + g.cell - half, g.cell + half * 0.8, t, true, x * 19 + y * 3);
      }
    }
  }
  // Corner pillars where walls meet.
  for (let y = 0; y <= maze.rows; y += 1) {
    for (let x = 0; x <= maze.cols; x += 1) {
      const near = [
        [x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y],
      ].some(([cx, cy]) => cx >= 0 && cy >= 0 && cx < maze.cols && cy < maze.rows
        && Object.values(maze.cells[cy][cx].walls).some(Boolean));
      if (!near) continue;
      const px = g.ox + x * g.cell;
      const py = g.oy + y * g.cell;
      const r = t * 0.52;
      const grad = ctx.createRadialGradient(px - r * 0.3, py - r * 0.4, r * 0.2, px, py, r);
      grad.addColorStop(0, '#93aabd');
      grad.addColorStop(1, '#3a5064');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTraps(ctx, state, g) {
  for (const trap of state.traps) {
    const px = g.ox + trap.x * g.cell;
    const py = g.oy + trap.y * g.cell;
    const inset = g.cell * 0.14;
    roundRect(ctx, px + inset, py + inset, g.cell - inset * 2, g.cell - inset * 2, 5);
    ctx.fillStyle = trap.sprung ? '#4a3436' : '#54403a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 150, 110, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const holes = [[0.32, 0.32], [0.68, 0.32], [0.5, 0.52], [0.32, 0.72], [0.68, 0.72]];
    for (const [hx, hy] of holes) {
      const cx = px + g.cell * hx;
      const cy = py + g.cell * hy;
      if (trap.sprung) {
        // Sprung: steel spikes standing proud of the plate.
        const grad = ctx.createLinearGradient(cx, cy - g.cell * 0.2, cx, cy + g.cell * 0.08);
        grad.addColorStop(0, '#e8f2f5');
        grad.addColorStop(1, '#7d93a5');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx, cy - g.cell * 0.22);
        ctx.lineTo(cx - g.cell * 0.075, cy + g.cell * 0.08);
        ctx.lineTo(cx + g.cell * 0.075, cy + g.cell * 0.08);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#140d0c';
        ctx.beginPath();
        ctx.arc(cx, cy, g.cell * 0.055, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawKeyShape(ctx, cx, cy, size, angle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.strokeStyle = GOLD;
  ctx.fillStyle = GOLD;
  ctx.lineWidth = size * 0.16;
  ctx.beginPath();
  ctx.arc(-size * 0.32, 0, size * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-size * 0.05, 0);
  ctx.lineTo(size * 0.62, 0);
  ctx.stroke();
  ctx.fillRect(size * 0.34, 0, size * 0.14, size * 0.34);
  ctx.fillRect(size * 0.56, 0, size * 0.14, size * 0.44);
  ctx.restore();
}

function drawGemShape(ctx, cx, cy, size, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.62);
  ctx.lineTo(size * 0.5, -size * 0.1);
  ctx.lineTo(0, size * 0.66);
  ctx.lineTo(-size * 0.5, -size * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.62);
  ctx.lineTo(size * 0.5, -size * 0.1);
  ctx.lineTo(-size * 0.5, -size * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, -size * 0.1);
  ctx.lineTo(size * 0.5, -size * 0.1);
  ctx.moveTo(0, -size * 0.62);
  ctx.lineTo(0, size * 0.66);
  ctx.stroke();
  ctx.restore();
}

function drawPickups(ctx, state, g) {
  const t = state.animTime;
  for (const key of state.keys) {
    if (key.taken) continue;
    const c = cellCenter(g, key.x, key.y);
    const bob = Math.sin(t * 2.6 + key.x) * g.cell * 0.05;
    const glow = ctx.createRadialGradient(c.x, c.y + bob, 2, c.x, c.y + bob, g.cell * 0.4);
    glow.addColorStop(0, 'rgba(255, 201, 60, 0.26)');
    glow.addColorStop(1, 'rgba(255, 201, 60, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(c.x - g.cell * 0.4, c.y + bob - g.cell * 0.4, g.cell * 0.8, g.cell * 0.8);
    ctx.save();
    ctx.shadowColor = 'rgba(255, 190, 60, 0.9)';
    ctx.shadowBlur = 12;
    drawKeyShape(ctx, c.x, c.y + bob, g.cell * 0.52, -0.5 + Math.sin(t * 1.8 + key.y) * 0.14);
    ctx.restore();
  }
  for (const treasure of state.treasures) {
    if (treasure.taken) continue;
    const c = cellCenter(g, treasure.x, treasure.y);
    const bob = Math.sin(t * 2.2 + treasure.x * 2 + treasure.y) * g.cell * 0.045;
    const color = cellHash(treasure.x, treasure.y, 71) < 0.5 ? '#ff5d8f' : '#4dd0e1';
    const glow = ctx.createRadialGradient(c.x, c.y + bob, 2, c.x, c.y + bob, g.cell * 0.4);
    glow.addColorStop(0, 'rgba(255, 160, 200, 0.22)');
    glow.addColorStop(1, 'rgba(255, 160, 200, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(c.x - g.cell * 0.4, c.y + bob - g.cell * 0.4, g.cell * 0.8, g.cell * 0.8);
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 11;
    drawGemShape(ctx, c.x, c.y + bob, g.cell * 0.44, color);
    ctx.restore();
    // Twinkling sparkle cross.
    const phase = (t * 0.9 + cellHash(treasure.x, treasure.y, 73)) % 1;
    if (phase < 0.3) {
      const a = Math.sin((phase / 0.3) * Math.PI);
      ctx.strokeStyle = `rgba(255,255,255,${(a * 0.9).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      const sx = c.x + g.cell * 0.22;
      const sy = c.y + bob - g.cell * 0.3;
      const r = g.cell * 0.13 * a + 2;
      ctx.beginPath();
      ctx.moveTo(sx - r, sy); ctx.lineTo(sx + r, sy);
      ctx.moveTo(sx, sy - r); ctx.lineTo(sx, sy + r);
      ctx.stroke();
    }
  }
}

function drawExitGate(ctx, state, g) {
  const { exit } = state.maze;
  const c = cellCenter(g, exit.x, exit.y);
  const cell = g.cell;
  const locked = state.keysHeld < state.keys.length;
  const t = state.animTime;
  const pulse = 0.75 + Math.sin(t * 2.4) * 0.25;

  // Rune circle on the floor.
  ctx.strokeStyle = `rgba(55, 224, 200,${(0.5 * pulse).toFixed(3)})`;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + cell * 0.3, cell * 0.42, cell * 0.17, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Portal glow inside the arch.
  const portal = ctx.createRadialGradient(c.x, c.y - cell * 0.08, 2, c.x, c.y, cell * 0.62);
  portal.addColorStop(0, locked ? 'rgba(120, 200, 190, 0.55)' : 'rgba(190, 255, 244, 0.95)');
  portal.addColorStop(0.55, 'rgba(55, 224, 200, 0.5)');
  portal.addColorStop(1, 'rgba(55, 224, 200, 0)');
  ctx.fillStyle = portal;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y - cell * 0.05, cell * 0.34, cell * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Swirling arcs in the portal.
  ctx.strokeStyle = 'rgba(230, 255, 250, 0.65)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 2; i += 1) {
    const r = cell * (0.16 + i * 0.1);
    const start = t * (1.1 + i * 0.5) + i * 2.4;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - cell * 0.08, r * 0.72, r * 1.25, 0, start, start + Math.PI * 1.15);
    ctx.stroke();
  }

  // Stone arch: two pillars and a lintel.
  const pillarW = cell * 0.17;
  const archTop = c.y - cell * 0.58;
  const archBottom = c.y + cell * 0.42;
  for (const side of [-1, 1]) {
    const px = c.x + side * cell * 0.36 - pillarW / 2;
    const grad = ctx.createLinearGradient(px, archTop, px + pillarW, archTop);
    grad.addColorStop(0, '#93aabd');
    grad.addColorStop(0.5, '#5d7488');
    grad.addColorStop(1, '#33465a');
    ctx.fillStyle = grad;
    roundRect(ctx, px, archTop, pillarW, archBottom - archTop, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(220,240,250,0.35)';
    ctx.fillRect(px, archTop, 2.5, archBottom - archTop);
  }
  const lintelGrad = ctx.createLinearGradient(0, archTop - cell * 0.16, 0, archTop + cell * 0.08);
  lintelGrad.addColorStop(0, '#9db4c6');
  lintelGrad.addColorStop(1, '#42566a');
  ctx.fillStyle = lintelGrad;
  roundRect(ctx, c.x - cell * 0.5, archTop - cell * 0.17, cell, cell * 0.24, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,20,28,0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // EXIT plaque on the lintel.
  text(ctx, 'EXIT', c.x, archTop - cell * 0.05, {
    size: Math.max(10, cell * 0.21), color: '#eafffa', align: 'center', weight: 800, font: SERIF,
  });

  if (locked) {
    // Chains and a padlock across the portal.
    ctx.strokeStyle = 'rgba(30, 38, 46, 0.95)';
    ctx.lineWidth = Math.max(2.4, cell * 0.055);
    for (const flip of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(c.x - cell * 0.36, c.y + flip * cell * 0.3);
      ctx.quadraticCurveTo(c.x, c.y + flip * cell * 0.08, c.x + cell * 0.36, c.y - flip * cell * 0.3);
      ctx.stroke();
    }
    ctx.fillStyle = '#2c3844';
    roundRect(ctx, c.x - cell * 0.13, c.y - cell * 0.02, cell * 0.26, cell * 0.3, 4);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = Math.max(2, cell * 0.045);
    ctx.beginPath();
    ctx.arc(c.x, c.y - cell * 0.04, cell * 0.09, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(c.x, c.y + cell * 0.1, cell * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(c.x - cell * 0.02, c.y + cell * 0.1, cell * 0.04, cell * 0.1);
  }
}

function drawSentry(ctx, state, g, sentry) {
  const cx = g.ox + (sentry.px + 0.5) * g.cell;
  const cy = g.oy + (sentry.py + 0.5) * g.cell
    + Math.sin(state.animTime * 2.6 + sentry.seedPhase) * g.cell * 0.05;
  const s = g.cell;
  // Aura.
  const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.62);
  aura.addColorStop(0, 'rgba(160, 130, 255, 0.34)');
  aura.addColorStop(1, 'rgba(160, 130, 255, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(cx - s * 0.62, cy - s * 0.62, s * 1.24, s * 1.24);
  // Ghost body with a wavy tail.
  const grad = ctx.createLinearGradient(cx, cy - s * 0.42, cx, cy + s * 0.44);
  grad.addColorStop(0, 'rgba(226, 216, 255, 0.96)');
  grad.addColorStop(0.6, 'rgba(168, 145, 240, 0.9)');
  grad.addColorStop(1, 'rgba(120, 95, 210, 0.55)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.12, s * 0.3, Math.PI, 0);
  ctx.lineTo(cx + s * 0.3, cy + s * 0.3);
  const waves = 4;
  for (let i = 0; i < waves; i += 1) {
    const x0 = cx + s * 0.3 - (s * 0.6 * i) / waves;
    const x1 = cx + s * 0.3 - (s * 0.6 * (i + 1)) / waves;
    const dip = s * (0.16 + 0.1 * Math.sin(state.animTime * 6 + sentry.seedPhase + i * 1.6));
    ctx.quadraticCurveTo((x0 + x1) / 2, cy + s * 0.3 + dip, x1, cy + s * 0.3);
  }
  ctx.closePath();
  ctx.fill();
  // Glowing eyes and a small wailing mouth.
  ctx.save();
  ctx.shadowColor = '#c9b8ff';
  ctx.shadowBlur = 9;
  ctx.fillStyle = '#2a1a5e';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * s * 0.12, cy - s * 0.16, s * 0.05, s * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.03, s * 0.055, s * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, state, g) {
  const player = state.player;
  const cx = g.ox + (player.px + 0.5) * g.cell;
  const bob = player.moving
    ? Math.abs(Math.sin(player.walkPhase)) * g.cell * 0.045
    : Math.sin(state.animTime * 2.1) * 1.4;
  const cy = g.oy + (player.py + 0.5) * g.cell - bob;
  const s = g.cell;
  const blink = state.animTime < player.invulnUntil
    && Math.floor(state.animTime * 9) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;

  // Ground shadow.
  ctx.fillStyle = 'rgba(2, 8, 12, 0.5)';
  ctx.beginPath();
  ctx.ellipse(cx, g.oy + (player.py + 0.88) * s, s * 0.26, s * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  const faceSide = player.dir === 'w' ? -1 : 1;
  const lanternX = cx + faceSide * s * 0.34;
  const lanternY = cy + s * 0.08 + Math.sin(state.animTime * 3.1) * 1.6;

  // Cloak: a rounded teardrop with a gold-trimmed hem.
  const cloak = ctx.createLinearGradient(cx, cy - s * 0.42, cx, cy + s * 0.42);
  cloak.addColorStop(0, '#2a9d8f');
  cloak.addColorStop(0.55, '#1f7a72');
  cloak.addColorStop(1, '#14524e');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.44);
  ctx.bezierCurveTo(cx + s * 0.3, cy - s * 0.4, cx + s * 0.34, cy + s * 0.05, cx + s * 0.3, cy + s * 0.4);
  ctx.quadraticCurveTo(cx, cy + s * 0.48, cx - s * 0.3, cy + s * 0.4);
  ctx.bezierCurveTo(cx - s * 0.34, cy + s * 0.05, cx - s * 0.3, cy - s * 0.4, cx, cy - s * 0.44);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 201, 60, 0.75)';
  ctx.lineWidth = Math.max(1.6, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.29, cy + s * 0.36);
  ctx.quadraticCurveTo(cx, cy + s * 0.45, cx + s * 0.29, cy + s * 0.36);
  ctx.stroke();
  // Belt.
  ctx.fillStyle = '#6b4a2a';
  ctx.fillRect(cx - s * 0.24, cy + s * 0.1, s * 0.48, s * 0.07);
  ctx.fillStyle = GOLD;
  ctx.fillRect(cx - s * 0.05, cy + s * 0.1, s * 0.1, s * 0.07);

  // Hood and face (hidden from behind when walking north).
  ctx.fillStyle = '#175f58';
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.3, s * 0.21, 0, Math.PI * 2);
  ctx.fill();
  if (player.dir !== 'n') {
    ctx.fillStyle = '#f2c894';
    ctx.beginPath();
    ctx.arc(cx + (player.dir === 's' ? 0 : faceSide * s * 0.05), cy - s * 0.28, s * 0.135, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#26303a';
    for (const side of [-1, 1]) {
      if (player.dir !== 's' && side !== faceSide) continue;
      ctx.beginPath();
      ctx.arc(cx + side * s * 0.055 + (player.dir === 's' ? 0 : faceSide * s * 0.05),
        cy - s * 0.29, s * 0.022, 0, Math.PI * 2);
      ctx.fill();
    }
    // Scarf.
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.ellipse(cx, cy - s * 0.13, s * 0.15, s * 0.06, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Arm reaching to the lantern.
  ctx.strokeStyle = '#1f7a72';
  ctx.lineWidth = s * 0.11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + faceSide * s * 0.16, cy + s * 0.02);
  ctx.lineTo(lanternX, lanternY - s * 0.1);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // The lantern itself: cage, warm core, cap and ring.
  ctx.save();
  ctx.shadowColor = 'rgba(255, 184, 77, 0.95)';
  ctx.shadowBlur = 18;
  const core = ctx.createRadialGradient(lanternX, lanternY, 1, lanternX, lanternY, s * 0.16);
  core.addColorStop(0, '#fff6d8');
  core.addColorStop(0.5, '#ffd98a');
  core.addColorStop(1, '#f59e2c');
  ctx.fillStyle = core;
  roundRect(ctx, lanternX - s * 0.1, lanternY - s * 0.13, s * 0.2, s * 0.26, 4);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#3a2c1c';
  ctx.lineWidth = Math.max(1.6, s * 0.032);
  roundRect(ctx, lanternX - s * 0.1, lanternY - s * 0.13, s * 0.2, s * 0.26, 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(lanternX, lanternY - s * 0.13);
  ctx.lineTo(lanternX, lanternY + s * 0.13);
  ctx.stroke();
  ctx.fillStyle = '#3a2c1c';
  ctx.beginPath();
  ctx.moveTo(lanternX - s * 0.13, lanternY - s * 0.13);
  ctx.lineTo(lanternX + s * 0.13, lanternY - s * 0.13);
  ctx.lineTo(lanternX, lanternY - s * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3a2c1c';
  ctx.beginPath();
  ctx.arc(lanternX, lanternY - s * 0.27, s * 0.05, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawParticles(ctx, state, g) {
  for (const p of state.particles) {
    const alpha = 1 - p.life / p.maxLife;
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(g.ox + p.x * g.cell, g.oy + p.y * g.cell, p.size * g.cell, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaters(ctx, state, g) {
  for (const f of state.floaters) {
    const rise = (f.life / f.maxLife) * g.cell * 0.85;
    const alpha = 1 - Math.max(0, (f.life / f.maxLife - 0.55) / 0.45);
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 5;
    text(ctx, f.text, g.ox + f.x * g.cell, g.oy + f.y * g.cell - rise, {
      size: Math.max(15, g.cell * 0.36), color: f.color, align: 'center', weight: 800,
    });
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** Fog of war: darkness by distance from the keeper, explored cells stay dim. */
function drawFog(ctx, state, g) {
  const { maze, explored, player } = state;
  const pcx = player.px + 0.5;
  const pcy = player.py + 0.5;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const dist = Math.hypot(x + 0.5 - pcx, y + 0.5 - pcy);
      const lit = smoothstep(LANTERN_RADIUS + 0.7, LANTERN_RADIUS - 1.3, dist);
      const darkness = explored[y][x] ? 0.58 * (1 - lit) : 0.96 * (1 - lit);
      if (darkness <= 0.01) continue;
      ctx.fillStyle = `rgba(3, 10, 17,${darkness.toFixed(3)})`;
      ctx.fillRect(g.ox + x * g.cell - 0.5, g.oy + y * g.cell - 0.5, g.cell + 1, g.cell + 1);
    }
  }
}

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** The exit gate's light spills through the fog so the way out is marked. */
function drawExitBeacon(ctx, state, g) {
  const c = cellCenter(g, state.maze.exit.x, state.maze.exit.y);
  const pulse = 0.8 + Math.sin(state.animTime * 2.4) * 0.2;
  const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, g.cell * 1.9);
  glow.addColorStop(0, `rgba(55, 224, 200,${(0.34 * pulse).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(55, 224, 200, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(c.x - g.cell * 1.9, c.y - g.cell * 1.9, g.cell * 3.8, g.cell * 3.8);
  // Light pillar rising from the gate.
  const pillar = ctx.createLinearGradient(0, c.y - g.cell * 2.2, 0, c.y);
  pillar.addColorStop(0, 'rgba(55, 224, 200, 0)');
  pillar.addColorStop(1, `rgba(55, 224, 200,${(0.16 * pulse).toFixed(3)})`);
  ctx.fillStyle = pillar;
  ctx.fillRect(c.x - g.cell * 0.16, c.y - g.cell * 2.2, g.cell * 0.32, g.cell * 2.2);
  // Diamond marker so the exit reads at a glance, even shrunk.
  const my = c.y - g.cell * 0.95 + Math.sin(state.animTime * 2.4) * 3;
  ctx.save();
  ctx.shadowColor = TEAL;
  ctx.shadowBlur = 12;
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.moveTo(c.x, my - 9);
  ctx.lineTo(c.x + 7, my);
  ctx.lineTo(c.x, my + 9);
  ctx.lineTo(c.x - 7, my);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Warm lantern light pooling around the keeper. */
function drawLanternGlow(ctx, state, g) {
  const player = state.player;
  const cx = g.ox + (player.px + 0.5) * g.cell;
  const cy = g.oy + (player.py + 0.5) * g.cell;
  const radius = LANTERN_RADIUS * g.cell * 1.12;
  const flicker = 0.92 + Math.sin(state.animTime * 7.3) * 0.04 + Math.sin(state.animTime * 13.7) * 0.03;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
  glow.addColorStop(0, `rgba(255, 190, 90,${(0.3 * flicker).toFixed(3)})`);
  glow.addColorStop(0.45, `rgba(255, 170, 70,${(0.13 * flicker).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.restore();
}

/** Water creeping up from the bottom of the maze as the timer runs down. */
function drawRisingWater(ctx, state, g) {
  const fraction = waterFraction(state);
  if (fraction <= 0.01) return;
  const maxRise = 120;
  const rise = fraction * maxRise;
  const baseY = g.oy + g.h;
  const topY = baseY - rise;
  const grad = ctx.createLinearGradient(0, topY, 0, baseY);
  grad.addColorStop(0, 'rgba(38, 130, 170, 0.34)');
  grad.addColorStop(1, 'rgba(16, 80, 120, 0.52)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(g.ox, baseY);
  for (let x = 0; x <= g.w; x += 14) {
    const y = topY + Math.sin(state.animTime * 2.6 + x * 0.045) * 3.2;
    ctx.lineTo(g.ox + x, y);
  }
  ctx.lineTo(g.ox + g.w, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(150, 225, 245, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= g.w; x += 14) {
    const y = topY + Math.sin(state.animTime * 2.6 + x * 0.045) * 3.2;
    if (x === 0) ctx.moveTo(g.ox + x, y);
    else ctx.lineTo(g.ox + x, y);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------------- HUD

function drawHud(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, HUD_H);
  grad.addColorStop(0, '#102a3a');
  grad.addColorStop(1, '#0a1e2b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, HUD_H);
  ctx.fillStyle = 'rgba(255, 201, 60, 0.55)';
  ctx.fillRect(0, HUD_H - 2, VIEW.w, 2);

  // Lantern mark + level name.
  drawLanternIcon(ctx, 42, 36, 30);
  label(ctx, `LEVEL ${state.levelIndex + 1} OF ${LEVELS.length}`, 68, 22);
  text(ctx, state.level.name, 68, 48, { size: 24, font: SERIF, weight: 700, color: '#ffe9b8' });

  // Timer — big, because the run is timed.
  label(ctx, 'TIME', 392, 20);
  const tenths = Math.floor((state.elapsed % 1) * 10);
  text(ctx, formatTime(state.elapsed), 392, 49, { size: 34, font: MONO, weight: 700 });
  text(ctx, `.${tenths}`, 392 + ctx.measureText(formatTime(state.elapsed)).width + 2, 53,
    { size: 20, font: MONO, color: DIM });

  // Step counter.
  label(ctx, 'STEPS', 540, 20);
  text(ctx, String(state.steps), 540, 49, { size: 30, font: MONO, weight: 700 });

  // Keys held / needed.
  label(ctx, 'KEYS', 646, 20);
  if (state.keys.length === 0) {
    text(ctx, 'gate open', 646, 49, { size: 17, color: TEAL, weight: 700 });
  } else {
    state.keys.forEach((key, i) => {
      ctx.save();
      if (!key.taken) ctx.globalAlpha = 0.28;
      drawKeyShape(ctx, 662 + i * 38, 49, 30, -0.5);
      ctx.restore();
    });
  }

  // Treasures.
  label(ctx, 'TREASURES', 756, 20);
  drawGemShape(ctx, 770, 49, 24, '#ff5d8f');
  text(ctx, `${state.treasuresGot}/${state.treasures.length}`, 792, 49,
    { size: 26, font: MONO, weight: 700 });

  // Score.
  label(ctx, 'SCORE', 884, 20);
  text(ctx, displayScore(state).toLocaleString('en-US'), 884, 49,
    { size: 30, font: MONO, weight: 700, color: '#ffe9b8' });

  // Rising-water bar with seconds left.
  const barX = 1024;
  const barW = 232;
  const fraction = waterFraction(state);
  const secondsLeft = Math.max(0, Math.ceil(state.level.waterSeconds - state.elapsed));
  label(ctx, 'RISING WATER', barX, 20);
  text(ctx, `${secondsLeft}s left`, barX + barW, 20, { size: 12, color: DIM, align: 'right', weight: 700 });
  roundRect(ctx, barX, 34, barW, 20, 9);
  ctx.fillStyle = '#0a1a26';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (fraction > 0.005) {
    const fillW = Math.max(14, (barW - 4) * fraction);
    const hue = fraction < 0.55 ? '#2ea8c9' : fraction < 0.8 ? '#e8a33c' : '#e4572e';
    const fillGrad = ctx.createLinearGradient(barX, 34, barX, 54);
    fillGrad.addColorStop(0, hue);
    fillGrad.addColorStop(1, shade(hue, -46));
    roundRect(ctx, barX + 2, 36, fillW, 16, 7);
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    roundRect(ctx, barX + 4, 37.5, fillW - 4, 5, 3);
    ctx.fill();
  }
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + amount));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amount));
  return `rgb(${r},${g},${b})`;
}

function drawLanternIcon(ctx, cx, cy, size) {
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.15);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.5)');
  glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - size * 1.15, cy - size * 1.15, size * 2.3, size * 2.3);
  ctx.save();
  ctx.shadowColor = 'rgba(255,184,77,0.95)';
  ctx.shadowBlur = 14;
  const core = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.34);
  core.addColorStop(0, '#fff6d8');
  core.addColorStop(1, '#f59e2c');
  ctx.fillStyle = core;
  roundRect(ctx, cx - size * 0.21, cy - size * 0.27, size * 0.42, size * 0.54, 5);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#3a2c1c';
  ctx.lineWidth = 2.4;
  roundRect(ctx, cx - size * 0.21, cy - size * 0.27, size * 0.42, size * 0.54, 5);
  ctx.stroke();
  ctx.fillStyle = '#3a2c1c';
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.27, cy - size * 0.27);
  ctx.lineTo(cx + size * 0.27, cy - size * 0.27);
  ctx.lineTo(cx, cy - size * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.56, size * 0.11, 0, Math.PI * 2);
  ctx.stroke();
}

// ------------------------------------------------------------- side column

function drawSideColumn(ctx, state) {
  // Minimap panel.
  panel(ctx, SIDE_X, 88, SIDE_W, 272);
  label(ctx, 'TEMPLE MAP', SIDE_X + 16, 110);
  const exploredCount = state.explored.flat().filter(Boolean).length;
  const exploredPct = Math.round((exploredCount / (state.maze.cols * state.maze.rows)) * 100);
  text(ctx, `${exploredPct}% explored`, SIDE_X + SIDE_W - 16, 110,
    { size: 12, color: TEAL, align: 'right', weight: 700 });
  drawMinimap(ctx, state, SIDE_X + 14, 126, SIDE_W - 28, 218);

  // Objective panel.
  panel(ctx, SIDE_X, 372, SIDE_W, 92);
  label(ctx, 'OBJECTIVE', SIDE_X + 16, 392);
  wrapText(ctx, objectiveText(state), SIDE_X + 16, 414, SIDE_W - 32, 19, 15.5, INK);

  // Legend panel.
  panel(ctx, SIDE_X, 476, SIDE_W, 158);
  label(ctx, 'LEGEND', SIDE_X + 16, 496);
  const rows = [
    ['exit', 'Exit gate'],
    ['key', 'Brass key'],
    ['gem', 'Treasure (+150)'],
    ['trap', 'Spike trap (+5s)'],
    ['sentry', 'Sentry spirit'],
  ];
  rows.forEach(([kind, name], i) => {
    const y = 522 + i * 22;
    drawLegendIcon(ctx, kind, SIDE_X + 30, y);
    text(ctx, name, SIDE_X + 52, y, { size: 14.5, color: INK });
  });

  // Buttons + controls hint.
  button(ctx, state, 'map', SIDE_X, 646, 118, 42, 'Big Map', { size: 15 });
  button(ctx, state, 'restart', SIDE_X + 126, 646, 118, 42, 'Restart', { size: 15 });
  button(ctx, state, 'mute', SIDE_X, 696, SIDE_W, 36,
    state.progress.muted ? 'Sound: Off' : 'Sound: On', { size: 14 });
  text(ctx, 'Arrows / WASD move · click a lit cell to walk', SIDE_X + SIDE_W / 2, 748,
    { size: 11.5, color: DIM, align: 'center' });
  text(ctx, 'M big map · R restart · Esc pause', SIDE_X + SIDE_W / 2, 766,
    { size: 11.5, color: DIM, align: 'center' });
}

function drawLegendIcon(ctx, kind, cx, cy) {
  if (kind === 'exit') {
    ctx.save();
    ctx.shadowColor = TEAL;
    ctx.shadowBlur = 8;
    ctx.fillStyle = TEAL;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx, cy + 8); ctx.lineTo(cx - 6, cy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (kind === 'key') {
    drawKeyShape(ctx, cx, cy, 22, -0.5);
  } else if (kind === 'gem') {
    drawGemShape(ctx, cx, cy, 18, '#ff5d8f');
  } else if (kind === 'trap') {
    ctx.fillStyle = '#54403a';
    roundRect(ctx, cx - 10, cy - 8, 20, 16, 3);
    ctx.fill();
    ctx.fillStyle = '#dfe9ee';
    for (const dx of [-5, 0, 5]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx, cy - 9);
      ctx.lineTo(cx + dx - 3, cy + 5);
      ctx.lineTo(cx + dx + 3, cy + 5);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'sentry') {
    ctx.fillStyle = 'rgba(190, 168, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 8, Math.PI, 0);
    ctx.lineTo(cx + 8, cy + 8);
    ctx.quadraticCurveTo(cx + 4, cy + 3, cx, cy + 8);
    ctx.quadraticCurveTo(cx - 4, cy + 3, cx - 8, cy + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a1a5e';
    ctx.beginPath();
    ctx.arc(cx - 3, cy - 3, 1.6, 0, Math.PI * 2);
    ctx.arc(cx + 3, cy - 3, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * The minimap: explored cells with their walls, the keeper, and markers.
 * The exit is always marked (its light spills through the temple); keys and
 * treasures appear once their cell has been explored.
 */
function drawMinimap(ctx, state, x, y, w, h, big = false) {
  const { maze, explored } = state;
  const cell = Math.min(w / maze.cols, h / maze.rows);
  const mapW = cell * maze.cols;
  const mapH = cell * maze.rows;
  const ox = x + (w - mapW) / 2;
  const oy = y + (h - mapH) / 2;

  roundRect(ctx, ox - 5, oy - 5, mapW + 10, mapH + 10, 8);
  ctx.fillStyle = '#06121b';
  ctx.fill();
  ctx.strokeStyle = 'rgba(43, 74, 94, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  for (let cy = 0; cy < maze.rows; cy += 1) {
    for (let cx = 0; cx < maze.cols; cx += 1) {
      const px = ox + cx * cell;
      const py = oy + cy * cell;
      if (!explored[cy][cx]) {
        ctx.fillStyle = '#0b1a25';
        ctx.fillRect(px, py, cell, cell);
        continue;
      }
      ctx.fillStyle = maze.waterCells.has(cellKey(cx, cy)) ? '#1d5a74' : '#33505f';
      ctx.fillRect(px, py, cell, cell);
      ctx.strokeStyle = '#0a141c';
      ctx.lineWidth = Math.max(1.4, cell * 0.2);
      const walls = maze.cells[cy][cx].walls;
      ctx.beginPath();
      if (walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (cx === maze.cols - 1 && walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (cy === maze.rows - 1 && walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      ctx.stroke();
    }
  }

  const dot = (cx, cy, r, color, glow = false) => {
    ctx.save();
    if (glow) { ctx.shadowColor = color; ctx.shadowBlur = big ? 14 : 8; }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  for (const treasure of state.treasures) {
    if (!treasure.taken && explored[treasure.y][treasure.x]) {
      dot(treasure.x, treasure.y, Math.max(2.4, cell * 0.2), '#ff8fb5');
    }
  }
  for (const key of state.keys) {
    if (!key.taken && explored[key.y][key.x]) {
      dot(key.x, key.y, Math.max(3, cell * 0.26), GOLD, true);
    }
  }
  for (const sentry of state.sentries) {
    if (explored[sentry.y][sentry.x]) {
      dot(sentry.x, sentry.y, Math.max(3, cell * 0.28), '#b9a7ff', true);
    }
  }
  // Exit: always marked with a glowing diamond.
  const ex = ox + (maze.exit.x + 0.5) * cell;
  const ey = oy + (maze.exit.y + 0.5) * cell;
  const er = Math.max(4.5, cell * 0.38);
  ctx.save();
  ctx.shadowColor = TEAL;
  ctx.shadowBlur = big ? 16 : 10;
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.moveTo(ex, ey - er); ctx.lineTo(ex + er * 0.75, ey);
  ctx.lineTo(ex, ey + er); ctx.lineTo(ex - er * 0.75, ey);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (big) {
    text(ctx, 'EXIT', ex, ey - er - 11, { size: 13, color: TEAL, align: 'center', weight: 800 });
  }
  // Keeper: gold dot with a pulsing ring.
  const px = ox + (state.player.px + 0.5) * cell;
  const py = oy + (state.player.py + 0.5) * cell;
  ctx.strokeStyle = 'rgba(255, 217, 138, 0.8)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(5, cell * 0.42) + Math.sin(state.animTime * 3.4) * 1.6, 0, Math.PI * 2);
  ctx.stroke();
  dot(state.player.x, state.player.y, Math.max(3.4, cell * 0.3), '#ffd98a', true);
  if (big) {
    text(ctx, 'YOU', px, py - Math.max(12, cell * 0.62), {
      size: 13, color: '#ffd98a', align: 'center', weight: 800,
    });
  }
}

function wrapText(ctx, str, x, y, maxWidth, lineHeight, size, color) {
  ctx.font = `400 ${size}px ${SANS}`;
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, ly, { size, color });
      line = word;
      ly += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) text(ctx, line, x, ly, { size, color });
}

function drawToast(ctx, state) {
  const remaining = state.toast.until - state.animTime;
  if (!state.toast.text || remaining <= 0) return;
  const alpha = Math.min(1, remaining / 0.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `600 17px ${SANS}`;
  const w = ctx.measureText(state.toast.text).width + 44;
  const x = (MAZE_AREA.x + MAZE_AREA.w / 2) - w / 2;
  const y = 724;
  roundRect(ctx, x, y, w, 40, 20);
  ctx.fillStyle = 'rgba(8, 22, 32, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 201, 60, 0.6)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, state.toast.text, x + w / 2, y + 21, { size: 17, align: 'center', weight: 600 });
  ctx.restore();
}

// ------------------------------------------------------------------ screens

function drawTitle(ctx, state) {
  const t = state.animTime;
  // A great lantern glow behind the title.
  const glow = ctx.createRadialGradient(640, 300, 10, 640, 300, 520);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.34)');
  glow.addColorStop(0.5, 'rgba(255, 170, 70, 0.1)');
  glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(80, 0, 1120, 700);

  // Temple arches silhouetted at the sides.
  ctx.fillStyle = 'rgba(10, 28, 40, 0.9)';
  for (const sideX of [60, 1080]) {
    ctx.fillRect(sideX, 180, 34, 520);
    ctx.fillRect(sideX + 106, 180, 34, 520);
    ctx.beginPath();
    ctx.arc(sideX + 70, 180, 70, Math.PI, 0);
    ctx.lineTo(sideX + 140, 240);
    ctx.lineTo(sideX, 240);
    ctx.closePath();
    ctx.fill();
  }
  // Waterline at the bottom.
  const waterGrad = ctx.createLinearGradient(0, 690, 0, 800);
  waterGrad.addColorStop(0, 'rgba(38, 130, 170, 0.4)');
  waterGrad.addColorStop(1, 'rgba(13, 62, 92, 0.75)');
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.moveTo(0, 800);
  for (let x = 0; x <= VIEW.w; x += 16) {
    ctx.lineTo(x, 700 + Math.sin(t * 2.2 + x * 0.02) * 4);
  }
  ctx.lineTo(VIEW.w, 800);
  ctx.closePath();
  ctx.fill();

  drawLanternIcon(ctx, 640, 128, 74);

  ctx.save();
  ctx.shadowColor = 'rgba(255, 180, 70, 0.45)';
  ctx.shadowBlur = 26;
  const titleGrad = ctx.createLinearGradient(0, 168, 0, 248);
  titleGrad.addColorStop(0, '#fff3c4');
  titleGrad.addColorStop(0.55, '#ffc93c');
  titleGrad.addColorStop(1, '#e08a1d');
  ctx.font = `700 88px ${SERIF}`;
  ctx.fillStyle = titleGrad;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  try { ctx.letterSpacing = '6px'; } catch { /* older canvas: no spacing */ }
  ctx.fillText('LANTERNFALL', 640, 212);
  try { ctx.letterSpacing = '0px'; } catch { /* ignore */ }
  ctx.restore();

  text(ctx, 'Carry your lantern through the drowning temple. Escape before the water rises.',
    640, 272, { size: 19, color: DIM, align: 'center', font: SERIF });

  button(ctx, state, 'start', 490, 308, 300, 62, '▶  Start the descent', { primary: true, size: 21 });

  // Level select chips with locks and best times.
  label(ctx, 'CHOOSE A DEPTH', 640, 404, 'center');
  LEVELS.forEach((level, i) => {
    const cx = 640 + (i - 2) * 118;
    const unlocked = i < state.progress.unlocked;
    const hovered = Math.abs(state.hover.x - cx) < 46 && Math.abs(state.hover.y - 452) < 40;
    roundRect(ctx, cx - 46, 420, 92, 64, 12);
    ctx.fillStyle = unlocked ? (hovered ? '#1d3d50' : '#142c3c') : 'rgba(12, 26, 38, 0.6)';
    ctx.fill();
    ctx.strokeStyle = unlocked ? 'rgba(255,201,60,0.65)' : PANEL_EDGE;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (unlocked) {
      text(ctx, String(i + 1), cx, 446, { size: 30, font: SERIF, weight: 700, align: 'center', color: '#ffe9b8' });
      const best = state.progress.bestTimes[i];
      text(ctx, best !== undefined ? `best ${formatTime(best)}` : 'not escaped', cx, 470,
        { size: 11.5, color: DIM, align: 'center' });
      state.buttons.push({ id: `level-${i}`, x: cx - 46, y: 420, w: 92, h: 64 });
    } else {
      drawPadlock(ctx, cx, 452, 26);
    }
  });

  // How to play, three short columns.
  const columns = [
    ['Move', 'Arrow keys / WASD, or click a lit cell to walk there.'],
    ['Find the way out', 'Grab brass keys, dodge spike traps and sentry spirits.'],
    ['Beat the water', 'Every level is timed. The map fills as you explore.'],
  ];
  columns.forEach(([title, body], i) => {
    const x = 300 + i * 340;
    text(ctx, title, x, 536, { size: 18, font: SERIF, weight: 700, align: 'center', color: TEAL });
    wrapTextCentered(ctx, body, x, 564, 300, 20, 14.5, DIM);
  });

  if (state.progress.bestScore > 0) {
    text(ctx, `Best score: ${state.progress.bestScore.toLocaleString('en-US')}`,
      640, 646, { size: 16, color: GOLD, align: 'center', weight: 700 });
  }
  button(ctx, state, 'mute', 1130, 24, 126, 38,
    state.progress.muted ? 'Sound: Off' : 'Sound: On', { size: 14 });
}

function wrapTextCentered(ctx, str, cx, y, maxWidth, lineHeight, size, color) {
  ctx.font = `400 ${size}px ${SANS}`;
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, cx, ly, { size, color, align: 'center' });
      line = word;
      ly += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) text(ctx, line, cx, ly, { size, color, align: 'center' });
}

function drawPadlock(ctx, cx, cy, size) {
  ctx.fillStyle = '#42566a';
  roundRect(ctx, cx - size * 0.42, cy - size * 0.05, size * 0.84, size * 0.72, 4);
  ctx.fill();
  ctx.strokeStyle = '#5d7488';
  ctx.lineWidth = size * 0.14;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.08, size * 0.3, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = '#0a1a26';
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.24, size * 0.11, 0, Math.PI * 2);
  ctx.fill();
}

function drawMapOverlay(ctx, state) {
  ctx.fillStyle = 'rgba(3, 10, 16, 0.72)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const px = 230;
  const py = 96;
  const pw = 820;
  const ph = 608;
  panel(ctx, px, py, pw, ph, 16);
  text(ctx, `TEMPLE MAP`, px + 32, py + 40, { size: 28, font: SERIF, weight: 700, color: '#ffe9b8' });
  text(ctx, `Level ${state.levelIndex + 1} · ${state.level.name}`, px + pw - 148, py + 40,
    { size: 17, color: DIM, align: 'right' });
  drawMinimap(ctx, state, px + 40, py + 72, pw - 80, ph - 168, true);
  // Legend row.
  const items = [['exit', 'Exit'], ['key', 'Key'], ['gem', 'Treasure'], ['sentry', 'Sentry']];
  items.forEach(([kind, name], i) => {
    const x = px + 120 + i * 170;
    drawLegendIcon(ctx, kind, x, py + ph - 58);
    text(ctx, name, x + 24, py + ph - 58, { size: 15 });
  });
  text(ctx, 'The map fills in as your lantern explores. Press M or click Close to return.',
    px + pw / 2, py + ph - 24, { size: 13.5, color: DIM, align: 'center' });
  button(ctx, state, 'close-map', px + pw - 132, py + 18, 104, 40, 'Close', { size: 15 });
}

function drawStar(ctx, cx, cy, r, filled) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? r : r * 0.45;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  if (filled) {
    ctx.save();
    ctx.shadowColor = 'rgba(255, 201, 60, 0.8)';
    ctx.shadowBlur = 16;
    const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    grad.addColorStop(0, '#ffe9a0');
    grad.addColorStop(1, '#f0a832');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(93, 116, 136, 0.35)';
    ctx.fill();
  }
  ctx.strokeStyle = filled ? '#fff3c4' : 'rgba(157, 184, 196, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function statRow(ctx, x, y, w, name, value, color = INK) {
  text(ctx, name, x, y, { size: 17, color: DIM });
  text(ctx, value, x + w, y, { size: 20, font: MONO, weight: 700, align: 'right', color });
}

function drawComplete(ctx, state, victory) {
  ctx.fillStyle = 'rgba(3, 10, 16, 0.62)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const result = state.lastResult;
  const pw = 580;
  const ph = victory ? 580 : 600;
  const px = (VIEW.w - pw) / 2;
  const py = (VIEW.h - ph) / 2;
  panel(ctx, px, py, pw, ph, 18);
  ctx.strokeStyle = 'rgba(255, 201, 60, 0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, px, py, pw, ph, 18);
  ctx.stroke();

  drawLanternIcon(ctx, px + pw / 2, py + 58, 46);
  text(ctx, victory ? 'YOU ESCAPED THE TEMPLE!' : 'LEVEL COMPLETE',
    px + pw / 2, py + 118, { size: 36, font: SERIF, weight: 700, align: 'center', color: '#ffe9b8' });
  text(ctx, victory
    ? 'Dawn breaks over the water. The lantern still burns.'
    : `${result.levelName} — the gate sighs shut behind you.`,
  px + pw / 2, py + 150, { size: 16, color: DIM, align: 'center', font: SERIF });

  // Stars for this level.
  for (let i = 0; i < 3; i += 1) {
    drawStar(ctx, px + pw / 2 + (i - 1) * 84, py + 204, i === 1 ? 36 : 29, i < result.stars);
  }

  const sx = px + 84;
  const sw = pw - 168;
  let sy = py + 262;
  if (victory) {
    statRow(ctx, sx, sy, sw, 'Total time', formatTime(state.run.time)); sy += 38;
    statRow(ctx, sx, sy, sw, 'Total steps', String(state.run.steps)); sy += 38;
    statRow(ctx, sx, sy, sw, 'Treasures found', String(state.run.treasures)); sy += 38;
    statRow(ctx, sx, sy, sw, 'Final score', state.run.score.toLocaleString('en-US'), GOLD); sy += 44;
  } else {
    statRow(ctx, sx, sy, sw, 'Time', `${formatTime(result.time)}${result.isBest ? '  ★ best' : ''}`); sy += 38;
    statRow(ctx, sx, sy, sw, 'Steps', String(result.steps)); sy += 38;
    statRow(ctx, sx, sy, sw, 'Treasures', `${result.treasures}/${result.treasuresTotal}`); sy += 38;
    statRow(ctx, sx, sy, sw, 'Time bonus', `+${result.timeBonus}`); sy += 38;
    statRow(ctx, sx, sy, sw, 'Level score', result.score.toLocaleString('en-US'), GOLD); sy += 44;
  }

  if (victory) {
    button(ctx, state, 'play-again', px + pw / 2 - 150, sy, 300, 56, 'Play again', { primary: true, size: 19 });
    button(ctx, state, 'menu', px + pw / 2 - 110, sy + 68, 220, 46, 'Title screen', { size: 16 });
  } else {
    button(ctx, state, 'next', px + pw / 2 - 150, sy, 300, 56,
      `Next: ${LEVELS[state.levelIndex + 1].name}`, { primary: true, size: 18 });
    button(ctx, state, 'replay', px + 84, sy + 68, 196, 46, 'Replay level', { size: 15 });
    button(ctx, state, 'menu', px + pw - 280, sy + 68, 196, 46, 'Title screen', { size: 15 });
  }
}

function drawFail(ctx, state) {
  ctx.fillStyle = 'rgba(4, 16, 28, 0.7)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const pw = 560;
  const ph = 400;
  const px = (VIEW.w - pw) / 2;
  const py = (VIEW.h - ph) / 2;
  panel(ctx, px, py, pw, ph, 18);
  text(ctx, 'THE WATER ROSE TOO HIGH', px + pw / 2, py + 84,
    { size: 34, font: SERIF, weight: 700, align: 'center', color: '#a8dcf0' });
  text(ctx, 'The temple slips beneath the flood — but the lantern can be lit again.',
    px + pw / 2, py + 126, { size: 16, color: DIM, align: 'center', font: SERIF });
  statRow(ctx, px + 84, py + 186, pw - 168, 'Time survived', formatTime(state.elapsed));
  statRow(ctx, px + 84, py + 224, pw - 168, 'Steps taken', String(state.steps));
  button(ctx, state, 'retry', px + pw / 2 - 150, py + 262, 300, 56, 'Try this level again',
    { primary: true, size: 18 });
  button(ctx, state, 'menu', px + pw / 2 - 110, py + 330, 220, 46, 'Title screen', { size: 16 });
}

function drawPaused(ctx, state) {
  ctx.fillStyle = 'rgba(3, 10, 16, 0.62)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const pw = 420;
  const ph = 380;
  const px = (VIEW.w - pw) / 2;
  const py = (VIEW.h - ph) / 2;
  panel(ctx, px, py, pw, ph, 18);
  drawLanternIcon(ctx, px + pw / 2, py + 62, 42);
  text(ctx, 'PAUSED', px + pw / 2, py + 122,
    { size: 36, font: SERIF, weight: 700, align: 'center', color: '#ffe9b8' });
  text(ctx, 'The water waits. For now.', px + pw / 2, py + 154,
    { size: 15, color: DIM, align: 'center', font: SERIF });
  button(ctx, state, 'resume', px + 60, py + 186, pw - 120, 52, 'Resume', { primary: true, size: 18 });
  button(ctx, state, 'restart', px + 60, py + 250, pw - 120, 46, 'Restart level', { size: 16 });
  button(ctx, state, 'menu', px + 60, py + 308, pw - 120, 46, 'Title screen', { size: 16 });
}
