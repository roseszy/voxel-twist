// UPHEAVAL — one place for every constant the rest of the game reads.
//
// The grid is a single cube of air. Inside it sit the near island (where you start), the far
// island hanging overhead, and the dark between them. This file says what the cells can be, how
// big each island is, what a run is worth, and how the body moves. It holds no logic at all.

// ---------------------------------------------------------------------------
// Cell contents
// ---------------------------------------------------------------------------
export const EMPTY = 0;
export const SLATE = 1;
export const CINDER = 2;
export const BLOOM = 3;
export const SUNSHARD = 4;

// Every block kind describes itself once. `row` is its band in the painted atlas; `loose`
// means gravity drags it; `carry` means it can go into the bag and come out again.
export const BLOCKS = {
  [SLATE]: {
    label: 'Slate',
    code: 'SLATE',
    row: 0,
    solid: true,
    loose: false,
    carry: true,
    grit: [0x8f9cab, 0x707e90, 0xb4c1cd],
  },
  [CINDER]: {
    label: 'Cinder',
    code: 'CINDER',
    row: 1,
    solid: true,
    loose: true,
    carry: true,
    grit: [0xaa6d41, 0x804c2d, 0xce9056],
  },
  [BLOOM]: {
    label: 'Bloom',
    code: 'BLOOM',
    row: 2,
    solid: true,
    loose: false,
    carry: true,
    grit: [0x95f9d5, 0x55b99f, 0xdbfff1],
    shine: 0x8bf5d2,
  },
  [SUNSHARD]: {
    label: 'Sunshard',
    code: 'SHARD',
    row: 3,
    solid: true,
    loose: false,
    carry: false,
    grit: [0xffcc5f, 0xfff3b7, 0xdb9134],
    shine: 0xffc95c,
  },
};

// The three pockets at the bottom of the screen, left to right.
export const POCKETS = [SLATE, CINDER, BLOOM];

// ---------------------------------------------------------------------------
// The world cube
// ---------------------------------------------------------------------------
export const GRID = {
  side: 72,
  mid: 36,
  // Walking height of the near island's terrace.
  floor: 20,
  // The underside of the hanging island: a floor when the sky is upside down.
  roof: 44,
};

// ---------------------------------------------------------------------------
// One run
// ---------------------------------------------------------------------------
export const RUN = {
  shards: 12,
  hearts: 3,
  // Seconds of calm between automatic turns of the tide.
  tide: 40,
  // How long before the turn the HUD starts calling it out.
  warn: 6,
  surges: 1,
  maxSurges: 3,
  // Shards needed before a fourth surge is earned.
  perSurge: 4,
};

export const AWARD = {
  shard: 100,
  heart: 150,
  // The run pays for speed only up to this many seconds.
  par: 900,
  perSecond: 2,
};

// ---------------------------------------------------------------------------
// The body
// ---------------------------------------------------------------------------
export const BODY = {
  radius: 0.3,
  tall: 1.75,
  eye: 1.58,
  walk: 4.7,
  sprint: 6.2,
  accelGround: 48,
  accelAir: 10,
  gravity: 25,
  leap: 8.2,
  maxFall: 34,
  reach: 5.5,
  coyote: 0.1,
  // The tallest lip the body climbs without a jump.
  step: 0.65,
};

// What you start holding: enough slate to bridge, enough cinder to watch it drop.
export const START_BAG = { [SLATE]: 16, [CINDER]: 8, [BLOOM]: 0 };

// ---------------------------------------------------------------------------
// Remembered between visits
// ---------------------------------------------------------------------------
export const STORE = {
  best: 'upheaval.best.v1',
  mute: 'upheaval.muted.v1',
};

// ---------------------------------------------------------------------------
// Light and colour
// ---------------------------------------------------------------------------
// Dusk from below: indigo above, a rose seam on the horizon, and a cold bounce coming up out
// of the void to keep the underside of the hanging island readable.
export const SHADES = {
  zenith: 0x0a0f2b,
  middle: 0x2c2450,
  below: 0x6e4e66,
  seam: 0xc9907c,
  fog: 0x272040,
  fogAmount: 0.0055,
  sun: 0xffe7c2,
  bounce: 0x9aa6ff,
  lamp: 0xffd9ab,
  void: 0x070813,
};

// The rules tick sixty times a second; the picture runs as fast as the screen allows.
export const TICK = 1 / 60;
