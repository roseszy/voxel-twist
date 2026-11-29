// A run of UPHEAVAL. This module owns the rules and nothing else: the tide clock, the pockets of
// blocks, the shards carried home, the hearts given to the void, and the bonuses that make the
// last seconds before a turn worth risking. Everything that happens is pushed onto an event list,
// so the renderer, the HUD and the audio can react without the rules knowing that they exist.
import {
  AWARD,
  BODY,
  BLOCKS,
  EMPTY,
  GRID,
  POCKETS,
  RUN,
  START_BAG,
  SUNSHARD,
  TICK,
} from './config.js';
import { createPlayer } from './player.js';
import { createWorld } from './world.js';

export const TITLE = 'title';
export const PLAYING = 'play';
export const PAUSED = 'paused';
export const WON = 'won';
export const LOST = 'lost';

const DIG_PAUSE = 0.18;
const BUILD_PAUSE = 0.15;
const VOID_BELOW = -14;
const VOID_ABOVE = GRID.side + 18;
const BANNER_SECONDS = 1.5;

/** Camera forward for a yaw and pitch. Yaw 0 looks down -Z. */
export function gaze(yaw, pitch) {
  const flat = Math.cos(pitch);
  return { x: -Math.sin(yaw) * flat, y: Math.sin(pitch), z: -Math.cos(yaw) * flat };
}

export function createGame(seed) {
  const world = createWorld(seed);
  const player = createPlayer(world);
  const events = [];
  const camera = { yaw: 0, pitch: -0.08 };
  const run = {};

  function freshRun() {
    Object.assign(run, {
      mode: TITLE,
      seed,
      elapsed: 0,
      down: 1,
      tideLeft: RUN.tide,
      warned: false,
      carried: 0,
      hearts: RUN.hearts,
      surges: RUN.surges,
      charge: 0,
      flips: 0,
      falls: 0,
      slot: 0,
      bag: { ...START_BAG },
      mined: 0,
      built: 0,
      note: '',
      noteLeft: 0,
      tip: '',
      score: 0,
      bonus: 0,
      rim: 0,
      timed: 0,
      finished: false,
      hurtFlash: 0,
      flipFlash: 0,
      bannerLeft: 0,
      flipReason: 'tide',
      sinceFlip: 999,
      digCd: 0,
      buildCd: 0,
      stepMeter: 0,
      aim: null,
      nearest: null,
    });
  }

  function emit(event) {
    events.push(event);
  }

  function say(text, seconds = 2.4) {
    run.note = text;
    run.noteLeft = seconds;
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

  /** Every point a run has earned so far, before the final hearts-and-speed payout. */
  function live() {
    return run.score;
  }

  /**
   * Pay out the end of a run once: the hearts still beating and the race against par. The
   * shard points were banked as they were mined, so this never counts them twice.
   */
  function settle() {
    if (run.finished) return run.score;
    run.finished = true;
    run.score += run.hearts * AWARD.heart;
    run.score += Math.round(Math.max(0, AWARD.par - run.elapsed) * AWARD.perSecond);
    return run.score;
  }

  /** Turn the sky over. Only gravity changes its mind; the body keeps its momentum. */
  function flip(reason) {
    run.down *= -1;
    run.tideLeft = RUN.tide;
    run.warned = false;
    run.flips += 1;
    run.flipFlash = 1;
    run.bannerLeft = BANNER_SECONDS;
    run.flipReason = reason;
    run.sinceFlip = 0;
    player.state.down = run.down;
    player.state.grounded = false;
    player.state.coyote = 0;
    player.vel.y = -1.3 * run.down;
    run.nearest = world.nearestShard(player.pos);
    emit({ type: 'flip', down: run.down, reason });
    say(reason === 'surge' ? 'You turned the tide yourself' : 'The tide turns!', 2.4);
  }

  /** Find the shard record sitting in a cell, if there is one. */
  function shardAt(x, y, z) {
    for (const shard of world.shards) {
      if (!shard.gone && shard.x === x && shard.y === y && shard.z === z) return shard;
    }
    return null;
  }

  /**
   * Bank one sunshard: its base worth, the risk bonus if it hung over the void, and the
   * tide-timed bonus if it was taken while the sky was still rolling over.
   */
  function bankShard(shard, x, y, z) {
    const rim = Boolean(shard?.rim);
    const timed = run.flips > 0 && run.sinceFlip <= RUN.timed;
    const points = AWARD.shard + (rim ? AWARD.rim : 0) + (timed ? AWARD.timed : 0);
    run.score += points;
    if (rim) {
      run.rim += 1;
      run.bonus += AWARD.rim;
    }
    if (timed) {
      run.timed += 1;
      run.bonus += AWARD.timed;
    }

    const labels = [];
    if (rim) labels.push('rim');
    if (timed) labels.push('tide-timed');
    if (labels.length) {
      const gained = (rim ? AWARD.rim : 0) + (timed ? AWARD.timed : 0);
      emit({ type: 'bonus', kind: labels.join('+'), points: gained, x, y, z });
      return { labels, points: gained };
    }
    return { labels, points: 0 };
  }

  /** Mine the cell under the crosshair. */
  function digAt(target) {
    if (!target) return false;
    const shard = target.id === SUNSHARD ? shardAt(target.x, target.y, target.z) : null;
    const id = world.dig(target.x, target.y, target.z);
    if (id === EMPTY) return false;
    run.mined += 1;
    run.digCd = DIG_PAUSE;
    emit({ type: 'break', x: target.x, y: target.y, z: target.z, id });

    if (id === SUNSHARD) {
      run.carried += 1;
      run.charge += 1;
      const banked = bankShard(shard, target.x, target.y, target.z);
      const parts = [];
      if (banked.points > 0) parts.push(`${banked.labels.join(' + ')} +${banked.points}`);
      if (run.charge >= RUN.perSurge && run.surges < RUN.maxSurges) {
        run.charge = 0;
        run.surges += 1;
        parts.push('surge charged');
      }
      const tail = parts.length ? ` — ${parts.join(', ')}` : '';
      say(`Sunshard ${run.carried} of ${RUN.shards}${tail}`, 2.8);
      emit({ type: 'pickup', x: target.x, y: target.y, z: target.z });
      if (run.carried >= RUN.shards) {
        run.mode = WON;
        settle();
        emit({ type: 'win', score: run.score });
      }
    } else if (BLOCKS[id].carry) {
      run.bag[id] = (run.bag[id] ?? 0) + 1;
    }
    run.nearest = world.nearestShard(player.pos);
    return true;
  }

  /** Place the chosen pocket against the face under the crosshair. */
  function placeAt(target) {
    if (!target) return false;
    const id = POCKETS[run.slot];
    if (!BLOCKS[id].carry) return false;
    if ((run.bag[id] ?? 0) <= 0) return false;
    const x = target.x + target.nx;
    const y = target.y + target.ny;
    const z = target.z + target.nz;
    if (!world.inside(x, y, z)) return false;
    if (player.overlapsCell(x, y, z)) return false;
    if (!world.place(x, y, z, id)) return false;
    run.bag[id] -= 1;
    run.built += 1;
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
      run.hearts = 0;
      run.mode = LOST;
      settle();
      emit({ type: 'lose', score: run.score });
      return;
    }
    player.respawn(run.down);
    run.nearest = world.nearestShard(player.pos);
    say('The void takes a heart', 2.4);
  }

  /** The single line of advice under the crosshair. */
  function advice() {
    if (run.elapsed < 8) {
      return '<kbd>LMB</kbd> mine &nbsp; <kbd>RMB</kbd> build &nbsp; <kbd>Space</kbd> jump &nbsp; <kbd>G</kbd> turn the tide';
    }
    if (run.carried === 0) return 'The amber shard on the shrine plinth is the first one';
    if (run.tideLeft <= RUN.warn) {
      return run.down > 0
        ? 'The tide is turning — soon you fall <b>up</b>'
        : 'The tide is turning — soon you fall <b>down</b>';
    }
    if (run.sinceFlip <= RUN.timed) return `Tide-timed: shards pay <b>+${AWARD.timed}</b> for ${Math.ceil(RUN.timed - run.sinceFlip)}s`;
    if (run.surges > 0 && run.charge > 0) {
      return `<kbd>G</kbd> turns the tide now — ${RUN.perSurge - run.charge} more shard${RUN.perSurge - run.charge === 1 ? '' : 's'} charges a surge`;
    }
    if (run.down < 0) return 'Upside down: mine the ceiling, and mind the cinder falling upward';
    if (run.surges > 0) return 'Press <kbd>G</kbd> to turn the tide early — it costs a surge';
    return '';
  }

  /**
   * One fixed simulation step. `controls` comes from the input layer in play, and from the
   * screenshot stage — so a staged frame is still the real game, run by the real rules.
   */
  function step(dt, controls = {}) {
    run.hurtFlash = Math.max(0, run.hurtFlash - dt * 2);
    // The flip flash runs the tide wave over 1.25 s; the banner sits a little longer.
    run.flipFlash = Math.max(0, run.flipFlash - dt * 0.8);
    run.bannerLeft = Math.max(0, run.bannerLeft - dt);
    if (run.mode !== PLAYING) return;

    run.elapsed += dt;
    run.sinceFlip += dt;
    run.digCd = Math.max(0, run.digCd - dt);
    run.buildCd = Math.max(0, run.buildCd - dt);
    if (run.noteLeft > 0) run.noteLeft = Math.max(0, run.noteLeft - dt);

    // The tide warns, then turns on its own; a surge turns it now.
    run.tideLeft -= dt;
    if (!run.warned && run.tideLeft <= RUN.warn) {
      run.warned = true;
      emit({ type: 'warn', seconds: Math.ceil(run.tideLeft) });
      say('The tide is turning…', 2);
    }
    if (run.tideLeft <= 0) flip('tide');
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

    const falling = player.vel.y;
    player.update(dt, { x: wishX, z: wishZ }, Boolean(controls.jump), Boolean(controls.sprint));

    if (player.state.grounded) {
      if (Math.abs(falling) > 6) emit({ type: 'land', speed: Math.abs(falling) });
      run.stepMeter += Math.hypot(player.vel.x, player.vel.z) * dt;
      if (run.stepMeter > 2.2) {
        run.stepMeter = 0;
        emit({ type: 'step' });
      }
    }

    // Aim, then act. Cooldowns make holding the buttons feel like work, not a machine gun.
    const pitch = controls.pitch ?? 0;
    const aim = controls.look ?? gaze(yaw, pitch);
    run.aim = world.raycast(player.eye(), aim, BODY.reach);
    const wantsDig = controls.dig || controls.digHeld;
    const wantsBuild = controls.place || controls.placeHeld;
    if (wantsDig && run.digCd <= 0) digAt(run.aim);
    if (wantsBuild && run.buildCd <= 0 && placeAt(run.aim)) {
      run.buildCd = BUILD_PAUSE;
      run.digCd = Math.max(run.digCd, 0.07);
    }

    // Anything loose that gravity now has a grip on starts to move.
    for (const moved of world.updateLoose(dt, run.down)) emit({ type: 'crumble', ...moved });

    // Off the world in either direction: the void takes a heart.
    if (player.pos.y < VOID_BELOW || player.pos.y > VOID_ABOVE) hurt('void');

    if (controls.slot >= 0 && controls.slot < POCKETS.length) run.slot = controls.slot;
    run.nearest = world.nearestShard(player.pos);
    run.tip = advice();
    camera.yaw = yaw;
    camera.pitch = pitch;
  }

  /** Run the simulation under one set of held controls (used by screenshot staging). */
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
    score: settle,
    live,
    gaze,
    targetKind: () => (run.aim ? BLOCKS[run.aim.id] : null),
    drainEvents: () => events.splice(0, events.length),
  };
}
