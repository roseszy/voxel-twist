// UPHEAVAL — tuning and data.
//
// Everything that decides how the game feels lives here: the four block kinds, the size of the
// voxel field and where its two islands sit, the run's rules, the body's numbers and the dusk
// palette. No module state, no logic: just the numbers the other files read.

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------
// Ids are small on purpose: the world is a Uint8Array and 0 means open air.
export const AIR = 0;
export const SLATE = 1; // the load-bearing stone of both islands
export const CINDER = 2; // loose rubble, pulled whichever way gravity points
export const BLOOM = 3; // a mint crystal lamp
export const SHARD = 4; // a sunshard: what a run is measured in

// `row` is the block's band in the painted texture atlas. `dust` is the colour of the chips that
// fly when it breaks. `loose` blocks obey gravity; `placeable` ones can go back into the world.
export const BLOCKS = {
  [SLATE]: {
    name: 'Slate',
    label: 'SLATE',
    row: 0,
    solid: true,
    loose: false,
    placeable: true,
    dust: [0x8d9aab, 0x6f7d90, 0xb2bfcb],
  },
  [CINDER]: {
    name: 'Cinder',
    label: 'CINDER',
    row: 1,
    solid: true,
    loose: true,
    placeable: true,
    dust: [0xa96c40, 0x7f4b2c, 0xcd8f55],
  },
  [BLOOM]: {
    name: 'Bloom',
    label: 'BLOOM',
    row: 2,
    solid: true,
    loose: false,
    placeable: true,
    dust: [0x94f8d4, 0x54b89e, 0xdafff0],
    glow: 0x8bf5d2,
  },
  [SHARD]: {
    name: 'Sunshard',
    label: 'SHARD',
    row: 3,
    solid: true,
    loose: false,
    placeable: false,
    dust: [0xffcb5e, 0xfff2b6, 0xda9033],
    glow: 0xffc95c,
  },
};

// The three slots at the bottom of the screen, in slot-key order.
export const HOTBAR = [SLATE, CINDER, BLOOM];

// ---------------------------------------------------------------------------
// The field
// ---------------------------------------------------------------------------
// One cube of air big enough to hold both islands and the sky between them.
export const FIELD = {
  size: 72,
  center: 36,
  /** Ordinary walking level of the low island. */
  groundTop: 20,
  /** Underside of the hanging island: its floor once gravity turns over. */
  skyFloor: 44,
};

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------
export const RULES = {
  shardGoal: 12,
  hearts: 3,
  /** Seconds between automatic gravity flips. */
  tideSeconds: 40,
  /** How long before a flip the HUD starts to blink. */
  tideWarning: 6,
  surgeStart: 1,
  surgeMax: 3,
  /** Sunshards needed to charge one more surge. */
  shardsPerSurge: 4,
};

export const SCORING = {
  shard: 100,
  heart: 150,
  /** Seconds after which the clock no longer adds anything. */
  parTime: 900,
  perSecond: 2,
};

// ---------------------------------------------------------------------------
// The body
// ---------------------------------------------------------------------------
export const BODY = {
  halfWidth: 0.3,
  height: 1.75,
  eyeHeight: 1.58,
  walkSpeed: 4.7,
  runSpeed: 6.2,
  groundAccel: 48,
  airAccel: 16,
  airControl: 0.6,
  gravity: 25,
  jumpSpeed: 8.2,
  maxFall: 34,
  reach: 5.5,
  coyoteTime: 0.1,
  /** Tallest ledge the body climbs without jumping. */
  stepHeight: 0.65,
};

// What you land with: enough slate to bridge a gap, enough cinder to watch it fall.
export const START_KIT = { [SLATE]: 16, [CINDER]: 8, [BLOOM]: 0 };

// ---------------------------------------------------------------------------
// Persistence keys
// ---------------------------------------------------------------------------
export const STORAGE = {
  best: 'upheaval.best.v1',
  mute: 'upheaval.muted.v1',
};

// ---------------------------------------------------------------------------
// Look
// ---------------------------------------------------------------------------
// The sky is a dusk seen from underneath: indigo overhead, a rose band at the horizon and a
// cool bounce coming back up off the void.
export const PALETTE = {
  skyTop: 0x0b1030,
  skyMid: 0x33255a,
  skyLow: 0x93566a,
  horizon: 0xd98a72,
  fog: 0x2b2148,
  fogDensity: 0.0055,
  sunLight: 0xffe7c2,
  bounceLight: 0x8a95ff,
  handLight: 0xffd9ab,
  void: 0x070813,
};

// The simulation runs at a fixed tick; rendering is free to run faster.
export const TICK = 1 / 60;
