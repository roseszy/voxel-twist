// The body: a box that walks and jumps toward whichever island gravity currently calls the
// floor. Collisions resolve one axis at a time against the grid, so the same code both stands
// on the near island and hangs from the inverted one.
import { BODY, GRID } from './config.js';

const NUDGE = 1e-4;
const SLICE = 0.2;

export function createPlayer(world) {
  const pos = { x: GRID.mid + 4.5, y: GRID.floor + 3, z: GRID.mid + 0.5 };
  const vel = { x: 0, y: 0, z: 0 };
  const state = {
    grounded: false,
    coyote: 0,
    // +1 pulls down, -1 pulls up: the tide decides.
    down: 1,
    bob: 0,
    stride: 0,
    speed: 0,
  };

  function collides(px, py, pz) {
    const x0 = Math.floor(px - BODY.radius + NUDGE);
    const x1 = Math.floor(px + BODY.radius - NUDGE);
    const y0 = Math.floor(py + NUDGE);
    const y1 = Math.floor(py + BODY.tall - NUDGE);
    const z0 = Math.floor(pz - BODY.radius + NUDGE);
    const z1 = Math.floor(pz + BODY.radius - NUDGE);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        for (let z = z0; z <= z1; z += 1) if (world.isSolid(x, y, z)) return true;
      }
    }
    return false;
  }

  /** Would a block in this cell swallow the body where it stands? */
  function overlapsCell(cx, cy, cz) {
    return (
      cx + 1 > pos.x - BODY.radius &&
      cx < pos.x + BODY.radius &&
      cz + 1 > pos.z - BODY.radius &&
      cz < pos.z + BODY.radius &&
      cy + 1 > pos.y &&
      cy < pos.y + BODY.tall
    );
  }

  function spawn(point, down) {
    pos.x = point.x;
    pos.y = point.y;
    pos.z = point.z;
    vel.x = 0;
    vel.y = 0;
    vel.z = 0;
    state.down = down;
    state.grounded = false;
    state.coyote = 0;
    state.bob = 0;
    state.stride = 0;
  }

  /** Move along one axis in short pieces, so a fast fall can never tunnel through a block. */
  function advance(axis, amount) {
    if (amount === 0) return false;
    const pieces = Math.max(1, Math.ceil(Math.abs(amount) / SLICE));
    const piece = amount / pieces;
    for (let i = 0; i < pieces; i += 1) {
      pos[axis] += piece;
      if (!collides(pos.x, pos.y, pos.z)) continue;
      if (axis === 'x') {
        pos.x = piece > 0
          ? Math.floor(pos.x + BODY.radius) - BODY.radius - NUDGE
          : Math.floor(pos.x - BODY.radius) + 1 + BODY.radius + NUDGE;
        vel.x = 0;
      } else if (axis === 'z') {
        pos.z = piece > 0
          ? Math.floor(pos.z + BODY.radius) - BODY.radius - NUDGE
          : Math.floor(pos.z - BODY.radius) + 1 + BODY.radius + NUDGE;
        vel.z = 0;
      } else if (piece > 0) {
        pos.y = Math.floor(pos.y + BODY.tall) - BODY.tall - NUDGE;
        if (vel.y > 0) vel.y = 0;
        if (state.down < 0) state.grounded = true;
      } else {
        pos.y = Math.floor(pos.y) + 1 + NUDGE;
        if (vel.y < 0) vel.y = 0;
        if (state.down > 0) state.grounded = true;
      }
      return true;
    }
    return false;
  }

  /** A short probe along gravity, so a body resting on a seam still counts as standing. */
  function onFloor() {
    return collides(pos.x, pos.y + state.down * 0.06, pos.z);
  }

  /** Climb a one-block lip instead of stopping dead at every ledge. */
  function climbLip(stepX, stepZ) {
    if (!state.grounded || (stepX === 0 && stepZ === 0)) return;
    const aheadX = pos.x + stepX * (BODY.radius + 0.06);
    const aheadZ = pos.z + stepZ * (BODY.radius + 0.06);
    if (!collides(aheadX, pos.y, aheadZ)) return;
    const lifted = pos.y + state.down * BODY.step;
    if (collides(aheadX, lifted, aheadZ) || collides(pos.x, lifted, pos.z)) return;
    pos.y = lifted;
    state.grounded = false;
  }

  /**
   * One step of movement. `wish` is a horizontal direction already turned into world space;
   * `jump` is true only on the step the player asked to leave the ground.
   */
  function update(dt, wish, jump, sprint) {
    const down = state.down;
    const topSpeed = sprint ? BODY.sprint : BODY.walk;
    const accel = state.grounded ? BODY.accelGround : BODY.accelAir;

    const pushX = Math.max(-accel * dt, Math.min(accel * dt, wish.x * topSpeed - vel.x));
    const pushZ = Math.max(-accel * dt, Math.min(accel * dt, wish.z * topSpeed - vel.z));
    vel.x += pushX;
    vel.z += pushZ;
    if (state.grounded && wish.x === 0 && wish.z === 0) {
      const brake = Math.max(0, 1 - 14 * dt);
      vel.x *= brake;
      vel.z *= brake;
    }

    if (jump && (state.grounded || state.coyote > 0)) {
      vel.y = BODY.leap * down;
      state.grounded = false;
      state.coyote = 0;
    }

    vel.y -= BODY.gravity * down * dt;
    vel.y = Math.max(-BODY.maxFall, Math.min(BODY.maxFall, vel.y));

    state.coyote = state.grounded ? BODY.coyote : Math.max(0, state.coyote - dt);
    state.grounded = false;

    climbLip(Math.sign(wish.x), Math.sign(wish.z));
    advance('x', vel.x * dt);
    advance('z', vel.z * dt);
    advance('y', vel.y * dt);
    if (!state.grounded && onFloor()) state.grounded = true;

    // A little head-bob, and the stride the audio uses for footsteps.
    state.speed = Math.hypot(vel.x, vel.z);
    if (state.grounded && state.speed > 0.4) {
      state.stride += dt * (5.5 + state.speed * 1.2);
      state.bob = Math.sin(state.stride) * 0.04;
    } else {
      state.bob += (0 - state.bob) * Math.min(1, 9 * dt);
    }
    return state;
  }

  /** The camera sits just under the crown of the head, swaying with the walk. */
  function eye() {
    return { x: pos.x, y: pos.y + BODY.eye + state.bob, z: pos.z };
  }

  /** Put the body back on whichever island gravity now treats as the floor. */
  function respawn(down) {
    const point = world.spawnPoint(down);
    spawn(point, down);
    return point;
  }

  return { pos, vel, state, update, spawn, respawn, eye, bodyHits: collides, overlapsCell };
}
