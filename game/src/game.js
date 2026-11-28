// A run of UPHEAVAL. This module owns the rules and nothing else: the world, the body, the tide
// clock, the blocks in hand, the shards carried home. Everything that happens is pushed onto an
// event list, so the renderer, the HUD and the audio can react without the rules knowing they exist.
import {
  AIR,
  BLOCKS,
  BODY,
  HOTBAR,
  RULES,
  SCORING,
  SHARD,
  START_KIT,
  TICK,
  FIELD,
} from './config.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';

export const TITLE = 'title';
export const PLAYING = 'play';
export const PAUSED = 'paused';
export const WON = 'won';
export const LOST = 'lost';

const DIG_COOLDOWN = 0.18;
const PLACE_COOLDOWN = 0.15;
const VOID_Y = { low: -14, high: FIELD.size + 18 };

/** Camera forward from yaw and pitch; yaw 0 looks down -Z. */
export function viewDirection(yaw, pitch) {
  const flat = Math.cos(pitch);
  return { x: -Math.sin(yaw) * flat, y: Math.sin(pitch), z: -Math.cos(yaw) * flat };
}

export function createGame(random, seed) {
  const world = createWorld(random);
  const player = createPlayer(world);
  const events = [];
  const camera = { yaw: 0, pitch: -0.08 };

  const run = {};

  function freshRun() {
    Object.assign(run, {
      mode: TITLE,
      seed,
      time: 0,
      gravityDown: 1,
      tide: RULES.tideSeconds,
      warned: false,
      shardCount: 0,
      hearts: RULES.hearts,
      surges: RULES.surgeStart,
      surgeCharge: 0,
      flips: 0,
      falls: 0,
      slot: 0,
      inventory: { ...START_KIT },
      mined: 0,
      placed: 0,
      message: '',
      messageTimer: 0,
      hint: '',
      score: 0,
      hurtFlash: 0,
      flipFlash: 0,
      digCooldown: 0,
      placeCooldown: 0,
      stepMeter: 0,
      target: null,
      nearest: null,
    });
  }

  function emit(event) {
    events.push(event);
  }

  function say(text, seconds = 2.4) {
    run.message = text;
    run.messageTimer = seconds;
  }

  function reset() {
    world.generate();
    freshRun();
    player.spawn(world.spawnPoint(1), 1);
    run.nearest = world.nearestShard(player.pos);
    camera.yaw = 0;
    camera.pitch = -0.08;
  }

  function begin() {
    reset();
    run.mode = PLAYING;
    say('Gather the twelve sunshards', 3.2);
    emit({ type: 'start' });
  }

  function tallyScore() {
    run.score = Math.floor(
      run.shardCount * SCORING.shard +
      run.hearts * SCORING.heart +
      Math.max(0, SCORING.parTime - run.time) * SCORING.perSecond,
    );
    return run.score;
  }

  /** Turn the sky over. Only gravity changes its mind; the body keeps its momentum. */
  function flip(reason) {
    run.gravityDown *= -1;
    run.tide = RULES.tideSeconds;
    run.warned = false;
    run.flips += 1;
    run.flipFlash = 1;
    player.state.gravityDown = run.gravityDown;
    player.state.grounded = false;
    player.state.coyote = 0;
    player.vel.y = -1.3 * run.gravityDown;
    run.nearest = world.nearestShard(player.pos);
    emit({ type: 'flip', down: run.gravityDown, reason });
    say(reason === 'surge' ? 'You turned the tide yourself' : 'The tide turns!', 2.4);
  }

  /** Mine the cell in the crosshair. */
  function digAt(target) {
    if (!target) return false;
    const id = world.dig(target.x, target.y, target.z);
    if (id === AIR) return false;
    run.mined += 1;
    run.digCooldown = DIG_COOLDOWN;
    emit({ type: 'break', x: target.x, y: target.y, z: target.z, id });

    if (id === SHARD) {
      run.shardCount += 1;
      run.surgeCharge += 1;
      let extra = '';
      if (run.surgeCharge >= RULES.shardsPerSurge && run.surges < RULES.surgeMax) {
        run.surgeCharge = 0;
        run.surges += 1;
        extra = ' — surge charged';
      }
      say(`Sunshard ${run.shardCount} of ${RULES.shardGoal}${extra}`, 2.6);
      emit({ type: 'pickup', x: target.x, y: target.y, z: target.z });
      if (run.shardCount >= RULES.shardGoal) {
        run.mode = WON;
        tallyScore();
        emit({ type: 'win', score: run.score });
      }
    } else if (BLOCKS[id].placeable) {
      run.inventory[id] = (run.inventory[id] ?? 0) + 1;
    }
    run.nearest = world.nearestShard(player.pos);
    return true;
  }

  /** Place the selected block against the face in the crosshair. */
  function placeAt(target) {
    if (!target) return false;
    const id = HOTBAR[run.slot];
    if (!BLOCKS[id].placeable) return false;
    if ((run.inventory[id] ?? 0) <= 0) return false;
    const x = target.x + target.nx;
    const y = target.y + target.ny;
    const z = target.z + target.nz;
    if (!world.inside(x, y, z)) return false;
    if (player.overlapsCell(x, y, z)) return false;
    if (!world.place(x, y, z, id)) return false;
    run.inventory[id] -= 1;
    run.placed += 1;
    emit({ type: 'place', x, y, z, id });
    return true;
  }

  /** Lose a heart, and either reappear on the surviving island or end the run. */
  function hurt(reason) {
    run.hearts -= 1;
    run.falls += 1;
    run.hurtFlash = 1;
    emit({ type: 'hurt', reason, hearts: run.hearts });
    if (run.hearts <= 0) {
      run.mode = LOST;
      tallyScore();
      emit({ type: 'lose', score: run.score });
      return;
    }
    player.respawn(run.gravityDown);
    run.nearest = world.nearestShard(player.pos);
    say('The void takes a heart', 2.4);
  }

  /** The single line of advice under the crosshair. */
  function contextHint() {
    if (run.time < 7) {
      return '<kbd>LMB</kbd> mine &nbsp; <kbd>RMB</kbd> build &nbsp; <kbd>Space</kbd> jump &nbsp; <kbd>G</kbd> turn the tide';
    }
    if (run.shardCount === 0) return 'The amber shard on the shrine plinth is the first one';
    if (run.tide <= RULES.tideWarning) {
      return run.gravityDown > 0
        ? 'The tide is turning — soon you fall <b>up</b>'
        : 'The tide is turning — soon you fall <b>down</b>';
    }
    if (run.gravityDown < 0) return 'Upside down: mine the ceiling, and mind the cinder falling upward';
    if (run.surges > 0) return 'Press <kbd>G</kbd> to turn the tide early — it costs a surge';
    return '';
  }

  /**
   * One fixed simulation step. `controls` comes from the input layer in play, and from shots.js
   * when a screenshot scene is being staged — so a staged frame is still the real game.
   */
  function step(dt, controls = {}) {
    if (run.mode !== PLAYING) {
      run.hurtFlash = Math.max(0, run.hurtFlash - dt * 2);
      run.flipFlash = Math.max(0, run.flipFlash - dt * 1.2);
      return;
    }

    run.time += dt;
    run.hurtFlash = Math.max(0, run.hurtFlash - dt * 2);
    run.flipFlash = Math.max(0, run.flipFlash - dt * 1.2);
    run.digCooldown = Math.max(0, run.digCooldown - dt);
    run.placeCooldown = Math.max(0, run.placeCooldown - dt);
    if (run.messageTimer > 0) run.messageTimer = Math.max(0, run.messageTimer - dt);

    // The tide. It warns, then turns on its own; a surge turns it now.
    run.tide -= dt;
    if (!run.warned && run.tide <= RULES.tideWarning) {
      run.warned = true;
      emit({ type: 'warn', seconds: Math.ceil(run.tide) });
      say('The tide is turning…', 2);
    }
    if (run.tide <= 0) flip('tide');
    if (controls.flip && run.surges > 0) {
      run.surges -= 1;
      flip('surge');
    }

    // Walking: rotate the stick by the camera's yaw.
    const yaw = controls.yaw ?? 0;
    const forward = controls.forward ?? 0;
    const strafe = controls.strafe ?? 0;
    let wishX = -Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    let wishZ = -Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
    const length = Math.hypot(wishX, wishZ);
    if (length > 1) {
      wishX /= length;
      wishZ /= length;
    }

    const fallSpeed = player.vel.y;
    player.update(dt, { x: wishX, z: wishZ }, Boolean(controls.jump), Boolean(controls.sprint));

    if (player.state.grounded) {
      if (Math.abs(fallSpeed) > 6) emit({ type: 'land', speed: Math.abs(fallSpeed) });
      run.stepMeter += Math.hypot(player.vel.x, player.vel.z) * dt;
      if (run.stepMeter > 2.2) {
        run.stepMeter = 0;
        emit({ type: 'step' });
      }
    }

    // Aim, then act. Cooldowns make holding the buttons feel like work, not a machine gun.
    const pitch = controls.pitch ?? 0;
    const aim = controls.look ?? viewDirection(yaw, pitch);
    run.target = world.raycast(player.eye(), aim, BODY.reach);
    const wantsDig = controls.dig || controls.digHeld;
    const wantsPlace = controls.place || controls.placeHeld;
    if (wantsDig && run.digCooldown <= 0) digAt(run.target);
    if (wantsPlace && run.placeCooldown <= 0 && placeAt(run.target)) {
      run.placeCooldown = PLACE_COOLDOWN;
      run.digCooldown = Math.max(run.digCooldown, 0.07);
    }

    // Anything loose that gravity now has a grip on starts to move.
    for (const move of world.updateLoose(dt, run.gravityDown)) emit({ type: 'crumble', ...move });

    // Off the world in either direction: the void takes a heart.
    if (player.pos.y < VOID_Y.low || player.pos.y > VOID_Y.high) hurt('void');

    if (controls.slot >= 0 && controls.slot < HOTBAR.length) run.slot = controls.slot;
    run.nearest = world.nearestShard(player.pos);
    run.hint = contextHint();
    camera.yaw = yaw;
    camera.pitch = pitch;
  }

  /** Run the simulation for a while under one set of held controls (used by screenshot staging). */
  function advance(seconds, controls) {
    const steps = Math.round(seconds / TICK);
    for (let i = 0; i < steps; i += 1) step(TICK, controls);
  }

  reset();

  return {
    world,
    player,
    run,
    camera,
    events,
    reset,
    begin,
    step,
    advance,
    flip,
    hurt,
    digAt,
    placeAt,
    tallyScore,
    viewDirection,
    targetBlock: () => (run.target ? BLOCKS[run.target.id] : null),
    drainEvents: () => events.splice(0, events.length),
  };
}
