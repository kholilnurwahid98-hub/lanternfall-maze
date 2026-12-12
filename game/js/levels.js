// The five depths of the sunken temple. Each level is a procedurally generated
// maze (seeded, so its layout is stable), bigger and more dangerous than the
// last: more keys to find, more spike traps, and sentry spirits from level 3.
// `waterSeconds` is the rising-water limit — generous, but the bar keeps moving.

export const LEVELS = [
  {
    name: 'The Sunken Steps',
    cols: 13, rows: 9, seed: 1207,
    keys: 0, treasures: 2, traps: 0, sentries: 0,
    waterSeconds: 100, braid: 0.16,
    intro: 'The gate is open. Follow your lantern light to the glowing exit.',
  },
  {
    name: 'Hall of Echoes',
    cols: 15, rows: 11, seed: 2311,
    keys: 1, treasures: 3, traps: 3, sentries: 0,
    waterSeconds: 140, braid: 0.14,
    intro: 'The gate is locked. Find the brass key first.',
  },
  {
    name: 'The Flooded Archive',
    cols: 17, rows: 11, seed: 3407,
    keys: 1, treasures: 4, traps: 5, sentries: 1,
    waterSeconds: 170, braid: 0.13,
    intro: 'A sentry spirit patrols these shelves. Do not let it touch you.',
  },
  {
    name: 'Shrine of Currents',
    cols: 19, rows: 13, seed: 4513,
    keys: 2, treasures: 5, traps: 7, sentries: 2,
    waterSeconds: 210, braid: 0.12,
    intro: 'Two keys, two sentries, and the water is rising faster.',
  },
  {
    name: 'Heart of the Deep',
    cols: 21, rows: 13, seed: 5623,
    keys: 2, treasures: 6, traps: 9, sentries: 3,
    waterSeconds: 240, braid: 0.11,
    intro: 'The last gate. Escape before the temple drowns.',
  },
];

/** Score values for pickups, penalties and finishing a level. */
export const SCORE = {
  treasure: 150,
  key: 50,
  levelClear: 500,
  perSecondLeft: 5,
  trapPenalty: 25,
  caughtPenalty: 50,
};

/** Time penalties in seconds: traps and sentries cost time, never a life. */
export const PENALTY_SECONDS = { trap: 5, caught: 10 };
