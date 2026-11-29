// UPHEAVAL — every constant the rest of the game reads, in one place.
//
// The world is a single cube of air: the near island you start on, the far island hanging
// upside down above it, the void between, and a handful of stepping islets. This file names
// what a cell can hold, how big the two islands are, what a run is worth, how the body moves,
// and the two skies the tide swaps between.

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
    grit: [0xa8b6c6, 0x8292a6, 0xd0dae4],
  },
  [CINDER]: {
    label: 'Cinder',
    code: 'CINDER',
    row: 1,
    solid: true,
    loose: true,
    carry: true,
    grit: [0xc47a44, 0x96552f, 0xe9a368],
  },
  [BLOOM]: {
    label: 'Bloom',
    code: 'BLOOM',
    row: 2,
    solid: true,
    loose: false,
    carry: true,
    grit: [0x9dffe0, 0x4fd6b6, 0xe4fff6],
    shine: 0x8bf5d2,
  },
  [SUNSHARD]: {
    label: 'Sunshard',
    code: 'SHARD',
    row: 3,
    solid: true,
    loose: false,
    carry: false,
    grit: [0xffd873, 0xfff4bd, 0xe79b2e],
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
  // Shards needed to earn another surge.
  perSurge: 4,
  // Seconds after a turn in which a shard still counts as tide-timed.
  timed: 4.5,
};

export const AWARD = {
  shard: 100,
  // A shard found out on the rim or an islet, over the void, pays extra.
  rim: 150,
  // A shard taken while the tide is still turning pays extra.
  timed: 100,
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
  walk: 4.9,
  sprint: 6.6,
  accelGround: 52,
  accelAir: 11,
  gravity: 26,
  leap: 8.4,
  maxFall: 34,
  reach: 5.5,
  coyote: 0.1,
  // The tallest lip the body climbs without a jump.
  step: 0.65,
};

// What you start holding: enough slate to bridge, enough cinder to watch it drop.
export const START_BAG = { [SLATE]: 16, [CINDER]: 10, [BLOOM]: 0 };

// ---------------------------------------------------------------------------
// Remembered between visits
// ---------------------------------------------------------------------------
export const STORE = {
  best: 'upheaval.best.v2',
  mute: 'upheaval.muted.v2',
};

// ---------------------------------------------------------------------------
// Light and colour
// ---------------------------------------------------------------------------
// Two skies, and the tide swaps them. While gravity pulls down the world sits under a warm
// evening: a blue zenith falling to a coral horizon. When the sky turns over the gradient
// turns with it — the cold blue drains to the bottom and the warm band climbs overhead — so a
// single screenshot tells you which way the world is falling.
export const SHADES = {
  down: {
    zenith: 0x2f5ec8,
    middle: 0x7b8fe0,
    horizon: 0xffae5f,
    seam: 0xffe6b0,
    fog: 0x9fb2dd,
  },
  up: {
    zenith: 0xff9a63,
    middle: 0xcf78a6,
    horizon: 0x3f66bf,
    seam: 0xffd7c4,
    fog: 0xc195a8,
  },
  sun: 0xfff1d2,
  bounce: 0xb4caff,
  lamp: 0xffe0b8,
  // The wave that rolls through the world at every turn of the tide.
  wave: 0x9ff6ff,
  void: 0x1b2140,
  fogAmount: 0.0042,
  exposure: 1.16,
};

// The rules tick sixty times a second; the picture runs as fast as the screen allows.
export const TICK = 1 / 60;
