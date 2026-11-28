// The voxel field. One cube of 72³ cells holds both islands, the sky between them and the void
// around them. This file generates the place, remembers every cell that is solid, moves the loose
// cinder with gravity, finds a safe spot to stand, and answers where the player is aiming.
import {
  AIR,
  BLOCKS,
  BLOOM,
  BODY,
  CINDER,
  FIELD,
  RULES,
  SHARD,
  SLATE,
} from './config.js';
import { roughen, seeded, valueNoise, cellNoise } from './random.js';

const SIZE = FIELD.size;
const CENTER = FIELD.center;
const GROUND = FIELD.groundTop;
const SKY = FIELD.skyFloor;
const LAYER = SIZE * SIZE;
const PLAZA_REACH = 5;

const inBounds = (x, y, z) => x >= 0 && x < SIZE && y >= 0 && y < SIZE && z >= 0 && z < SIZE;
const at = (x, y, z) => (y * SIZE + x) * SIZE + z;

/** A copy of a flat cell index back into coordinates. */
function coordsOf(index) {
  const y = Math.floor(index / LAYER);
  const rest = index - y * LAYER;
  const x = Math.floor(rest / SIZE);
  return { x, y, z: rest - x * SIZE };
}

export function createWorld(random) {
  const worldSeed = random.int(1, 0xfffffffe);
  const cells = new Uint8Array(SIZE * SIZE * SIZE);
  const solid = new Set();
  const loose = new Set();
  const shards = [];
  const shardCells = new Map();
  const reserved = new Set();
  let version = 0;
  let looseTimer = 0;

  const get = (x, y, z) => (inBounds(x, y, z) ? cells[at(x, y, z)] : AIR);
  const solidAt = (x, y, z) => {
    const id = get(x, y, z);
    return id !== AIR && BLOCKS[id].solid;
  };

  /** Write a cell and keep the solid/loose sets in step, with no other bookkeeping. */
  function stamp(x, y, z, id) {
    if (!inBounds(x, y, z)) return;
    const index = at(x, y, z);
    cells[index] = id;
    if (id === AIR) {
      solid.delete(index);
      loose.delete(index);
      return;
    }
    solid.add(index);
    if (BLOCKS[id].loose) loose.add(index);
    else loose.delete(index);
  }

  /** Generation and staging write here: replaces whatever was at the cell. */
  function put(x, y, z, id) {
    if (!inBounds(x, y, z)) return false;
    const index = at(x, y, z);
    const held = shardCells.get(index);
    if (held && id !== SHARD) {
      held.taken = true;
      shardCells.delete(index);
    }
    stamp(x, y, z, id);
    version += 1;
    return true;
  }

  /** Break a block. Returns the id removed, or AIR when the cell was already empty. */
  function dig(x, y, z) {
    if (!inBounds(x, y, z)) return AIR;
    const index = at(x, y, z);
    const id = cells[index];
    if (id === AIR) return AIR;
    const held = shardCells.get(index);
    if (held) {
      held.taken = true;
      shardCells.delete(index);
    }
    stamp(x, y, z, AIR);
    version += 1;
    return id;
  }

  /** Put a block into an empty cell only; never overwrites. */
  function place(x, y, z, id) {
    if (!inBounds(x, y, z) || cells[at(x, y, z)] !== AIR) return false;
    stamp(x, y, z, id);
    version += 1;
    return true;
  }

  // ------------------------------------------------------------------ columns
  /** Highest ground-island cell in a column (the hanging island lives above the limit). */
  function groundTop(x, z, ceiling = SKY - 1) {
    if (!inBounds(x, 0, z)) return -1;
    for (let y = Math.min(ceiling, SIZE - 1); y >= 0; y -= 1) if (solidAt(x, y, z)) return y;
    return -1;
  }

  /** Highest solid cell anywhere in a column, at or under `ceiling`. */
  function columnTop(x, z, ceiling = SIZE - 1) {
    return groundTop(x, z, ceiling);
  }

  function firstSolidAbove(x, z, from) {
    for (let y = Math.max(0, from); y < SIZE; y += 1) if (solidAt(x, y, z)) return y;
    return -1;
  }

  // ------------------------------------------------------------------ shards
  function addShard(x, y, z) {
    if (!inBounds(x, y, z)) return null;
    stamp(x, y, z, SHARD);
    const shard = { x, y, z, taken: false };
    shards.push(shard);
    shardCells.set(at(x, y, z), shard);
    return shard;
  }

  /** Place a shard on the first free floor cell of a pocket, at random. */
  function shardOnFloor(rand, cx, cy, cz, rx, ry, rz) {
    for (let tries = 0; tries < 120; tries += 1) {
      const x = cx + rand.int(-rx, rx);
      const y = cy + rand.int(-ry, ry);
      const z = cz + rand.int(-rz, rz);
      if (get(x, y, z) !== AIR) continue;
      if (!solidAt(x, y - 1, z)) continue;
      if (solidAt(x, y + 1, z)) continue;
      return addShard(x, y, z);
    }
    return null;
  }

  // ------------------------------------------------------------------ generation
  function buildGround(noiseA, noiseB, noiseC) {
    for (let x = 0; x < SIZE; x += 1) {
      for (let z = 0; z < SIZE; z += 1) {
        const distance = Math.hypot(x - CENTER, z - CENTER);
        const coast = 20 + roughen(noiseA, x * 0.1, z * 0.1) * 6.5;
        if (distance > coast) continue;
        const edge = 1 - distance / coast;
        // A gentle roll near the middle, a hummocky rim: the island reads as a place, not a plate.
        const roll = (roughen(noiseB, x * 0.062 + 11, z * 0.062 + 11) - 0.5) * 4.6 * (0.25 + edge * 0.75);
        const lip = edge * 1.4;
        const top = GROUND + Math.round(roll + lip);
        const depth = 3 + Math.round(edge * 7 + (roughen(noiseC, x * 0.19 + 4, z * 0.19 + 4) - 0.5) * 3);
        for (let y = top - depth + 1; y <= top; y += 1) stamp(x, y, z, SLATE);
      }
    }
  }

  function buildSkyIsland(noiseA, noiseB) {
    for (let x = 0; x < SIZE; x += 1) {
      for (let z = 0; z < SIZE; z += 1) {
        const distance = Math.hypot(x - CENTER, z - CENTER);
        const coast = 17 + roughen(noiseA, x * 0.13 + 93, z * 0.13 + 93) * 5;
        if (distance > coast) continue;
        const edge = 1 - distance / coast;
        const thickness = 2 + Math.round(edge * 8 + (roughen(noiseB, x * 0.16 + 7, z * 0.16 + 7) - 0.5) * 2);
        for (let y = SKY; y < SKY + thickness; y += 1) stamp(x, y, z, SLATE);
      }
    }
  }

  /**
   * Level a plaza around the middle of the ground island and reserve its columns, so the shrine
   * always sits on clean, flat stone no matter what the terrain did underneath it.
   */
  function flattenPlaza() {
    const tops = [];
    for (let dx = -3; dx <= 3; dx += 1) {
      for (let dz = -3; dz <= 3; dz += 1) {
        const top = groundTop(CENTER + dx, CENTER + dz);
        if (top >= 0) tops.push(top);
      }
    }
    tops.sort((a, b) => a - b);
    const level = tops.length ? tops[Math.floor(tops.length / 2)] : GROUND;

    for (let dx = -PLAZA_REACH; dx <= PLAZA_REACH; dx += 1) {
      for (let dz = -PLAZA_REACH; dz <= PLAZA_REACH; dz += 1) {
        if (Math.hypot(dx, dz) > PLAZA_REACH) continue;
        const x = CENTER + dx;
        const z = CENTER + dz;
        reserved.add(`${x},${z}`);
        // Lay a floor a few courses thick, then open the air above it to the sky.
        for (let y = level - 2; y <= level; y += 1) stamp(x, y, z, SLATE);
        for (let y = level + 1; y <= level + 7; y += 1) stamp(x, y, z, AIR);
        // A one-block terrace down to the surrounding land, so no edge is an awkward wall.
        if (Math.hypot(dx, dz) > PLAZA_REACH - 1.2) {
          for (let y = level; y <= level + 7; y += 1) stamp(x, y, z, AIR);
        }
      }
    }
    return level;
  }

  /** A broad, low cavern under the ground island, with a shaft from the surface to its roof. */
  function carveCavern(rand, plazaLevel) {
    const cx = CENTER - 9;
    const cy = GROUND - 7;
    const cz = CENTER + 7;
    const carved = new Map();

    for (let x = cx - 9; x <= cx + 9; x += 1) {
      for (let y = cy - 4; y <= cy + 4; y += 1) {
        for (let z = cz - 9; z <= cz + 9; z += 1) {
          const shape = ((x - cx) / 8) ** 2 + ((y - cy) / 3.1) ** 2 + ((z - cz) / 8) ** 2;
          if (shape > 1) continue;
          const top = groundTop(x, z);
          if (top < plazaLevel - 4 && top < 0) continue;
          // Never open the roof: at least three courses of stone stay overhead.
          if (y > groundTop(x, z) - 3) continue;
          stamp(x, y, z, AIR);
          const key = `${x},${z}`;
          const known = carved.get(key);
          if (known === undefined || y < known) carved.set(key, y);
        }
      }
    }

    // Line the floor so the cavern can never be a hole through to the void.
    for (const [key, floor] of carved) {
      const [x, z] = key.split(',').map(Number);
      if (floor - 1 >= 0 && !solidAt(x, floor - 1, z)) stamp(x, floor - 1, z, SLATE);
      if (floor - 2 >= 0 && !solidAt(x, floor - 2, z)) stamp(x, floor - 2, z, SLATE);
    }

    // The entrance: a two-by-two shaft down from the surface, impossible to miss from above.
    const ax = cx + 5;
    const az = cz;
    for (let x = ax; x <= ax + 1; x += 1) {
      for (let z = az; z <= az + 1; z += 1) {
        const top = groundTop(x, z);
        for (let y = cy + 2; y <= (top < 0 ? cy + 4 : top); y += 1) stamp(x, y, z, AIR);
      }
    }

    // Lamps along the floor, plus a shard deep in the wall.
    for (let i = 0; i < 5; i += 1) {
      const x = cx + rand.int(-6, 6);
      const z = cz + rand.int(-6, 6);
      const floor = firstSolidAbove(x, z, cy - 4);
      if (floor >= 0 && get(x, floor + 1, z) === AIR) stamp(x, floor + 1, z, BLOOM);
    }
    const deep = shardOnFloor(rand, cx, cy, cz, 7, 1, 7);
    if (!deep) addShard(cx + 3, cy, cz - 2);
  }

  /** The spawn landmark: a slate plinth, four lamp pillars and the first shard in plain sight. */
  function buildShrine(level) {
    reserved.clear();
    for (let dx = -PLAZA_REACH; dx <= PLAZA_REACH; dx += 1) {
      for (let dz = -PLAZA_REACH; dz <= PLAZA_REACH; dz += 1) {
        if (Math.hypot(dx, dz) <= PLAZA_REACH) reserved.add(`${CENTER + dx},${CENTER + dz}`);
      }
    }
    stamp(CENTER, level + 1, CENTER, SLATE);
    addShard(CENTER, level + 2, CENTER);
    for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      stamp(CENTER + dx, level + 1, CENTER + dz, SLATE);
      stamp(CENTER + dx, level + 2, CENTER + dz, SLATE);
      stamp(CENTER + dx, level + 3, CENTER + dz, BLOOM);
    }
    // A low rim of slate seats on the north and south edges: somewhere to stand and look out.
    for (let dx = -2; dx <= 2; dx += 1) {
      if (Math.abs(dx) === 2) continue;
      stamp(CENTER + dx, level + 1, CENTER - 4, SLATE);
      stamp(CENTER + dx, level + 1, CENTER + 4, SLATE);
    }
  }

  /** Rock teeth hanging off the hanging island's belly, and small stacks standing on the ground. */
  function addLandmarks(rand) {
    // Stalactites: kept clear of the shrine column and the pod sites.
    for (let i = 0; i < 54; i += 1) {
      const angle = rand.float(0, Math.PI * 2);
      const radius = rand.float(6, 20);
      const x = Math.round(CENTER + Math.cos(angle) * radius);
      const z = Math.round(CENTER + Math.sin(angle) * radius);
      if (get(x, SKY, z) !== SLATE) continue;
      const length = rand.int(1, radius > 12 ? 3 : 2);
      for (let k = 1; k <= length; k += 1) {
        if (get(x, SKY - k, z) !== AIR) continue;
        stamp(x, SKY - k, z, k === length && rand.chance(0.16) ? BLOOM : SLATE);
      }
    }

    // Ground boulders: climbable landmarks that make the low island feel travelled.
    for (let i = 0; i < 16; i += 1) {
      const angle = rand.float(0, Math.PI * 2);
      const radius = rand.float(6, 17);
      const x = Math.round(CENTER + Math.cos(angle) * radius);
      const z = Math.round(CENTER + Math.sin(angle) * radius);
      if (reserved.has(`${x},${z}`)) continue;
      const top = groundTop(x, z);
      if (top < 0) continue;
      const height = rand.int(1, 3);
      for (let k = 1; k <= height; k += 1) {
        stamp(x, top + k, z, SLATE);
        if (k === height && rand.chance(0.4)) stamp(x + 1, top + k, z, SLATE);
      }
      if (rand.chance(0.35)) stamp(x, top + height + 1, z, BLOOM);
    }
  }

  /** Two flat islets in the gap, each a rest stop and the only way to a shard between the worlds. */
  function buildIslet(ix, iy, iz, radius, rand) {
    for (let x = ix - radius; x <= ix + radius; x += 1) {
      for (let z = iz - radius; z <= iz + radius; z += 1) {
        if (Math.hypot(x - ix, z - iz) > radius) continue;
        stamp(x, iy, z, SLATE);
        if (Math.hypot(x - ix, z - iz) < radius - 1 && rand.chance(0.4)) stamp(x, iy - 1, z, SLATE);
      }
    }
    addShard(ix, iy + 1, iz);
    if (rand.chance(0.6)) stamp(ix + 2, iy + 1, iz, BLOOM);
    else stamp(ix - 2, iy + 1, iz, BLOOM);
    stamp(ix + 1, iy + 1, iz + 2, CINDER);
    stamp(ix - 1, iy + 1, iz - 2, CINDER);
  }

  /** A slate pod hanging from the ceiling with an amber heart; mine it from the ceiling floor. */
  function buildPod(px, pz, rand) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      stamp(px + dx, SKY - 1, pz + dz, rand.chance(0.25) ? BLOOM : SLATE);
    }
    if (shards.length < RULES.shardGoal) addShard(px, SKY - 1, pz);
  }

  /** Sunshards set into the hanging island's floor: visible from below, mined out of the ceiling. */
  function shardInCeiling(rand) {
    for (let tries = 0; tries < 160; tries += 1) {
      const angle = rand.float(0, Math.PI * 2);
      const radius = rand.float(5, 14);
      const x = Math.round(CENTER + Math.cos(angle) * radius);
      const z = Math.round(CENTER + Math.sin(angle) * radius);
      if (get(x, SKY, z) !== SLATE) continue;
      if (get(x, SKY + 1, z) === AIR) continue;
      if (Math.abs(x - CENTER) < 2 && Math.abs(z - CENTER) < 2) continue;
      addShard(x, SKY, z);
      return true;
    }
    return false;
  }

  /** Loose cinder: pockets inside the ground, stacks on its surface, clumps under the ceiling. */
  function seedCinder(rand) {
    for (let i = 0; i < 14; i += 1) {
      const x = CENTER + rand.int(-15, 15);
      const z = CENTER + rand.int(-15, 15);
      if (reserved.has(`${x},${z}`)) continue;
      const top = groundTop(x, z);
      if (top < 6) continue;
      const y = top - rand.int(1, 4);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          for (let dy = 0; dy <= 1; dy += 1) {
            if (rand.chance(0.5) && get(x + dx, y + dy, z + dz) === SLATE) stamp(x + dx, y + dy, z + dz, CINDER);
          }
        }
      }
    }

    for (let i = 0; i < 7; i += 1) {
      const x = CENTER + rand.int(-16, 16);
      const z = CENTER + rand.int(-16, 16);
      if (reserved.has(`${x},${z}`)) continue;
      const top = groundTop(x, z);
      if (top < 1) continue;
      const height = rand.int(2, 4);
      for (let k = 1; k <= height; k += 1) if (get(x, top + k, z) === AIR) stamp(x, top + k, z, CINDER);
    }

    for (let i = 0; i < 5; i += 1) {
      const angle = rand.float(0, Math.PI * 2);
      const radius = rand.float(8, 17);
      const x = Math.round(CENTER + Math.cos(angle) * radius);
      const z = Math.round(CENTER + Math.sin(angle) * radius);
      if (get(x, SKY, z) !== SLATE) continue;
      if (get(x, SKY - 1, z) !== AIR) continue;
      stamp(x, SKY - 1, z, CINDER);
      if (rand.chance(0.6) && get(x + 1, SKY - 1, z) === AIR) stamp(x + 1, SKY - 1, z, CINDER);
    }
  }

  /** Scattered bloom on the ground, in the cave and at the islets: the only warm light at dusk. */
  function seedBloom(rand) {
    for (let i = 0; i < 12; i += 1) {
      const x = CENTER + rand.int(-16, 16);
      const z = CENTER + rand.int(-16, 16);
      if (reserved.has(`${x},${z}`)) continue;
      const top = groundTop(x, z);
      if (top < 0 || get(x, top + 1, z) !== AIR) continue;
      stamp(x, top + 1, z, BLOOM);
    }
  }

  /** Buried shards, one or two courses under the moss, scattered across the low island. */
  function buryShards(rand) {
    let buried = 0;
    for (let tries = 0; tries < 200 && buried < 4; tries += 1) {
      const angle = rand.float(0, Math.PI * 2);
      const radius = rand.float(5, 17);
      const x = Math.round(CENTER + Math.cos(angle) * radius);
      const z = Math.round(CENTER + Math.sin(angle) * radius);
      if (reserved.has(`${x},${z}`)) continue;
      const top = groundTop(x, z);
      if (top < GROUND - 5) continue;
      if (get(x, top, z) !== SLATE) continue;
      if (shards.some((s) => Math.hypot(s.x - x, s.z - z) < 4)) continue;
      addShard(x, top - 1 - (buried % 2), z);
      buried += 1;
    }
    return buried;
  }

  /** If anything above failed to land, put the missing shards wherever there is clean stone. */
  function topUpShards(rand) {
    let guard = 0;
    while (shards.length < RULES.shardGoal && guard < 400) {
      guard += 1;
      const x = CENTER + rand.int(-13, 13);
      const z = CENTER + rand.int(-13, 13);
      if (reserved.has(`${x},${z}`)) continue;
      const top = groundTop(x, z);
      if (top < 6 || get(x, top, z) !== SLATE) continue;
      if (shards.some((s) => s.x === x && s.z === z)) continue;
      addShard(x, top - 2, z);
    }
  }

  function generate() {
    const rand = seeded(worldSeed);
    const noiseCoast = valueNoise(rand.split());
    const noiseRoll = valueNoise(rand.split());
    const noiseDepth = valueNoise(rand.split());
    const noiseSky = valueNoise(rand.split());
    const noiseThickness = valueNoise(rand.split());

    cells.fill(AIR);
    solid.clear();
    loose.clear();
    shards.length = 0;
    shardCells.clear();
    reserved.clear();

    buildGround(noiseCoast, noiseRoll, noiseDepth);
    const plazaLevel = flattenPlaza();
    carveCavern(rand, plazaLevel);
    buildSkyIsland(noiseSky, noiseThickness);
    addLandmarks(rand);
    buildShrine(plazaLevel);

    buildIslet(CENTER - 15, 31, CENTER + 13, 3, rand);
    buildIslet(CENTER + 14, 34, CENTER - 12, 3, rand);

    buildPod(CENTER - 11, CENTER - 9, rand);
    buildPod(CENTER + 10, CENTER + 9, rand);

    shardInCeiling(rand);
    shardInCeiling(rand);

    buryShards(rand);
    seedCinder(rand);
    seedBloom(rand);
    topUpShards(rand);

    version += 1;
    return shards.length;
  }

  // ------------------------------------------------------------------ loose cinder
  /**
   * Every loose block creeps one cell along gravity, a few times a second, so a collapse reads as
   * a stream of rubble instead of a teleport. Returns the moves, for dust and sound.
   */
  function updateLoose(dt, gravityDown) {
    looseTimer += dt;
    if (looseTimer < 0.085) return [];
    looseTimer = 0;
    if (loose.size === 0) return [];
    // The rule layer speaks in signs (+1 down, -1 up), so read the direction, not truthiness.
    const step = gravityDown > 0 ? -1 : 1;
    const moves = [];
    for (const index of Array.from(loose)) {
      if (cells[index] !== CINDER) {
        loose.delete(index);
        continue;
      }
      const { x, y, z } = coordsOf(index);
      const targetY = y + step;
      if (!inBounds(x, targetY, z)) {
        // Squeezed out of the field: the void swallows it.
        cells[index] = AIR;
        solid.delete(index);
        loose.delete(index);
        version += 1;
        continue;
      }
      const targetIndex = at(x, targetY, z);
      if (cells[targetIndex] !== AIR) continue;
      cells[index] = AIR;
      solid.delete(index);
      loose.delete(index);
      cells[targetIndex] = CINDER;
      solid.add(targetIndex);
      loose.add(targetIndex);
      moves.push({ x, y, z, to: targetY });
      version += 1;
      if (moves.length >= 350) break;
    }
    return moves;
  }

  // ------------------------------------------------------------------ standing
  /** Feet height of the first floor at or below `from`: the body fits two cells above it. */
  function landingBelow(x, z, from = SKY - 1) {
    for (let y = Math.min(SIZE - 1, from); y >= 0; y -= 1) {
      if (!solidAt(x, y, z)) continue;
      if (solidAt(x, y + 1, z) || solidAt(x, y + 2, z)) return -1;
      return y + 1;
    }
    return -1;
  }

  /**
   * Feet height when hanging from the first ceiling at or above `from`. The scan starts at the
   * hanging island's own floor: anything lower is the underside of the ground island, which is
   * only a ceiling when the player is caught beneath it, never a place to respawn on.
   */
  function landingAbove(x, z, from = SKY) {
    for (let y = Math.min(SIZE - 1, Math.max(0, from)); y < SIZE; y += 1) {
      if (!solidAt(x, y, z)) continue;
      const feet = y - BODY.height;
      if (feet < 0) return -1;
      if (solidAt(x, y - 1, z) || solidAt(x, y - 2, z)) return -1;
      return feet;
    }
    return -1;
  }

  /** Is a body at this position free of stone? */
  function bodyClear(px, py, pz) {
    const minX = Math.floor(px - BODY.halfWidth + 1e-3);
    const maxX = Math.floor(px + BODY.halfWidth - 1e-3);
    const minY = Math.floor(py + 1e-3);
    const maxY = Math.floor(py + BODY.height - 1e-3);
    const minZ = Math.floor(pz - BODY.halfWidth + 1e-3);
    const maxZ = Math.floor(pz + BODY.halfWidth - 1e-3);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        for (let z = minZ; z <= maxZ; z += 1) if (solidAt(x, y, z)) return false;
      }
    }
    return true;
  }

  /**
   * A safe place to reappear when gravity points down (or up): the shrine if it is free, then a
   * spiral of columns until one has floor and headroom on the island gravity now treats as floor.
   */
  function spawnPoint(gravityDown) {
    const down = gravityDown > 0;
    const offsets = [
      [4, 0], [-4, 0], [0, 4], [0, -4],
      [3, 3], [-3, 3], [3, -3], [-3, -3],
      [7, 2], [-7, 2], [2, 7], [2, -7],
    ];
    for (let ring = 0; ring < 9; ring += 1) {
      const grow = 1 + ring * 0.85;
      for (const [dx, dz] of offsets) {
        const x = Math.round(CENTER + dx * grow);
        const z = Math.round(CENTER + dz * grow);
        const feet = down ? landingBelow(x, z) : landingAbove(x, z);
        if (feet < 0) continue;
        const px = x + 0.5;
        const pz = z + 0.5;
        // Stand a hair above the floor, or a hair below the ceiling: the body must not be born
        // already touching the cell gravity will press it against.
        const py = feet + (down ? 0.01 : -0.01);
        if (!bodyClear(px, py, pz)) continue;
        return { x: px, y: py, z: pz };
      }
    }
    const fallback = down ? landingBelow(CENTER + 4, CENTER) : landingAbove(CENTER + 4, CENTER);
    return {
      x: CENTER + 4.5,
      y: fallback > 0 ? fallback + (down ? 0.01 : -0.01) : down ? GROUND + 3 : SKY - BODY.height - 0.1,
      z: CENTER + 0.5,
    };
  }

  // ------------------------------------------------------------------ aiming
  /**
   * March a ray through the grid and return the first solid cell it enters: the cell, the face it
   * came through, and the block id. Null when nothing is within reach.
   */
  function raycast(origin, direction, maxDistance = BODY.reach) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const deltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);
    let nextX = stepX > 0 ? (x + 1 - origin.x) / direction.x : stepX < 0 ? (origin.x - x) / -direction.x : Infinity;
    let nextY = stepY > 0 ? (y + 1 - origin.y) / direction.y : stepY < 0 ? (origin.y - y) / -direction.y : Infinity;
    let nextZ = stepZ > 0 ? (z + 1 - origin.z) / direction.z : stepZ < 0 ? (origin.z - z) / -direction.z : Infinity;
    let normal = { x: 0, y: 0, z: 0 };
    let travelled = 0;

    if (inBounds(x, y, z) && solidAt(x, y, z)) {
      return { x, y, z, nx: 0, ny: 0, nz: 0, id: get(x, y, z), distance: 0 };
    }

    for (let guard = 0; guard < 256; guard += 1) {
      if (nextX <= nextY && nextX <= nextZ) {
        travelled = nextX;
        x += stepX;
        nextX += deltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (nextY <= nextZ) {
        travelled = nextY;
        y += stepY;
        nextY += deltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        travelled = nextZ;
        z += stepZ;
        nextZ += deltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
      if (travelled > maxDistance) return null;
      if (!inBounds(x, y, z)) continue;
      if (solidAt(x, y, z)) {
        return { x, y, z, nx: normal.x, ny: normal.y, nz: normal.z, id: get(x, y, z), distance: travelled };
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ queries
  const shadeAt = (x, y, z) => cellNoise(x, y, z, 41);

  function nearestShard(from) {
    let best = null;
    let bestDistance = Infinity;
    for (const shard of shards) {
      if (shard.taken) continue;
      const distance = Math.hypot(shard.x + 0.5 - from.x, shard.y + 0.5 - from.y, shard.z + 0.5 - from.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = shard;
      }
    }
    return best ? { shard: best, distance: bestDistance } : null;
  }

  generate();

  return {
    cells,
    solid,
    shards,
    tickSeed: worldSeed,
    get,
    put,
    dig,
    place,
    isSolid: solidAt,
    inside: inBounds,
    generate,
    spawnPoint,
    landingBelow,
    landingAbove,
    bodyClear,
    updateLoose,
    raycast,
    shadeAt,
    nearestShard,
    groundTop,
    columnTop,
    remainingShards: () => shards.reduce((total, shard) => total + (shard.taken ? 0 : 1), 0),
    get version() {
      return version;
    },
  };
}
