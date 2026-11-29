// The scenes behind ?shot=start|play|flip|end&seed=N. Each one builds the real world from the
// seed and sets a situation through the game's own state and world edits. main.js then paints
// the result and raises window.__shotReady, so every screenshot is a real render of the game.
import { BLOOM, CINDER, EMPTY, GRID, SLATE } from './config.js';
import { LOST, PLAYING, TITLE, gaze } from './game.js';

const MID = GRID.mid;
const SURFACE = GRID.floor;

/** Clear loose scenery out of the camera's way, so a staged shot is not a wall of cinder. */
function clearLoft(world, cx, cy, cz, radius) {
  const span = Math.ceil(radius);
  for (let dx = -span; dx <= span; dx += 1) {
    for (let dy = -span; dy <= span; dy += 1) {
      for (let dz = -span; dz <= span; dz += 1) {
        if (Math.hypot(dx, dy, dz) > radius) continue;
        const id = world.get(cx + dx, cy + dy, cz + dz);
        if (id === CINDER || id === BLOOM) world.put(cx + dx, cy + dy, cz + dz, EMPTY);
      }
    }
  }
}

/** Stand the body on whichever island gravity calls the floor, at a column. */
function stand(game, x, z, down) {
  const { world, player } = game;
  const feet = down > 0 ? world.landingBelow(x, z) : world.landingAbove(x, z);
  // Hanging from a ceiling the feet sit just below it; standing on a floor, just above it.
  const y = feet > 0 ? feet + (down > 0 ? 0.02 : -0.02) : SURFACE + 3;
  player.spawn({ x: x + 0.5, y, z: z + 0.5 }, down);
  game.run.down = down;
  player.state.down = down;
}

/** Point the camera at a world position, and put the aim highlight there. */
function face(game, x, y, z) {
  const eye = game.player.eye();
  const dx = x - eye.x;
  const dy = y - eye.y;
  const dz = z - eye.z;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  game.camera.yaw = yaw;
  game.camera.pitch = pitch;
  game.run.aim = game.world.raycast(eye, gaze(yaw, pitch));
}

/**
 * The title screen, with the sky already turned over: the warm band is overhead, the cold one
 * below, and a handful of cinder is drifting the wrong way between the two islands. This is
 * the cover: name, the twist, and both islands in one frame.
 */
function coverScene(game) {
  const { world, run } = game;
  game.reset();
  run.mode = TITLE;
  run.down = -1;
  run.flips = 1;
  run.bannerLeft = 0;
  run.flipFlash = 0;

  // Cinder caught mid-fall, rising from the near island toward the far one.
  const drift = [
    [-6, 25, -7], [-3, 29, -9], [0, 33, -6], [2, 36, -8], [5, 31, -5],
    [-1, 39, -4], [-8, 34, -3], [3, 27, -10], [7, 38, -7], [-4, 42, -2],
    [-11, 30, -8], [9, 33, -4],
  ];
  for (const [dx, y, dz] of drift) {
    const x = MID + dx;
    const z = MID + dz;
    if (world.get(x, y, z) === EMPTY) world.put(x, y, z, CINDER);
  }
}

/** The shrine terrace from just off it: a walkway, a fresh pit, cinder and lamps. */
function shrineScene(game) {
  const { world, player, run } = game;
  game.reset();
  run.mode = PLAYING;

  // Stand east of the shrine, off the terrace, looking up the steps at the plinth.
  const x = MID + 10;
  const z = MID;
  const floor = world.groundTop(x, z);
  const plaza = world.groundTop(MID, MID);

  // A slate step built underfoot, lifting the view just over the terrace rim.
  world.put(x, floor + 1, z, SLATE);
  world.put(x, floor + 2, z, SLATE);
  // A slate ramp in from the east, and cinder stacked where the tide will take it.
  world.put(MID + 5, floor + 1, MID - 3, SLATE);
  world.put(MID + 6, floor + 1, MID - 3, SLATE);
  world.put(MID + 5, floor + 2, MID - 3, SLATE);
  world.put(MID + 6, floor + 1, MID + 4, CINDER);

  // A freshly dug pit in the ground on the way in.
  for (let dx = 0; dx <= 1; dx += 1) {
    for (let dz = 1; dz <= 2; dz += 1) {
      world.dig(MID + 5 + dx, world.groundTop(MID + 5 + dx, MID + dz), MID + dz);
    }
  }

  stand(game, x, z, 1);
  // Keep the sightline clean of whatever loose scenery the seed put in front of the camera.
  clearLoft(world, x, floor, z, 8.5);

  run.carried = 4;
  run.hearts = 2;
  run.flips = 1;
  run.elapsed = 118;
  run.tideLeft = 23;
  run.surges = 1;
  run.charge = 1;
  run.mined = 31;
  run.built = 17;
  run.score = 780;
  run.bonus = 250;
  run.rim = 1;
  run.timed = 1;
  run.sinceFlip = 12;
  run.bag = { [SLATE]: 9, [CINDER]: 5, [BLOOM]: 2 };
  run.note = 'Sunshard 4 of 12 — rim +150, surge charged';
  run.noteLeft = 5;
  run.nearest = world.nearestShard(player.pos);
  run.tip = 'Press <kbd>G</kbd> to turn the tide early — it costs a surge';
  face(game, MID, plaza + 3, MID);
}

/**
 * The tide just turned: the banner is up, the wave is still crossing the gap, and cinder is
 * pouring the wrong way. The far island's underside is the floor now.
 */
function turnedScene(game) {
  const { world, player, run } = game;
  game.reset();
  run.mode = PLAYING;

  const px = MID - 21.5;
  const pz = MID + 1.5;

  // A bite taken out of the near island's rim, and cinder drifting up toward the ceiling.
  for (let i = 0; i < 4; i += 1) {
    world.put(MID - 13 + i, 33 + i, MID - 2 + (i % 3), CINDER);
    world.put(MID - 10 + i, 26 + i * 2, MID + 5 - i, CINDER);
  }
  world.dig(MID - 16, 21, MID - 2);
  world.dig(MID - 15, 21, MID - 1);
  world.put(MID - 16, 24, MID + 6, SLATE);
  world.put(MID - 15, 24, MID + 6, SLATE);

  player.spawn({ x: px, y: 32.6, z: pz }, -1);
  run.down = -1;
  run.carried = 7;
  run.hearts = 2;
  run.flips = 2;
  run.elapsed = 271;
  run.tideLeft = 34;
  run.score = 1430;
  run.bonus = 400;
  run.rim = 2;
  run.timed = 1;
  run.sinceFlip = 0.7;
  run.flipFlash = 0.52;
  run.bannerLeft = 1.35;
  run.flipReason = 'surge';
  run.mined = 64;
  run.built = 21;
  run.bag = { [SLATE]: 13, [CINDER]: 4, [BLOOM]: 3 };
  run.note = '';
  run.noteLeft = 0;
  run.nearest = world.nearestShard(player.pos);
  run.tip = 'Tide-timed: shards pay <b>+100</b> for 4s';

  clearLoft(world, Math.round(px), 34, Math.round(pz), 6);
  face(game, MID, 33, MID);
  player.state.down = -1;
}

/** Lost: fallen away between the islands, both still hanging over the run's last score. */
function voidScene(game) {
  const { player, run } = game;
  game.reset();
  run.mode = LOST;
  run.hearts = 0;
  run.carried = 9;
  run.flips = 3;
  run.falls = 3;
  run.elapsed = 347;
  run.score = 2180;
  run.bonus = 300;
  run.rim = 1;
  run.timed = 2;
  run.hurtFlash = 1;
  // Caught in the gap between the islands, falling, looking across at both.
  player.spawn({ x: MID - 24, y: 28.4, z: MID + 24 }, 1);
  game.camera.yaw = -0.785;
  game.camera.pitch = 0.02;
}

/** Set the game to the named scene; anything unrecognised falls back to the title. */
export function stageShot(name, game) {
  if (name === 'play') shrineScene(game);
  else if (name === 'flip') turnedScene(game);
  else if (name === 'end') voidScene(game);
  else coverScene(game);
  return game;
}
