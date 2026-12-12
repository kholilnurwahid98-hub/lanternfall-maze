// Lanternfall boot and main loop: canvas sizing for crisp rendering, the
// requestAnimationFrame loop (timer, keeper, sentries, particles), and the
// button/keyboard actions that move between screens.

import { createGame, startRun, startLevel, failLevel, saveProgress, waterFraction } from './state.js';
import { updatePlayer, updateSentries, updateParticles } from './player.js';
import { drawScene, VIEW } from './render.js';
import { initInput } from './input.js';
import { stageShot } from './shots.js';
import { setMuted, sfxLose, ambientDrips } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

const state = createGame();
setMuted(state.progress.muted);

// Screenshot/demo staging: #shot=maze|map|deep|win freezes a staged scene.
const shotMatch = window.location.hash.match(/^#shot=(\w+)/);
if (shotMatch) stageShot(state, shotMatch[1]);

/** Size the backing store for the display's pixel ratio; draw in logical units. */
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = VIEW.w * dpr;
  canvas.height = VIEW.h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const actions = {
  start: () => startRun(state, 0),
  level: (index) => startRun(state, index),
  next: () => startLevel(state, state.levelIndex + 1),
  replay: () => {
    // Undo the just-finished level's contribution before replaying it.
    if (state.lastResult && state.lastResult.levelIndex === state.levelIndex) {
      state.run.score -= state.lastResult.score;
      state.run.time -= state.lastResult.time;
      state.run.steps -= state.lastResult.steps;
      state.run.treasures -= state.lastResult.treasures;
      state.lastResult = null;
    }
    startLevel(state, state.levelIndex);
  },
  retry: () => startLevel(state, state.levelIndex),
  restart: () => startLevel(state, state.levelIndex),
  'play-again': () => startRun(state, 0),
  menu: () => {
    state.screen = 'title';
    state.mapOpen = false;
    state.heldDir = null;
  },
  resume: () => { state.screen = 'playing'; },
  map: () => { state.mapOpen = !state.mapOpen; },
  'close-map': () => { state.mapOpen = false; },
  mute: () => {
    state.progress.muted = !state.progress.muted;
    setMuted(state.progress.muted);
    saveProgress(state.progress);
  },
  pauseToggle: () => {
    if (state.mapOpen) state.mapOpen = false;
    else if (state.screen === 'playing') state.screen = 'paused';
    else if (state.screen === 'paused') state.screen = 'playing';
  },
};
initInput(state, canvas, actions);

let lastScreen = '';
function announceScreen() {
  if (state.screen === lastScreen) return;
  lastScreen = state.screen;
  const messages = {
    title: 'Lanternfall title screen. Press Enter to start.',
    playing: `Level ${state.levelIndex + 1}: ${state.level.name}. ${state.level.intro}`,
    complete: 'Level complete.',
    victory: 'You escaped the temple.',
    fail: 'The water rose too high. Press Enter to retry.',
    paused: 'Paused.',
  };
  statusLine.textContent = messages[state.screen] || '';
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;

  if (!state.shotMode) {
    state.animTime += dt;
    if (state.screen === 'playing' && !state.mapOpen) {
      state.elapsed += dt;
      updatePlayer(state, dt);
      if (state.screen === 'playing') updateSentries(state, dt);
      ambientDrips(state.animTime);
      if (state.screen === 'playing' && waterFraction(state) >= 1) {
        failLevel(state);
        sfxLose();
      }
    }
    updateParticles(state, dt);
    state.shake = Math.max(0, state.shake - dt * 1.6);
    state.flash = Math.max(0, state.flash - dt * 1.8);
  }

  announceScreen();
  drawScene(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
