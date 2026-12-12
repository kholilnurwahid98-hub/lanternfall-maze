// Lanternfall input: keyboard (arrows/WASD to move, M map, R restart, Esc
// pause), mouse (click buttons, click a lit cell to walk there) and touch
// (tap to walk, swipe to step). Button hit rectangles come from render.js;
// actions are dispatched to main.js by id.

import { VIEW, cellAtPixel } from './render.js';
import { walkTo, tryStep } from './player.js';
import { unlockAudio, sfxClick } from './audio.js';

const KEY_DIRS = {
  ArrowUp: 'n', KeyW: 'n',
  ArrowRight: 'e', KeyD: 'e',
  ArrowDown: 's', KeyS: 's',
  ArrowLeft: 'w', KeyA: 'w',
};

export function initInput(state, canvas, actions) {
  const heldStack = [];
  let touchStart = null;

  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * VIEW.w,
      y: ((event.clientY - rect.top) / rect.height) * VIEW.h,
    };
  };

  const dispatch = (id) => {
    unlockAudio();
    if (id.startsWith('level-')) {
      sfxClick();
      actions.level(Number(id.slice('level-'.length)));
    } else if (actions[id]) {
      if (id !== 'mute') sfxClick();
      actions[id]();
    }
  };

  canvas.addEventListener('pointermove', (event) => {
    const point = toCanvas(event);
    state.hover = point;
    state.hoverCell = state.screen === 'playing' ? cellAtPixel(state, point.x, point.y) : null;
  });

  canvas.addEventListener('pointerdown', (event) => {
    unlockAudio();
    const point = toCanvas(event);
    state.hover = point;
    touchStart = { ...point, time: performance.now() };
    // Topmost button wins: later registrations were drawn on top.
    for (let i = state.buttons.length - 1; i >= 0; i -= 1) {
      const b = state.buttons[i];
      if (point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h) {
        dispatch(b.id);
        touchStart = null;
        return;
      }
    }
    if (state.screen === 'playing' && !state.mapOpen) {
      const cell = cellAtPixel(state, point.x, point.y);
      if (cell) walkTo(state, cell.x, cell.y);
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    if (!touchStart || state.screen !== 'playing' || state.mapOpen) {
      touchStart = null;
      return;
    }
    const point = toCanvas(event);
    const dx = point.x - touchStart.x;
    const dy = point.y - touchStart.y;
    if (Math.hypot(dx, dy) > 42) {
      // A swipe steps one cell in the swipe direction.
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n');
      state.player.path = [];
      tryStep(state, dir);
    }
    touchStart = null;
  });

  window.addEventListener('keydown', (event) => {
    unlockAudio();
    const dir = KEY_DIRS[event.code];
    if (dir) {
      event.preventDefault();
      if (!heldStack.includes(dir)) heldStack.push(dir);
      state.heldDir = heldStack[heldStack.length - 1];
      state.player.path = [];
      return;
    }
    switch (event.code) {
      case 'KeyM':
        if (state.screen === 'playing') actions.map();
        break;
      case 'KeyR':
        if (state.screen === 'playing' || state.screen === 'paused' || state.screen === 'fail') {
          actions.restart();
        }
        break;
      case 'Escape':
      case 'KeyP':
        actions.pauseToggle();
        break;
      case 'Enter':
      case 'Space':
        event.preventDefault();
        if (state.screen === 'title') dispatch('start');
        else if (state.screen === 'complete') dispatch('next');
        else if (state.screen === 'victory') dispatch('play-again');
        else if (state.screen === 'fail') dispatch('retry');
        else if (state.screen === 'paused') dispatch('resume');
        break;
      case 'KeyN':
        if (state.screen === 'complete') dispatch('next');
        break;
      default:
        break;
    }
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRS[event.code];
    if (!dir) return;
    const index = heldStack.indexOf(dir);
    if (index !== -1) heldStack.splice(index, 1);
    state.heldDir = heldStack.length > 0 ? heldStack[heldStack.length - 1] : null;
  });

  window.addEventListener('blur', () => {
    heldStack.length = 0;
    state.heldDir = null;
  });
}
