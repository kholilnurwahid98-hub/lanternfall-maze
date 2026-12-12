// Lanternfall sound: every effect is synthesised with WebAudio — soft stone
// footsteps, splashes, key chimes, a sentry's wail, victory bells and the
// occasional water drip echoing through the temple. No audio files, and
// nothing plays until the player's first interaction unlocks the context.

let ctx = null;
let master = null;
let muted = false;
let stepFlip = false;
let nextDripAt = 0;

/** Create/resume the audio context. Safe to call on every interaction. */
export function unlockAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

function tone({ freq, freqEnd, type = 'sine', dur = 0.15, gain = 0.2, delay = 0 }) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise({ dur = 0.12, gain = 0.15, delay = 0, lowpass = 1200 }) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  source.connect(filter).connect(amp).connect(master);
  source.start(t0);
}

/** Alternating soft footstep on stone. */
export function sfxStep() {
  stepFlip = !stepFlip;
  noise({ dur: 0.07, gain: 0.1, lowpass: stepFlip ? 700 : 560 });
  tone({ freq: stepFlip ? 96 : 84, freqEnd: 60, type: 'sine', dur: 0.08, gain: 0.08 });
}

/** Splash when stepping through a shallow water channel. */
export function sfxSplash() {
  noise({ dur: 0.22, gain: 0.16, lowpass: 2400 });
  tone({ freq: 620, freqEnd: 240, type: 'sine', dur: 0.16, gain: 0.05 });
}

/** Brass key pickup: a bright two-note chime. */
export function sfxKey() {
  tone({ freq: 1318, type: 'triangle', dur: 0.22, gain: 0.18 });
  tone({ freq: 1760, type: 'triangle', dur: 0.3, gain: 0.16, delay: 0.09 });
  noise({ dur: 0.05, gain: 0.05, lowpass: 6000 });
}

/** The exit gate unlocking: iron clunk, then a warm chord. */
export function sfxUnlock() {
  noise({ dur: 0.14, gain: 0.22, lowpass: 900 });
  tone({ freq: 140, freqEnd: 70, type: 'square', dur: 0.18, gain: 0.1 });
  [523, 659, 784].forEach((freq, i) =>
    tone({ freq, type: 'triangle', dur: 0.5, gain: 0.12, delay: 0.12 + i * 0.07 }));
}

/** Locked gate rattle when the player arrives without every key. */
export function sfxLocked() {
  noise({ dur: 0.1, gain: 0.16, lowpass: 1500 });
  noise({ dur: 0.1, gain: 0.13, lowpass: 1300, delay: 0.13 });
  tone({ freq: 220, freqEnd: 180, type: 'square', dur: 0.14, gain: 0.06 });
}

/** Treasure sparkle. */
export function sfxTreasure() {
  [1568, 2093, 2637].forEach((freq, i) =>
    tone({ freq, type: 'sine', dur: 0.24, gain: 0.12, delay: i * 0.06 }));
}

/** Spike trap snap. */
export function sfxTrap() {
  noise({ dur: 0.08, gain: 0.24, lowpass: 5000 });
  tone({ freq: 2400, freqEnd: 900, type: 'square', dur: 0.1, gain: 0.07 });
  tone({ freq: 180, freqEnd: 90, type: 'sawtooth', dur: 0.2, gain: 0.1, delay: 0.03 });
}

/** A sentry spirit catches you: a falling ghostly wail. */
export function sfxCaught() {
  tone({ freq: 880, freqEnd: 220, type: 'sine', dur: 0.7, gain: 0.2 });
  tone({ freq: 1320, freqEnd: 330, type: 'sine', dur: 0.7, gain: 0.08 });
  noise({ dur: 0.5, gain: 0.06, lowpass: 800 });
}

/** Level complete: temple bells. */
export function sfxWin() {
  [523, 659, 784, 1047].forEach((freq, i) =>
    tone({ freq, type: 'triangle', dur: 0.7, gain: 0.16, delay: i * 0.13 }));
  tone({ freq: 1568, type: 'sine', dur: 0.9, gain: 0.08, delay: 0.55 });
}

/** The water wins: a low sinking drone. */
export function sfxLose() {
  tone({ freq: 196, freqEnd: 65, type: 'sawtooth', dur: 1.1, gain: 0.12 });
  tone({ freq: 98, freqEnd: 49, type: 'sine', dur: 1.2, gain: 0.18 });
  noise({ dur: 1.0, gain: 0.1, lowpass: 500 });
}

/** UI button click. */
export function sfxClick() {
  tone({ freq: 740, type: 'triangle', dur: 0.07, gain: 0.1 });
}

/**
 * Ambient water drips while playing; call once per frame with the game clock.
 * Schedules a drip every few seconds at a random pitch.
 */
export function ambientDrips(nowSeconds) {
  if (!ctx || muted || nowSeconds < nextDripAt) return;
  nextDripAt = nowSeconds + 2.5 + Math.random() * 4;
  const freq = 900 + Math.random() * 700;
  tone({ freq, freqEnd: freq * 0.45, type: 'sine', dur: 0.18, gain: 0.045 });
}
