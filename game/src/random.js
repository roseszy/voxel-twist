// Determinism: one seeded generator for the world, a value-noise lattice for island shapes, and a
// coordinate hash for per-block shade. Nothing here keeps global state, so the same seed always
// rebuilds exactly the same sky.

/** SplitMix32: a tiny, fast, well-mixed generator returning floats in [0, 1). */
export function seeded(seed) {
  let state = (seed | 0) ^ 0x9e3779b9;

  const next = () => {
    state = (state + 0x9e3779b9) | 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };

  const api = {
    next,
    /** Float in [lo, hi). */
    float: (lo, hi) => lo + next() * (hi - lo),
    /** Integer in [lo, hi], both ends included. */
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
    /** A separate stream drawn from this one, so one subsystem cannot shift another's numbers. */
    split: () => seeded(Math.floor(next() * 0xffffffff)),
  };
  return api;
}

/** Stable 0..1 value for an integer coordinate: same cell, same shade on every rebuild. */
export function cellNoise(x, y, z, salt = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
  h ^= Math.imul(z | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 13), 0x735a2d97);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smoothstep, used when interpolating the noise lattice. */
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * 2D value noise on a 256×256 lattice. Cheap and smooth: enough to give island rims a coastline
 * and the ground a gentle roll.
 */
export function valueNoise(random) {
  const side = 256;
  const mask = side - 1;
  const grid = new Float32Array(side * side);
  for (let i = 0; i < grid.length; i += 1) grid[i] = random.next();

  const sample = (ix, iz) => grid[((iz & mask) << 8) + (ix & mask)];

  return (x, z) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fz = smooth(z - iz);
    const a = sample(ix, iz);
    const b = sample(ix + 1, iz);
    const c = sample(ix, iz + 1);
    const d = sample(ix + 1, iz + 1);
    const upper = a + (b - a) * fx;
    const lower = c + (d - c) * fx;
    return upper + (lower - upper) * fz;
  };
}

/** Two octaves of noise: a broad sweep with a finer wobble riding on top. */
export function roughen(noise, x, z) {
  return noise(x, z) * 0.72 + noise(x * 2.7 + 31.4, z * 2.7 + 11.9) * 0.28;
}
