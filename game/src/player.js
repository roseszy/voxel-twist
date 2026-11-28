// The body. A box that walks, jumps and falls toward whichever floor gravity currently chooses.
// Collision is solved one axis at a time against the voxel grid, so the very same code stands on
// the island underfoot and hangs from the island overhead once the tide turns.
import { BODY, FIELD } from './config.js';

const SKIN = 1e-4;
const MAX_PIECE = 0.2;

export function createPlayer(world) {
  const pos = { x: FIELD.center + 4.5, y: FIELD.groundTop + 3, z: FIELD.center + 0.5 };
  const vel = { x: 0, y: 0, z: 0 };
  const state = {
    grounded: false,
    coyote: 0,
    /** +1 gravity pulls down, -1 gravity pulls up. */
    gravityDown: 1,
    bob: 0,
    stride: 0,
    speed: 0,
  };

  function bodyHits(px, py, pz) {
    const fromX = Math.floor(px - BODY.halfWidth + SKIN);
    const toX = Math.floor(px + BODY.halfWidth - SKIN);
    const fromY = Math.floor(py + SKIN);
    const toY = Math.floor(py + BODY.height - SKIN);
    const fromZ = Math.floor(pz - BODY.halfWidth + SKIN);
    const toZ = Math.floor(pz + BODY.halfWidth - SKIN);
    for (let y = fromY; y <= toY; y += 1) {
      for (let x = fromX; x <= toX; x += 1) {
        for (let z = fromZ; z <= toZ; z += 1) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  /** Would this block cell sit inside the body where it stands? Blocks cannot be placed there. */
  function overlapsCell(cx, cy, cz) {
    return (
      cx + 1 > pos.x - BODY.halfWidth &&
      cx < pos.x + BODY.halfWidth &&
      cz + 1 > pos.z - BODY.halfWidth &&
      cz < pos.z + BODY.halfWidth &&
      cy + 1 > pos.y &&
      cy < pos.y + BODY.height
    );
  }

  function spawn(point, gravityDown) {
    pos.x = point.x;
    pos.y = point.y;
    pos.z = point.z;
    vel.x = 0;
    vel.y = 0;
    vel.z = 0;
    state.gravityDown = gravityDown;
    state.grounded = false;
    state.coyote = 0;
    state.bob = 0;
  }

  /** Slide along one axis in short pieces so a fast fall can never tunnel through a block. */
  function moveAxis(axis, amount) {
    if (amount === 0) return false;
    const pieces = Math.max(1, Math.ceil(Math.abs(amount) / MAX_PIECE));
    const piece = amount / pieces;
    for (let i = 0; i < pieces; i += 1) {
      pos[axis] += piece;
      if (!bodyHits(pos.x, pos.y, pos.z)) continue;
      if (axis === 'x') {
        pos.x = piece > 0
          ? Math.floor(pos.x + BODY.halfWidth) - BODY.halfWidth - SKIN
          : Math.floor(pos.x - BODY.halfWidth) + 1 + BODY.halfWidth + SKIN;
        vel.x = 0;
      } else if (axis === 'z') {
        pos.z = piece > 0
          ? Math.floor(pos.z + BODY.halfWidth) - BODY.halfWidth - SKIN
          : Math.floor(pos.z - BODY.halfWidth) + 1 + BODY.halfWidth + SKIN;
        vel.z = 0;
      } else if (piece > 0) {
        pos.y = Math.floor(pos.y + BODY.height) - BODY.height - SKIN;
        if (vel.y > 0) vel.y = 0;
        if (state.gravityDown < 0) state.grounded = true;
      } else {
        pos.y = Math.floor(pos.y) + 1 + SKIN;
        if (vel.y < 0) vel.y = 0;
        if (state.gravityDown > 0) state.grounded = true;
      }
      return true;
    }
    return false;
  }

  /** A short probe along gravity, so a body resting exactly on a seam still counts as grounded. */
  function onFloor() {
    return bodyHits(pos.x, pos.y + state.gravityDown * 0.06, pos.z);
  }

  /** Try to lift the body over a one-block ledge rather than stopping dead at every rise. */
  function climbStep(stepX, stepZ) {
    if (!state.grounded || (stepX === 0 && stepZ === 0)) return;
    const aheadX = pos.x + stepX * (BODY.halfWidth + 0.06);
    const aheadZ = pos.z + stepZ * (BODY.halfWidth + 0.06);
    if (!bodyHits(aheadX, pos.y, aheadZ)) return;
    const lifted = pos.y + BODY.stepHeight;
    if (bodyHits(aheadX, lifted, aheadZ)) return;
    if (bodyHits(pos.x, lifted, pos.z)) return;
    pos.y = lifted;
    state.grounded = false;
  }

  /**
   * One step of movement. `wish` is a horizontal unit-ish direction already rotated into world
   * space; `jump` is true on the frame the player asked to jump.
   */
  function update(dt, wish, jump, sprint) {
    const down = state.gravityDown;
    const topSpeed = sprint ? BODY.runSpeed : BODY.walkSpeed;
    const control = state.grounded ? 1 : BODY.airControl;
    const accel = (state.grounded ? BODY.groundAccel : BODY.airAccel) * control;

    const wantX = wish.x * topSpeed;
    const wantZ = wish.z * topSpeed;
    const deltaX = wantX - vel.x;
    const deltaZ = wantZ - vel.z;
    vel.x += Math.max(-accel * dt, Math.min(accel * dt, deltaX));
    vel.z += Math.max(-accel * dt, Math.min(accel * dt, deltaZ));
    if (state.grounded && wish.x === 0 && wish.z === 0) {
      const braking = Math.max(0, 1 - 14 * dt);
      vel.x *= braking;
      vel.z *= braking;
    }

    if (jump && (state.grounded || state.coyote > 0)) {
      vel.y = BODY.jumpSpeed * down;
      state.grounded = false;
      state.coyote = 0;
    }

    vel.y -= BODY.gravity * down * dt;
    if (vel.y > BODY.maxFall) vel.y = BODY.maxFall;
    if (vel.y < -BODY.maxFall) vel.y = -BODY.maxFall;

    state.coyote = state.grounded ? BODY.coyoteTime : Math.max(0, state.coyote - dt);
    state.grounded = false;

    climbStep(Math.sign(wish.x), Math.sign(wish.z));
    moveAxis('x', vel.x * dt);
    moveAxis('z', vel.z * dt);
    moveAxis('y', vel.y * dt);
    if (!state.grounded && onFloor()) state.grounded = true;

    // A little head-bob, and the stride length the audio uses for footsteps.
    state.speed = Math.hypot(vel.x, vel.z);
    if (state.grounded && state.speed > 0.4) {
      state.stride += dt * (5.5 + state.speed * 1.2);
      state.bob = Math.sin(state.stride) * 0.04;
    } else {
      state.bob += (0 - state.bob) * Math.min(1, 9 * dt);
    }
    return state;
  }

  /** Where the camera sits: just below the top of the head, swaying with the walk. */
  function eye() {
    return { x: pos.x, y: pos.y + BODY.eyeHeight + state.bob, z: pos.z };
  }

  /** Put the body back on whichever island gravity now treats as the floor. */
  function respawn(gravityDown) {
    const point = world.spawnPoint(gravityDown);
    spawn(point, gravityDown);
    return point;
  }

  return { pos, vel, state, update, spawn, respawn, eye, bodyHits, overlapsCell };
}
