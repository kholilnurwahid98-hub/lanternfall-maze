// Deterministic randomness for Lanternfall: a seeded PRNG so every level's maze
// is the same on every visit, plus a small integer hash for per-cell decoration.

/** mulberry32: a tiny fast seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random integer in [min, max] inclusive, drawn from `rand`. */
export function randInt(rand, min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

/** Pick one element of `items` using `rand`. */
export function pick(rand, items) {
  return items[Math.floor(rand() * items.length)];
}

/** Shuffle a copy of `items` with `rand` (Fisher-Yates); the input is untouched. */
export function shuffled(rand, items) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Stable 0..1 hash of a cell coordinate and a salt, for decoration that must
 * look identical every frame (floor tile variation, cracks, moss).
 */
export function cellHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
