// Determinism: a seed in the address bar must rebuild the same sky, so all of the world's
// chance comes from this generator, and every per-block shade from a coordinate hash that
// never drifts between sessions.

/**
 * A small fast generator (mulberry32) behind a tidy interface. Each call advances the state;
 * fork() gives a separate stream so adding a draw in one builder cannot reshuffle another.
 */
export function createRng(seed) {
  let state = seed >>> 0;

  const draw = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    draw,
    // A real number in [low, high).
    between: (low, high) => low + draw() * (high - low),
    // A whole number from low to high, both ends included.
    int: (low, high) => low + Math.floor(draw() * (high - low + 1)),
    pick: (list) => list[Math.floor(draw() * list.length)],
    chance: (p) => draw() < p,
    fork: () => createRng(Math.floor(draw() * 0x7fffffff)),
  };
}

/** The same 0..1 value for the same cell, every time: block shades never flicker. */
export function hashCell(x, y, z, salt = 0) {
  let h = Math.imul((x | 0) ^ 0x1f123bb5, 0x27d4eb2d);
  h = Math.imul(h ^ ((y | 0) + 0x2545f491), 0x165667b1);
  h = Math.imul(h ^ ((z | 0) - 0x61c88647), 0x85ebca6b);
  h ^= Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/**
 * A 256×256 lattice of values with smooth edges, wrapped at the border. Coastlines, the roll
 * of the island tops and the thickness of the hanging slab are each sampled from one of these.
 */
export function createNoise(rng) {
  const span = 256;
  const wrap = span - 1;
  const values = new Float32Array(span * span);
  for (let i = 0; i < values.length; i += 1) values[i] = rng.draw();
  const at = (ix, iz) => values[((iz & wrap) << 8) + (ix & wrap)];

  return (x, z) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fz = smooth(z - iz);
    const a = at(ix, iz);
    const b = at(ix + 1, iz);
    const c = at(ix, iz + 1);
    const d = at(ix + 1, iz + 1);
    const north = a + (b - a) * fx;
    const south = c + (d - c) * fx;
    return north + (south - north) * fz;
  };
}

/** Two scales of one noise field: a broad sweep with a finer wobble riding on it. */
export function mixNoise(noise, x, z) {
  return noise(x, z) * 0.72 + noise(x * 2.7 + 31.4, z * 2.7 + 11.9) * 0.28;
}
