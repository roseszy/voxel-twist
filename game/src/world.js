// The voxel field: one 72-cube of air holding the near island, the inverted island above,
// a cavern under the stone, two floating islets, cinder bridges that only hold for one tide,
// and the void around everything. This module carves all of that from a seed, keeps the solid
// set current, pours loose cinder toward gravity, finds a safe place for the body and answers
// what the crosshair is pointing at. It knows nothing about the run's rules.
import { BODY, BLOCKS, BLOOM, CINDER, EMPTY, GRID, RUN, SLATE, SUNSHARD } from './config.js';
import { createNoise, createRng, hashCell, mixNoise } from './random.js';

const SIDE = GRID.side;
const MID = GRID.mid;
const FLOOR = GRID.floor;
const ROOF = GRID.roof;
const LAYER = SIDE * SIDE;
const TERRACE_RADIUS = 5;

const inCube = (x, y, z) => x >= 0 && x < SIDE && y >= 0 && y < SIDE && z >= 0 && z < SIDE;
const slotOf = (x, y, z) => (y * SIDE + x) * SIDE + z;

/** Turn a flat cell index back into x, y, z. */
function locate(index) {
  const y = Math.floor(index / LAYER);
  const left = index - y * LAYER;
  const x = Math.floor(left / SIDE);
  return { x, y, z: left - x * SIDE };
}

export function createWorld(seed) {
  const cells = new Uint8Array(SIDE * SIDE * SIDE);
  const solid = new Set();
  const loose = new Set();
  const shards = [];
  const shardCells = new Map();
  const keptClear = new Set();
  let revision = 0;
  let settleWait = 0;

  const read = (x, y, z) => (inCube(x, y, z) ? cells[slotOf(x, y, z)] : EMPTY);
  const filled = (x, y, z) => {
    const id = read(x, y, z);
    return id !== EMPTY && BLOCKS[id].solid;
  };

  /** Write a cell and keep the bookkeeping sets honest. */
  function store(x, y, z, id) {
    if (!inCube(x, y, z)) return;
    const cell = slotOf(x, y, z);
    // Anything written over a shard without being one takes that shard out of the tally, so
    // generation and staging can never leave a beacon floating over ordinary rock.
    const claimed = shardCells.get(cell);
    if (claimed && id !== SUNSHARD) {
      claimed.gone = true;
      shardCells.delete(cell);
    }
    cells[cell] = id;
    if (id === EMPTY) {
      solid.delete(cell);
      loose.delete(cell);
      return;
    }
    solid.add(cell);
    if (BLOCKS[id].loose) loose.add(cell);
    else loose.delete(cell);
  }

  /** A staging write: replaces whatever was there, shard included. */
  function put(x, y, z, id) {
    if (!inCube(x, y, z)) return false;
    store(x, y, z, id);
    revision += 1;
    return true;
  }

  /** Take a block out of the world; returns what it was, or EMPTY. */
  function mine(x, y, z) {
    if (!inCube(x, y, z)) return EMPTY;
    const cell = slotOf(x, y, z);
    const id = cells[cell];
    if (id === EMPTY) return EMPTY;
    const shard = shardCells.get(cell);
    if (shard) {
      shard.gone = true;
      shardCells.delete(cell);
    }
    store(x, y, z, EMPTY);
    revision += 1;
    return id;
  }

  /** Build into an empty cell only; a cell already holding anything is refused. */
  function build(x, y, z, id) {
    if (!inCube(x, y, z) || cells[slotOf(x, y, z)] !== EMPTY) return false;
    store(x, y, z, id);
    revision += 1;
    return true;
  }

  // ------------------------------------------------------------------ columns
  /**
   * The highest solid cell in a column at or below `ceiling`. The default stops under the
   * hanging island, so "the ground's surface" always means the near island.
   */
  function topAt(x, z, ceiling = ROOF - 5) {
    if (!inCube(x, 0, z)) return -1;
    for (let y = Math.min(ceiling, SIDE - 1); y >= 0; y -= 1) if (filled(x, y, z)) return y;
    return -1;
  }

  // ------------------------------------------------------------------ shards
  /**
   * Place a shard. `rim` marks one that hangs over the void — an islet or the far end of a
   * cinder bridge — which the run pays a risk bonus for.
   */
  function addShard(x, y, z, rim = false) {
    if (!inCube(x, y, z)) return null;
    if (read(x, y, z) === SUNSHARD) return null;
    store(x, y, z, SUNSHARD);
    const shard = { x, y, z, rim: Boolean(rim), gone: false };
    shards.push(shard);
    shardCells.set(slotOf(x, y, z), shard);
    return shard;
  }

  /** Put a shard on a free floor cell inside a pocket. */
  function shardOnFloor(rng, cx, cy, cz, rx, ry, rz) {
    for (let tries = 0; tries < 120; tries += 1) {
      const x = cx + rng.int(-rx, rx);
      const y = cy + rng.int(-ry, ry);
      const z = cz + rng.int(-rz, rz);
      if (read(x, y, z) !== EMPTY) continue;
      if (!filled(x, y - 1, z) || filled(x, y + 1, z)) continue;
      return addShard(x, y, z);
    }
    return null;
  }

  // ------------------------------------------------------------------ the near island
  /** A noisy disc of slate with a rolled, mossy top and a skirt that reaches down. */
  function layNearIsland(coast, roll, depth) {
    for (let x = 0; x < SIDE; x += 1) {
      for (let z = 0; z < SIDE; z += 1) {
        const reach = Math.hypot(x - MID, z - MID);
        const shoreEdge = 19.5 + mixNoise(coast, x * 0.1, z * 0.1) * 6;
        if (reach > shoreEdge) continue;
        const inland = 1 - reach / shoreEdge;
        const swell = (mixNoise(roll, x * 0.062 + 11, z * 0.062 + 11) - 0.5) * 4.4 * (0.25 + inland * 0.75);
        const lip = inland * 1.4;
        const surface = FLOOR + Math.round(swell + lip);
        const skirt = 3 + Math.round(inland * 7 + (mixNoise(depth, x * 0.19 + 4, z * 0.19 + 4) - 0.5) * 3);
        for (let y = surface - skirt + 1; y <= surface; y += 1) store(x, y, z, SLATE);
      }
    }
  }

  /** The inverted island: a slab whose flat underside becomes a floor once the sky turns over. */
  function hangFarIsland(coast, thickness) {
    for (let x = 0; x < SIDE; x += 1) {
      for (let z = 0; z < SIDE; z += 1) {
        const reach = Math.hypot(x - MID, z - MID);
        const shoreEdge = 16.5 + mixNoise(coast, x * 0.13 + 93, z * 0.13 + 93) * 5;
        if (reach > shoreEdge) continue;
        const inland = 1 - reach / shoreEdge;
        const depth = 2 + Math.round(inland * 8 + (mixNoise(thickness, x * 0.16 + 7, z * 0.16 + 7) - 0.5) * 2);
        for (let y = ROOF; y < ROOF + depth; y += 1) store(x, y, z, SLATE);
      }
    }
  }

  /** Cut a level terrace from the middle of the near island and keep its columns clear. */
  function levelTerrace() {
    const samples = [];
    for (let dx = -3; dx <= 3; dx += 1) {
      for (let dz = -3; dz <= 3; dz += 1) {
        const top = topAt(MID + dx, MID + dz);
        if (top >= 0) samples.push(top);
      }
    }
    samples.sort((a, b) => a - b);
    const deck = samples.length ? samples[Math.floor(samples.length / 2)] : FLOOR;

    for (let dx = -TERRACE_RADIUS; dx <= TERRACE_RADIUS; dx += 1) {
      for (let dz = -TERRACE_RADIUS; dz <= TERRACE_RADIUS; dz += 1) {
        if (Math.hypot(dx, dz) > TERRACE_RADIUS) continue;
        const x = MID + dx;
        const z = MID + dz;
        keptClear.add(`${x},${z}`);
        for (let y = deck - 2; y <= deck; y += 1) store(x, y, z, SLATE);
        for (let y = deck + 1; y <= deck + 7; y += 1) store(x, y, z, EMPTY);
        // Step the rim down so the terrace has no wall around it.
        if (Math.hypot(dx, dz) > TERRACE_RADIUS - 1.2) {
          for (let y = deck; y <= deck + 7; y += 1) store(x, y, z, EMPTY);
        }
      }
    }
    return deck;
  }

  /** A wide low cavern under the stone, with a shaft down from the surface. */
  function hollowCavern(rng, deck) {
    const cx = MID - 9;
    const cy = FLOOR - 7;
    const cz = MID + 7;
    const floors = new Map();

    for (let x = cx - 9; x <= cx + 9; x += 1) {
      for (let y = cy - 4; y <= cy + 4; y += 1) {
        for (let z = cz - 9; z <= cz + 9; z += 1) {
          const shape = ((x - cx) / 8) ** 2 + ((y - cy) / 3.1) ** 2 + ((z - cz) / 8) ** 2;
          if (shape > 1) continue;
          const top = topAt(x, z);
          if (top < deck - 4) continue;
          // Leave at least three courses of stone over the roof.
          if (y > top - 3) continue;
          store(x, y, z, EMPTY);
          const key = `${x},${z}`;
          const known = floors.get(key);
          if (known === undefined || y < known) floors.set(key, y);
        }
      }
    }

    // Line the floor so the cavern never opens through into the void.
    for (const [key, floor] of floors) {
      const [x, z] = key.split(',').map(Number);
      for (let under = 1; under <= 2; under += 1) {
        if (floor - under >= 0 && !filled(x, floor - under, z)) store(x, floor - under, z, SLATE);
      }
    }

    // The entrance: a shaft you can spot from above.
    const ax = cx + 5;
    const az = cz;
    for (let x = ax; x <= ax + 1; x += 1) {
      for (let z = az; z <= az + 1; z += 1) {
        const top = topAt(x, z);
        for (let y = cy + 2; y <= (top < 0 ? cy + 4 : top); y += 1) store(x, y, z, EMPTY);
      }
    }

    for (let i = 0; i < 6; i += 1) {
      const x = cx + rng.int(-6, 6);
      const z = cz + rng.int(-6, 6);
      let floor = -1;
      for (let y = cy - 4; y < SIDE; y += 1) {
        if (filled(x, y, z)) {
          floor = y;
          break;
        }
      }
      if (floor >= 0 && read(x, floor + 1, z) === EMPTY) store(x, floor + 1, z, BLOOM);
    }
  }

  /** The spawn landmark: a plinth, four lamp pillars, two benches, and the first shard in view. */
  function buildShrine(deck) {
    store(MID, deck + 1, MID, SLATE);
    addShard(MID, deck + 2, MID);
    for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      store(MID + dx, deck + 1, MID + dz, SLATE);
      store(MID + dx, deck + 2, MID + dz, SLATE);
      store(MID + dx, deck + 3, MID + dz, BLOOM);
    }
    for (let dx = -1; dx <= 1; dx += 1) {
      store(MID + dx, deck + 1, MID - 4, SLATE);
      store(MID + dx, deck + 1, MID + 4, SLATE);
    }
  }

  /** Rock teeth under the far island, boulders on the near one, and a few tall shards of slate. */
  function addScenery(rng) {
    for (let i = 0; i < 54; i += 1) {
      const angle = rng.between(0, Math.PI * 2);
      const reach = rng.between(5, 19);
      const x = Math.round(MID + Math.cos(angle) * reach);
      const z = Math.round(MID + Math.sin(angle) * reach);
      if (read(x, ROOF, z) !== SLATE) continue;
      const length = rng.int(1, reach > 12 ? 3 : 2);
      for (let k = 1; k <= length; k += 1) {
        if (read(x, ROOF - k, z) !== EMPTY) continue;
        store(x, ROOF - k, z, k === length && rng.chance(0.18) ? BLOOM : SLATE);
      }
    }

    for (let i = 0; i < 16; i += 1) {
      const angle = rng.between(0, Math.PI * 2);
      const reach = rng.between(6, 17);
      const x = Math.round(MID + Math.cos(angle) * reach);
      const z = Math.round(MID + Math.sin(angle) * reach);
      if (keptClear.has(`${x},${z}`)) continue;
      const top = topAt(x, z);
      if (top < 0) continue;
      const height = rng.int(1, 3);
      for (let k = 1; k <= height; k += 1) {
        store(x, top + k, z, SLATE);
        if (k === height && rng.chance(0.4)) store(x + 1, top + k, z, SLATE);
      }
      if (rng.chance(0.4)) store(x, top + height + 1, z, BLOOM);
    }
  }

  /** A stepping-stone islet in the gap between the islands, with a rim shard on it. */
  function floatIslet(ix, iy, iz, radius, rng) {
    for (let x = ix - radius; x <= ix + radius; x += 1) {
      for (let z = iz - radius; z <= iz + radius; z += 1) {
        if (Math.hypot(x - ix, z - iz) > radius) continue;
        store(x, iy, z, SLATE);
        if (Math.hypot(x - ix, z - iz) < radius - 1 && rng.chance(0.45)) store(x, iy - 1, z, SLATE);
      }
    }
    addShard(ix, iy + 1, iz, true);
    store(ix + 2, iy + 1, iz, BLOOM);
    store(ix + 1, iy + 1, iz + 2, CINDER);
    store(ix - 1, iy + 1, iz - 2, CINDER);
  }

  /**
   * A cinder bridge: a loose chain of rubble climbing out from the near island toward an
   * islet, with a shard waiting at the far end. Cinder follows gravity, so the bridge is a
   * ladder for exactly one tide; when the sky turns it pours away under your feet.
   */
  function cinderBridge(rng, fromX, fromZ, toX, toZ) {
    const higher = rng.int(3, 5);
    const steps = rng.int(7, 9);
    let farY = -1;
    let farX = toX;
    let farZ = toZ;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = Math.round(fromX + (toX - fromX) * t);
      const z = Math.round(fromZ + (toZ - fromZ) * t);
      const groundY = topAt(x, z) + 1;
      const lift = Math.round(Math.sin(t * Math.PI) * higher + t * higher);
      const cellY = groundY > 0 ? (i === 0 ? groundY : groundY + lift) : 0;
      if (cellY < 1 || cellY >= ROOF - 2) continue;
      if (read(x, cellY, z) !== EMPTY) continue;
      store(x, cellY, z, CINDER);
      farY = cellY;
      farX = x;
      farZ = z;
    }
    // The shard hangs over the far end of the bridge, out past the island rim.
    if (farY > 0 && read(farX, farY + 2, farZ) === EMPTY) addShard(farX, farY + 2, farZ, true);
  }

  /** A slate pod hanging under the ceiling, with an amber shard you mine from below. */
  function hangPod(px, pz, rng) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      store(px + dx, ROOF - 1, pz + dz, rng.chance(0.3) ? BLOOM : SLATE);
    }
    addShard(px, ROOF - 1, pz);
  }

  /** A sunshard set into the far island's floor, visible from far below. */
  function shardInRoof(rng) {
    for (let tries = 0; tries < 160; tries += 1) {
      const angle = rng.between(0, Math.PI * 2);
      const reach = rng.between(5, 14);
      const x = Math.round(MID + Math.cos(angle) * reach);
      const z = Math.round(MID + Math.sin(angle) * reach);
      if (read(x, ROOF, z) !== SLATE) continue;
      if (read(x, ROOF + 1, z) === EMPTY) continue;
      if (Math.abs(x - MID) < 2 && Math.abs(z - MID) < 2) continue;
      addShard(x, ROOF, z);
      return true;
    }
    return false;
  }

  /** Loose cinder: pockets in the stone, stacks on the surface, clumps under the ceiling. */
  function sprinkleCinder(rng) {
    for (let i = 0; i < 15; i += 1) {
      const x = MID + rng.int(-15, 15);
      const z = MID + rng.int(-15, 15);
      if (keptClear.has(`${x},${z}`)) continue;
      const top = topAt(x, z);
      if (top < 6) continue;
      const y = top - rng.int(1, 4);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          for (let dy = 0; dy <= 1; dy += 1) {
            if (rng.chance(0.5) && read(x + dx, y + dy, z + dz) === SLATE) store(x + dx, y + dy, z + dz, CINDER);
          }
        }
      }
    }

    for (let i = 0; i < 8; i += 1) {
      const x = MID + rng.int(-16, 16);
      const z = MID + rng.int(-16, 16);
      if (keptClear.has(`${x},${z}`)) continue;
      const top = topAt(x, z);
      if (top < 1) continue;
      const height = rng.int(2, 4);
      for (let k = 1; k <= height; k += 1) if (read(x, top + k, z) === EMPTY) store(x, top + k, z, CINDER);
    }

    for (let i = 0; i < 6; i += 1) {
      const angle = rng.between(0, Math.PI * 2);
      const reach = rng.between(8, 17);
      const x = Math.round(MID + Math.cos(angle) * reach);
      const z = Math.round(MID + Math.sin(angle) * reach);
      if (read(x, ROOF, z) !== SLATE || read(x, ROOF - 1, z) !== EMPTY) continue;
      store(x, ROOF - 1, z, CINDER);
      if (rng.chance(0.65) && read(x + 1, ROOF - 1, z) === EMPTY) store(x + 1, ROOF - 1, z, CINDER);
    }
  }

  /** A little bloom across the near island: the only warm light in the dusk. */
  function sprinkleBloom(rng) {
    for (let i = 0; i < 13; i += 1) {
      const x = MID + rng.int(-16, 16);
      const z = MID + rng.int(-16, 16);
      if (keptClear.has(`${x},${z}`)) continue;
      const top = topAt(x, z);
      if (top < 0 || read(x, top + 1, z) !== EMPTY) continue;
      store(x, top + 1, z, BLOOM);
    }
  }

  /** Three shards buried a course or two under the turf, spread around the near island. */
  function buryShards(rng) {
    let buried = 0;
    for (let tries = 0; tries < 200 && buried < 3; tries += 1) {
      const angle = rng.between(0, Math.PI * 2);
      const reach = rng.between(5, 16);
      const x = Math.round(MID + Math.cos(angle) * reach);
      const z = Math.round(MID + Math.sin(angle) * reach);
      if (keptClear.has(`${x},${z}`)) continue;
      const top = topAt(x, z);
      if (top < FLOOR - 5 || read(x, top, z) !== SLATE) continue;
      if (shards.some((s) => Math.hypot(s.x - x, s.z - z) < 3.5)) continue;
      addShard(x, top - 1 - (buried % 2), z);
      buried += 1;
    }
  }

  /** If any pocket came up short, finish the set on clean stone, away from the others. */
  function topUpShards(rng) {
    let guard = 0;
    while (shards.filter((shard) => !shard.gone).length < RUN.shards && guard < 500) {
      guard += 1;
      const angle = rng.between(0, Math.PI * 2);
      const reach = rng.between(7, 17);
      const x = Math.round(MID + Math.cos(angle) * reach);
      const z = Math.round(MID + Math.sin(angle) * reach);
      if (keptClear.has(`${x},${z}`)) continue;
      const top = topAt(x, z);
      if (top < 6 || read(x, top, z) !== SLATE) continue;
      if (shards.some((s) => s.x === x && s.z === z)) continue;
      addShard(x, top - 2, z);
    }
  }

  function generate() {
    cells.fill(EMPTY);
    solid.clear();
    loose.clear();
    shards.length = 0;
    shardCells.clear();
    keptClear.clear();
    settleWait = 0;

    const rng = createRng(seed);
    const coast = createNoise(rng.fork());
    const roll = createNoise(rng.fork());
    const depth = createNoise(rng.fork());
    const farCoast = createNoise(rng.fork());
    const farDepth = createNoise(rng.fork());

    layNearIsland(coast, roll, depth);
    const deck = levelTerrace();
    hollowCavern(rng, deck);
    hangFarIsland(farCoast, farDepth);
    addScenery(rng);
    buildShrine(deck);

    // Two islets over the void, each with a rim shard on top.
    floatIslet(MID - 15, 31, MID + 13, 3, rng);
    floatIslet(MID + 14, 34, MID - 12, 3, rng);
    // Cinder bridges climbing out to the far ends of the sky.
    cinderBridge(rng, MID - 7, MID - 3, MID - 21, MID - 12);
    cinderBridge(rng, MID + 7, MID + 3, MID + 21, MID + 13);
    // Pods and ceiling-set shards, which only make sense with the sky turned over.
    hangPod(MID - 11, MID - 9, rng);
    hangPod(MID + 10, MID + 9, rng);
    shardInRoof(rng);
    shardInRoof(rng);
    buryShards(rng);
    sprinkleCinder(rng);
    sprinkleBloom(rng);
    topUpShards(rng);

    revision += 1;
    return shards.length;
  }

  // ------------------------------------------------------------------ loose rubble
  /**
   * Loose cinder creeps one cell toward gravity a few times a second, so a collapse pours
   * rather than teleports. The moves are returned so the renderer can raise dust where it fell.
   */
  function settle(dt, down) {
    settleWait += dt;
    if (settleWait < 0.085) return [];
    settleWait = 0;
    if (loose.size === 0) return [];

    const direction = down > 0 ? -1 : 1;
    const moves = [];
    for (const cell of Array.from(loose)) {
      if (cells[cell] !== CINDER) {
        loose.delete(cell);
        continue;
      }
      const { x, y, z } = locate(cell);
      const nextY = y + direction;
      if (!inCube(x, nextY, z)) {
        // Pushed out of the field: the void takes it.
        cells[cell] = EMPTY;
        solid.delete(cell);
        loose.delete(cell);
        revision += 1;
        continue;
      }
      const target = slotOf(x, nextY, z);
      if (cells[target] !== EMPTY) continue;
      cells[cell] = EMPTY;
      solid.delete(cell);
      loose.delete(cell);
      cells[target] = CINDER;
      solid.add(target);
      loose.add(target);
      moves.push({ x, y, z, to: nextY });
      revision += 1;
      if (moves.length >= 350) break;
    }
    return moves;
  }

  // ------------------------------------------------------------------ standing
  /** Feet height of the first floor at or below `from` with two clear cells above it. */
  function firstFloorAt(x, z, from = ROOF - 1) {
    for (let y = Math.min(SIDE - 1, from); y >= 0; y -= 1) {
      if (!filled(x, y, z)) continue;
      if (filled(x, y + 1, z) || filled(x, y + 2, z)) return -1;
      return y + 1;
    }
    return -1;
  }

  /**
   * Feet height when hanging from the first ceiling at or above `from`. The search starts at
   * the far island's own underside: the near island's belly is only ever a ceiling for someone
   * caught beneath it, never a place to respawn on.
   */
  function firstCeilingAt(x, z, from = ROOF) {
    for (let y = Math.min(SIDE - 1, Math.max(0, from)); y < SIDE; y += 1) {
      if (!filled(x, y, z)) continue;
      const feet = y - BODY.tall;
      if (feet < 0) return -1;
      if (filled(x, y - 1, z) || filled(x, y - 2, z)) return -1;
      return feet;
    }
    return -1;
  }

  /** Is a body-sized box at this position clear of stone? */
  function bodyClear(px, py, pz) {
    const minX = Math.floor(px - BODY.radius + 1e-3);
    const maxX = Math.floor(px + BODY.radius - 1e-3);
    const minY = Math.floor(py + 1e-3);
    const maxY = Math.floor(py + BODY.tall - 1e-3);
    const minZ = Math.floor(pz - BODY.radius + 1e-3);
    const maxZ = Math.floor(pz + BODY.radius - 1e-3);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        for (let z = minZ; z <= maxZ; z += 1) if (filled(x, y, z)) return false;
      }
    }
    return true;
  }

  /**
   * A safe place to reappear: beside the shrine first, then outward in rings, testing the
   * island that gravity currently treats as the floor.
   */
  function spotFor(down) {
    const hanging = down < 0;
    const spokes = [
      [4, 0], [-4, 0], [0, 4], [0, -4],
      [3, 3], [-3, 3], [3, -3], [-3, -3],
      [7, 2], [-7, 2], [2, 7], [2, -7],
    ];
    for (let ring = 0; ring < 9; ring += 1) {
      const spread = 1 + ring * 0.85;
      for (const [dx, dz] of spokes) {
        const x = Math.round(MID + dx * spread);
        const z = Math.round(MID + dz * spread);
        const feet = hanging ? firstCeilingAt(x, z) : firstFloorAt(x, z);
        if (feet < 0) continue;
        const px = x + 0.5;
        const pz = z + 0.5;
        // Rest a hair off the surface, not pressed into the cell.
        const py = feet + (hanging ? -0.01 : 0.01);
        if (!bodyClear(px, py, pz)) continue;
        return { x: px, y: py, z: pz };
      }
    }
    const fallback = hanging ? firstCeilingAt(MID + 4, MID) : firstFloorAt(MID + 4, MID);
    return {
      x: MID + 4.5,
      y: fallback > 0 ? fallback + (hanging ? -0.01 : 0.01) : hanging ? ROOF - BODY.tall - 0.1 : FLOOR + 3,
      z: MID + 0.5,
    };
  }

  // ------------------------------------------------------------------ aiming
  /**
   * March a ray cell by cell (Amanatides–Woo) and report the first solid cell it enters, with
   * the face it came through and the block found. Null when nothing is inside `reach`.
   */
  function cast(origin, heading, reach = BODY.reach) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(heading.x);
    const stepY = Math.sign(heading.y);
    const stepZ = Math.sign(heading.z);
    const unitX = stepX === 0 ? Infinity : Math.abs(1 / heading.x);
    const unitY = stepY === 0 ? Infinity : Math.abs(1 / heading.y);
    const unitZ = stepZ === 0 ? Infinity : Math.abs(1 / heading.z);
    let crossX = stepX > 0 ? (x + 1 - origin.x) / heading.x : stepX < 0 ? (origin.x - x) / -heading.x : Infinity;
    let crossY = stepY > 0 ? (y + 1 - origin.y) / heading.y : stepY < 0 ? (origin.y - y) / -heading.y : Infinity;
    let crossZ = stepZ > 0 ? (z + 1 - origin.z) / heading.z : stepZ < 0 ? (origin.z - z) / -heading.z : Infinity;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let travelled = 0;

    if (inCube(x, y, z) && filled(x, y, z)) {
      return { x, y, z, nx: 0, ny: 0, nz: 0, id: read(x, y, z), distance: 0 };
    }

    for (let guard = 0; guard < 256; guard += 1) {
      if (crossX <= crossY && crossX <= crossZ) {
        travelled = crossX;
        x += stepX;
        crossX += unitX;
        sx = -stepX;
        sy = 0;
        sz = 0;
      } else if (crossY <= crossZ) {
        travelled = crossY;
        y += stepY;
        crossY += unitY;
        sx = 0;
        sy = -stepY;
        sz = 0;
      } else {
        travelled = crossZ;
        z += stepZ;
        crossZ += unitZ;
        sx = 0;
        sy = 0;
        sz = -stepZ;
      }
      if (travelled > reach) return null;
      if (!inCube(x, y, z)) continue;
      if (filled(x, y, z)) {
        return { x, y, z, nx: sx, ny: sy, nz: sz, id: read(x, y, z), distance: travelled };
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ queries
  const tintAt = (x, y, z) => hashCell(x, y, z, 41);

  function closestShard(from) {
    let best = null;
    let shortest = Infinity;
    for (const shard of shards) {
      if (shard.gone) continue;
      const distance = Math.hypot(shard.x + 0.5 - from.x, shard.y + 0.5 - from.y, shard.z + 0.5 - from.z);
      if (distance < shortest) {
        shortest = distance;
        best = shard;
      }
    }
    return best ? { shard: best, distance: shortest } : null;
  }

  const left = () => shards.reduce((sum, shard) => sum + (shard.gone ? 0 : 1), 0);

  generate();

  return {
    cells,
    solid,
    loose,
    shards,
    seed,
    get: read,
    isSolid: filled,
    inside: inCube,
    put,
    dig: mine,
    place: build,
    generate,
    spawnPoint: spotFor,
    landingBelow: firstFloorAt,
    landingAbove: firstCeilingAt,
    bodyClear,
    updateLoose: settle,
    raycast: cast,
    shadeAt: tintAt,
    nearestShard: closestShard,
    groundTop: topAt,
    remaining: left,
    looseCount: () => loose.size,
    get version() {
      return revision;
    },
  };
}
