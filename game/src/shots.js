// The scenes behind ?shot=start|play|flip|end&seed=N. Each one builds the real world from the
// seed, then sets up a situation through the game's own state and world edits. main.js paints the
// result and raises window.__shotReady, so every screenshot is a real render of the real game.
import { BLOOM, CINDER, FIELD, SLATE } from './config.js';
import { LOST, PLAYING, TITLE, viewDirection } from './game.js';

const CENTER = FIELD.center;
const SURFACE = FIELD.groundTop;
const CEILING = FIELD.skyFloor;

/** Put the body on the island gravity treats as the floor, at a column. */
function stand(game, x, z, gravityDown) {
  const { world, player } = game;
  const feet = gravityDown > 0 ? world.landingBelow(x, z) : world.landingAbove(x, z);
  // Hanging from a ceiling, the feet sit just below it; standing on a floor, just above it.
  const y = feet > 0 ? feet + (gravityDown > 0 ? 0.02 : -0.02) : SURFACE + 3;
  player.spawn({ x: x + 0.5, y, z: z + 0.5 }, gravityDown);
  game.run.gravityDown = gravityDown;
  player.state.gravityDown = gravityDown;
}

/** Point the camera at a world position and put the aim highlight there. */
function face(game, x, y, z) {
  const eye = game.player.eye();
  const dx = x - eye.x;
  const dy = y - eye.y;
  const dz = z - eye.z;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  game.camera.yaw = yaw;
  game.camera.pitch = pitch;
  game.run.target = game.world.raycast(eye, viewDirection(yaw, pitch));
}

function titleScene(game) {
  game.reset();
  game.run.mode = TITLE;
}

/** The shrine from just off its terrace, with a walkway, a mine pit and a cinder stack in view. */
function playScene(game) {
  const { world, player, run } = game;
  game.reset();
  run.mode = PLAYING;

  const x = CENTER + 9;
  const z = CENTER + 5;
  // The low island's surface, not the hanging island far overhead.
  const level = world.groundTop(x, z);

  // A slate walkway three blocks long, reaching toward the shrine terrace.
  for (let step = 0; step <= 3; step += 1) {
    world.put(x - step, level, z, SLATE);
    world.put(x - step, level, z + 1, SLATE);
  }
  // A cinder stack waiting for the tide, and a lamp at the walkway's end.
  world.put(x - 2, level + 1, z - 1, CINDER);
  world.put(x - 2, level + 2, z - 1, CINDER);
  world.put(x - 1, level + 1, z - 1, CINDER);
  world.put(x - 3, level + 1, z + 1, BLOOM);
  world.put(x - 4, level + 1, z + 2, BLOOM);

  // A freshly dug pit beside the walkway: the block economy, shown.
  for (let dx = 1; dx <= 2; dx += 1) {
    for (let dz = 0; dz <= 1; dz += 1) {
      world.dig(x + dx, level, z + dz);
      world.dig(x + dx, level - 1, z + dz);
    }
  }
  world.put(x + 2, level + 1, z - 1, CINDER);

  stand(game, x, z, 1);
  run.shardCount = 4;
  run.hearts = 2;
  run.flips = 1;
  run.time = 118;
  run.tide = 23;
  run.surges = 1;
  run.surgeCharge = 1;
  run.mined = 31;
  run.placed = 17;
  run.inventory = { 1: 9, 2: 5, 3: 2 };
  run.message = 'Sunshard 4 of 12';
  run.messageTimer = 5;
  run.nearest = world.nearestShard(player.pos);
  run.hint = 'Press <kbd>G</kbd> to turn the tide early — it costs a surge';
  face(game, CENTER, level + 2, CENTER);
}

/** The hanging island from its own floor: the twist at work, the ground island far below. */
function flipScene(game) {
  const { world, player, run } = game;
  game.reset();
  run.mode = PLAYING;

  const px = CENTER - 5;
  const pz = CENTER + 8;

  // A slate shelf grown out of the ceiling, with lamps at its far end.
  for (let dx = 0; dx <= 4; dx += 1) {
    world.put(px + dx, CEILING - 1, pz + 1, dx === 4 ? BLOOM : SLATE);
  }
  world.put(px + 2, CEILING - 1, pz, BLOOM);
  world.put(px + 1, CEILING - 2, pz + 1, CINDER);
  world.put(px, CEILING - 2, pz + 1, CINDER);
  // Mine a bite out of the ceiling right where the player can see it.
  world.dig(px + 3, CEILING, pz);
  world.dig(px + 4, CEILING, pz);

  stand(game, px, pz, -1);
  run.shardCount = 7;
  run.hearts = 2;
  run.flips = 2;
  run.time = 271;
  run.tide = 12;
  run.flipFlash = 0.3;
  run.mined = 64;
  run.placed = 21;
  run.inventory = { 1: 13, 2: 4, 3: 3 };
  run.message = 'Tide rising';
  run.messageTimer = 4;
  run.nearest = world.nearestShard(player.pos);
  run.hint = 'Upside down: mine the ceiling, and mind the cinder falling upward';
  // Look down the shaft of sky at the shrine and the low island.
  face(game, CENTER - 2, SURFACE + 2, CENTER);
  player.state.gravityDown = -1;
}

/** Lost: out in the void, looking back up at both islands, the run's score on the screen. */
function endScene(game) {
  const { player, run } = game;
  game.reset();
  run.mode = LOST;
  run.hearts = 0;
  run.shardCount = 9;
  run.flips = 3;
  run.falls = 3;
  run.time = 347;
  run.hurtFlash = 1;
  game.tallyScore();
  player.spawn({ x: CENTER + 5.5, y: -16, z: CENTER + 3.5 }, 1);
  game.camera.yaw = 0.42;
  game.camera.pitch = 1.02;
}

/** Set the game to the named scene; anything unrecognised falls back to the title. */
export function stageShot(name, game) {
  if (name === 'play') playScene(game);
  else if (name === 'flip') flipScene(game);
  else if (name === 'end') endScene(game);
  else titleScene(game);
  return game;
}
