// The picture. One Three.js scene holds the painted voxels, the two skies the tide swaps
// between, the wave that washes up through both islands on every flip, the amber beacons over
// the shards, dust, sparks and the pick in hand. This module only reads game state; every
// consequence of a rule arrives here as an event from main.js.
import * as THREE from '../vendor/three.module.min.js';
import { BLOOM, BLOCKS, CINDER, EMPTY, GRID, SHADES, SLATE, SUNSHARD } from './config.js';
import { createRng, hashCell } from './random.js';
import { paintAtlas, tileUv } from './textures.js';

const SIDE = GRID.side;
const LAYER = SIDE * SIDE;
const MOTE_LIMIT = 900;
const BEAM_HEIGHT = 21;
const FACES = ['side', 'side', 'top', 'under', 'side', 'side'];
// Room per block kind in the instanced buffers; the tallest a world can plausibly need.
const ROOM = { [SLATE]: 26000, [CINDER]: 6000, [BLOOM]: 4000, [SUNSHARD]: 24 };
// Seconds the tide wave takes to climb from the near island to the far one.
const WAVE_SWEEP = 1.25;

const tint = (hex) => new THREE.Color(hex);

// ---------------------------------------------------------------------------
// The sky, stars and painted sprites
// ---------------------------------------------------------------------------
/**
 * The sky is a shader dome rather than a flat colour: the gradient is a function of height, so
 * the tide can roll the whole thing over. `wave` swaps which end is warm, and `flash` paints a
 * bright band that rides the wavefront up the dome during the flip.
 */
function buildSky(scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: tint(SHADES.down.zenith) },
      middle: { value: tint(SHADES.down.middle) },
      horizon: { value: tint(SHADES.down.horizon) },
      seam: { value: tint(SHADES.down.seam) },
      wave: { value: 0 },
      flash: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 zenith;
      uniform vec3 middle;
      uniform vec3 horizon;
      uniform vec3 seam;
      uniform float wave;
      uniform float flash;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        // Flip the height axis with the tide: the cold band sinks, the warm band climbs.
        float h = mix(dir.y, -dir.y, wave);
        vec3 tone = mix(horizon, middle, smoothstep(-0.12, 0.3, h));
        tone = mix(tone, zenith, smoothstep(0.22, 0.92, h));
        // A distant low sun keeps the near horizon warm from every angle.
        float warm = pow(max(0.0, dot(dir, normalize(vec3(0.5, 0.16, -0.85)))), 6.0);
        tone += seam * warm * 0.6;
        // The wavefront's own glow, travelling with the wave uniform.
        float band = exp(-pow((dir.y - (wave * 2.0 - 1.0)) * 5.5, 2.0));
        tone += seam * band * flash * 0.55;
        gl_FragColor = vec4(tone, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(430, 40, 26), material);
  dome.frustumCulled = false;
  scene.add(dome);
  return material;
}

/** Nine hundred cold stars on a shell above the islands; they brighten as the sky turns. */
function buildStars(scene) {
  const COUNT = 900;
  const places = new Float32Array(COUNT * 3);
  const colours = new Float32Array(COUNT * 3);
  const rng = createRng(0x51eed1);
  const star = new THREE.Color();
  for (let i = 0; i < COUNT; i += 1) {
    const angle = rng.between(0, Math.PI * 2);
    const height = rng.between(-0.25, 1);
    const radius = rng.between(340, 405);
    const ring = Math.sqrt(Math.max(0, 1 - height * height));
    places[i * 3] = Math.cos(angle) * ring * radius;
    places[i * 3 + 1] = height * radius;
    places[i * 3 + 2] = Math.sin(angle) * ring * radius;
    star.setHSL(rng.between(0.53, 0.75), rng.between(0.1, 0.4), rng.between(0.7, 0.99));
    colours[i * 3] = star.r;
    colours[i * 3 + 1] = star.g;
    colours[i * 3 + 2] = star.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const stars = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 1.9,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      fog: false,
    }),
  );
  stars.frustumCulled = false;
  scene.add(stars);
  return stars;
}

/** One painted amber dot, shared by the beacons and the far sun. */
function buildHalo() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, 'rgba(255, 250, 231, 1)');
  glow.addColorStop(0.22, 'rgba(255, 219, 140, 0.72)');
  glow.addColorStop(0.58, 'rgba(255, 188, 96, 0.22)');
  glow.addColorStop(1, 'rgba(255, 168, 70, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * The wide flat ring that spreads out from the wavefront. A soft cyan middle with a brighter
 * rim reads as a ripple rather than a white disc, and the additive blend makes it glow over
 * both islands.
 */
function buildWaveRing() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const ring = ctx.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size / 2);
  ring.addColorStop(0, 'rgba(120, 240, 255, 0.04)');
  ring.addColorStop(0.55, 'rgba(150, 246, 255, 0.2)');
  ring.addColorStop(0.82, 'rgba(198, 252, 255, 0.62)');
  ring.addColorStop(0.94, 'rgba(126, 232, 255, 0.3)');
  ring.addColorStop(1, 'rgba(110, 220, 255, 0)');
  ctx.fillStyle = ring;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A unit cube whose six faces sample the six painted tiles of one block row. */
function cubeGeometryFor(row) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const uv = geometry.getAttribute('uv');
  FACES.forEach((face, corner) => {
    const rect = tileUv(row, face);
    for (let vertex = 0; vertex < 4; vertex += 1) {
      const at = corner * 4 + vertex;
      const u = uv.getX(at);
      const v = uv.getY(at);
      uv.setXY(at, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0));
    }
  });
  uv.needsUpdate = true;
  return geometry;
}

/** The pick in hand: a dark haft, a slate head and a chip of amber at the joint. */
function buildPick() {
  const pick = new THREE.Group();
  const piece = (geometry, hex, x, y, z, tilt = 0) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: hex }));
    mesh.position.set(x, y, z);
    mesh.rotation.z = tilt;
    pick.add(mesh);
  };
  piece(new THREE.BoxGeometry(0.05, 0.5, 0.05), 0x4b3425, 0, -0.12, 0);
  piece(new THREE.BoxGeometry(0.068, 0.12, 0.068), 0x2a1e17, 0, -0.31, 0);
  piece(new THREE.BoxGeometry(0.27, 0.075, 0.075), 0x6d7a88, 0, 0.15, 0);
  piece(new THREE.BoxGeometry(0.11, 0.055, 0.055), 0x8a97a4, 0.18, 0.15, 0, -0.3);
  piece(new THREE.BoxGeometry(0.11, 0.055, 0.055), 0x8a97a4, -0.18, 0.15, 0, 0.3);
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.05, 0),
    new THREE.MeshLambertMaterial({ color: 0xffcb62, emissive: 0x9d6c12, emissiveIntensity: 1.4 }),
  );
  gem.position.set(0, 0.15, 0.055);
  pick.add(gem);
  pick.traverse((node) => {
    node.frustumCulled = false;
  });
  return pick;
}

// ---------------------------------------------------------------------------
// The renderer
// ---------------------------------------------------------------------------
export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = SHADES.exposure;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(SHADES.down.fog, SHADES.fogAmount);
  const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 900);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const sky = buildSky(scene);
  const stars = buildStars(scene);

  // Light: a cool hemisphere, a warm key from above and a cold bounce from the void below,
  // so the underside of the far island still reads as rock.
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x9a7a66, 2.05));
  scene.add(new THREE.AmbientLight(0xa8b4d8, 0.55));
  const sun = new THREE.DirectionalLight(SHADES.sun, 2.3);
  sun.position.set(56, 96, 38);
  scene.add(sun);
  const bounce = new THREE.DirectionalLight(SHADES.bounce, 1.55);
  bounce.position.set(-44, -80, -30);
  scene.add(bounce);

  // The miner's own lamp rides the camera, so a cavern is never pitch black.
  const lamp = new THREE.PointLight(SHADES.lamp, 6.5, 12, 2);
  lamp.position.set(0.15, 0.1, 0.15);
  camera.add(lamp);

  const halo = buildHalo();
  const farSun = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: halo,
      color: 0xffe1b0,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  farSun.position.set(170, 190, -330);
  farSun.scale.setScalar(190);
  scene.add(farSun);

  // --- the tide wave -------------------------------------------------------
  const waveGroup = new THREE.Group();
  waveGroup.visible = false;
  scene.add(waveGroup);

  // A cylinder wall with no caps: a ring of light standing on the wavefront, growing outward.
  const waveWall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 1, 96, 1, true),
    new THREE.MeshBasicMaterial({
      color: SHADES.wave,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  waveGroup.add(waveWall);

  const waveDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: buildWaveRing(),
      color: 0xa8f4ff,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  waveDisc.rotation.x = -Math.PI / 2;
  waveGroup.add(waveDisc);

  // --- the islands ---------------------------------------------------------
  const atlas = new THREE.CanvasTexture(paintAtlas());
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.anisotropy = 4;
  atlas.colorSpace = THREE.SRGBColorSpace;

  const materials = {
    [SLATE]: new THREE.MeshLambertMaterial({ map: atlas }),
    [CINDER]: new THREE.MeshLambertMaterial({ map: atlas }),
    [BLOOM]: new THREE.MeshLambertMaterial({ map: atlas, emissive: 0x6df0cd, emissiveMap: atlas, emissiveIntensity: 0.5 }),
    [SUNSHARD]: new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffc65a, emissiveMap: atlas, emissiveIntensity: 0.95 }),
  };

  const heaps = {};
  for (const key of Object.keys(ROOM)) {
    const id = Number(key);
    const mesh = new THREE.InstancedMesh(cubeGeometryFor(BLOCKS[id].row), materials[id], ROOM[id]);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(mesh);
    heaps[id] = mesh;
  }

  const scratch = new THREE.Object3D();
  const shade = new THREE.Color();
  const state = { time: 0, shake: 0, orbit: 0.55, tide: 0 };
  let game = null;
  let paintedVersion = -1;

  /**
   * Refill every instance buffer from the solid cells. A cell walled in on all six sides is
   * never visible, so it is skipped; the rest get a per-cell brightness jitter from the same
   * hash the world uses, which keeps neighbouring cubes from reading as one flat slab.
   */
  function rebuild() {
    const world = game.world;
    const lists = { [SLATE]: [], [CINDER]: [], [BLOOM]: [], [SUNSHARD]: [] };

    for (const cell of world.solid) {
      const id = world.cells[cell];
      if (id === EMPTY || !BLOCKS[id]) continue;
      const y = Math.floor(cell / LAYER);
      const rest = cell - y * LAYER;
      const x = Math.floor(rest / SIDE);
      const z = rest - x * SIDE;
      const hidden =
        world.isSolid(x + 1, y, z) && world.isSolid(x - 1, y, z) &&
        world.isSolid(x, y + 1, z) && world.isSolid(x, y - 1, z) &&
        world.isSolid(x, y, z + 1) && world.isSolid(x, y, z - 1);
      if (hidden) continue;
      lists[id].push(x, y, z, hashCell(x, y, z, 41));
    }

    for (const id of Object.keys(heaps)) {
      const mesh = heaps[id];
      const data = lists[id];
      const count = Math.min(Math.floor(data.length / 4), ROOM[id]);
      const sway = Number(id) === SUNSHARD ? 0.08 : 0.05;
      mesh.count = count;
      for (let i = 0; i < count; i += 1) {
        scratch.position.set(data[i * 4] + 0.5, data[i * 4 + 1] + 0.5, data[i * 4 + 2] + 0.5);
        scratch.updateMatrix();
        mesh.setMatrixAt(i, scratch.matrix);
        const light = 0.97 + data[i * 4 + 3] * sway;
        shade.setRGB(light, light, Math.min(1.04, light * 1.01));
        mesh.setColorAt(i, shade);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    paintedVersion = world.version;
  }

  // --- aim highlight -------------------------------------------------------
  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.014, 1.014, 1.014)),
    new THREE.LineBasicMaterial({ color: 0xfff3cc, transparent: true, opacity: 0.5 }),
  );
  highlight.visible = false;
  scene.add(highlight);

  // --- sunshard beacons ----------------------------------------------------
  // A deep amber orb with a thin, low column under it: enough to find the next shard across
  // the gap, not so much that twelve beams turn the sky into a picket fence.
  const beacons = [];
  const beamShape = new THREE.CylinderGeometry(0.1, 0.3, BEAM_HEIGHT, 8, 1, true);
  for (let i = 0; i < 12; i += 1) {
    const orb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: halo,
        color: 0xffb04e,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    orb.scale.setScalar(3);
    const beam = new THREE.Mesh(
      beamShape,
      new THREE.MeshBasicMaterial({
        color: 0xff9d4a,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    scene.add(orb, beam);
    beacons.push({ orb, beam });
  }

  // --- dust and sparks -----------------------------------------------------
  const motePlaces = new Float32Array(MOTE_LIMIT * 3);
  const moteColours = new Float32Array(MOTE_LIMIT * 3);
  const motes = [];
  for (let i = 0; i < MOTE_LIMIT; i += 1) {
    motePlaces[i * 3 + 1] = -999;
    motes.push({ life: 0, vx: 0, vy: 0, vz: 0 });
  }
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePlaces, 3));
  moteGeometry.setAttribute('color', new THREE.BufferAttribute(moteColours, 3));
  const moteCloud = new THREE.Points(
    moteGeometry,
    new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  moteCloud.frustumCulled = false;
  scene.add(moteCloud);
  let moteCursor = 0;

  /** Throw a small burst of coloured motes out of one point. */
  function sprinkle(x, y, z, colours, count, speed, life) {
    for (let i = 0; i < count; i += 1) {
      const slot = moteCursor;
      moteCursor = (moteCursor + 1) % MOTE_LIMIT;
      const mote = motes[slot];
      mote.life = life * (0.7 + Math.random() * 0.6);
      mote.vx = (Math.random() - 0.5) * speed;
      mote.vy = (Math.random() - 0.4) * speed;
      mote.vz = (Math.random() - 0.5) * speed;
      motePlaces[slot * 3] = x + (Math.random() - 0.5) * 0.7;
      motePlaces[slot * 3 + 1] = y + (Math.random() - 0.5) * 0.7;
      motePlaces[slot * 3 + 2] = z + (Math.random() - 0.5) * 0.7;
      const tone = new THREE.Color(colours[Math.floor(Math.random() * colours.length)]);
      moteColours[slot * 3] = tone.r;
      moteColours[slot * 3 + 1] = tone.g;
      moteColours[slot * 3 + 2] = tone.b;
    }
    moteGeometry.attributes.position.needsUpdate = true;
    moteGeometry.attributes.color.needsUpdate = true;
  }

  function dustAt(x, y, z, id, count) {
    sprinkle(x + 0.5, y + 0.5, z + 0.5, BLOCKS[id]?.grit ?? [0xffffff], count, 3.2, 0.55);
  }

  function sparksAt(x, y, z, colour, count) {
    sprinkle(x + 0.5, y + 0.5, z + 0.5, [colour], count, 5.4, 0.95);
  }

  function stepMotes(dt, down) {
    let moved = false;
    for (let i = 0; i < MOTE_LIMIT; i += 1) {
      const mote = motes[i];
      if (mote.life <= 0) continue;
      mote.life -= dt;
      moved = true;
      if (mote.life <= 0) {
        motePlaces[i * 3 + 1] = -999;
        continue;
      }
      mote.vy -= 13 * down * dt;
      motePlaces[i * 3] += mote.vx * dt;
      motePlaces[i * 3 + 1] += mote.vy * dt;
      motePlaces[i * 3 + 2] += mote.vz * dt;
      mote.vx *= 1 - 1.1 * dt;
      mote.vz *= 1 - 1.1 * dt;
    }
    if (moved) moteGeometry.attributes.position.needsUpdate = true;
  }

  // --- the pick ------------------------------------------------------------
  const pick = buildPick();
  pick.scale.setScalar(0.58);
  pick.position.set(0.44, -0.4, -0.84);
  pick.rotation.set(0.12, -0.34, -0.46);
  camera.add(pick);
  let swing = 0;

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  /** Turn rule events into dust, sparks, a swing of the pick and a shake of the camera. */
  function handleEvent(event) {
    switch (event.type) {
      case 'break':
        dustAt(event.x, event.y, event.z, event.id, event.id === SUNSHARD ? 26 : 13);
        swing = 1;
        break;
      case 'place':
        dustAt(event.x, event.y, event.z, event.id, 6);
        swing = 0.65;
        break;
      case 'crumble':
        if (Math.random() < 0.35) dustAt(event.x, event.y, event.z, CINDER, 2);
        break;
      case 'pickup':
        sparksAt(event.x, event.y, event.z, 0xffd27a, 44);
        state.shake = Math.max(state.shake, 0.28);
        break;
      case 'bonus':
        sparksAt(event.x ?? GRID.mid, event.y ?? GRID.floor + 3, event.z ?? GRID.mid, 0xffb0c0, 26);
        break;
      case 'hurt':
        state.shake = Math.max(state.shake, 0.65);
        break;
      case 'land':
        if (event.speed > 12) state.shake = Math.max(state.shake, 0.2);
        break;
      case 'flip': {
        state.shake = Math.max(state.shake, 0.8);
        // A ring of spray where the wavefront passes the middle of the gap.
        for (let i = 0; i < 14; i += 1) {
          const angle = (i / 14) * Math.PI * 2;
          sparksAt(GRID.mid + Math.cos(angle) * 20, GRID.mid, GRID.mid + Math.sin(angle) * 20, 0xb8fbff, 3);
        }
        // Every loose block gravity just grabbed kicks up a little cinder dust.
        let thrown = 0;
        for (const cell of game.world.loose) {
          if (thrown >= 26) break;
          if (Math.random() > 0.18) continue;
          const y = Math.floor(cell / LAYER);
          const rest = cell - y * LAYER;
          const x = Math.floor(rest / SIDE);
          const z = rest - x * SIDE;
          dustAt(x, y, z, CINDER, 3);
          thrown += 1;
        }
        break;
      }
      default:
        break;
    }
  }

  /** Hang one beacon over each shard still in the world. */
  function placeBeacons() {
    const live = game.world.shards.filter((shard) => !shard.gone);
    beacons.forEach((beacon, i) => {
      const shard = live[i];
      if (!shard) {
        beacon.orb.visible = false;
        beacon.beam.visible = false;
        return;
      }
      beacon.orb.visible = true;
      beacon.beam.visible = true;
      const pulse = 0.84 + Math.sin(state.time * 2.4 + i * 1.7) * 0.16;
      const rim = Boolean(shard.rim);
      beacon.orb.position.set(shard.x + 0.5, shard.y + 0.62, shard.z + 0.5);
      beacon.beam.position.set(shard.x + 0.5, shard.y + 0.5 + BEAM_HEIGHT / 2, shard.z + 0.5);
      beacon.orb.material.color.setHex(rim ? 0xff8f5c : 0xffb04e);
      beacon.beam.material.color.setHex(rim ? 0xff8556 : 0xff9d4a);
      beacon.orb.material.opacity = 0.84 * pulse;
      beacon.orb.scale.setScalar(2.4 + pulse * 0.5);
      beacon.beam.material.opacity = (rim ? 0.16 : 0.11) * pulse;
    });
  }

  /** Ease the sky, fog and stars between the two palettes. */
  function blendSky(mix) {
    const a = SHADES.down;
    const b = SHADES.up;
    for (const key of ['zenith', 'middle', 'horizon', 'seam']) {
      sky.uniforms[key].value.copy(tint(a[key]).lerp(tint(b[key]), mix));
    }
    scene.fog.color.copy(tint(a.fog).lerp(tint(b.fog), mix));
  }

  /**
   * The title screen is the real world seen from the gap: the camera orbits slowly at the
   * height of the void between the islands, looking up at the shrine terrace and the far
   * island's underside at once, so the cover shows the near island, the hanging island and
   * the turned-over sky in a single frame.
   */
  function aimTitle(dt) {
    const { run } = game;
    state.orbit += dt * 0.05;
    const radius = 40;
    const angle = 0.9 + state.orbit * 0.32;
    camera.position.set(
      GRID.mid + 0.5 + Math.cos(angle) * radius,
      27.5 + Math.sin(state.orbit * 0.5) * 0.9,
      GRID.mid + 0.5 + Math.sin(angle) * radius,
    );
    camera.lookAt(GRID.mid + 0.5, 35 + Math.sin(state.orbit * 0.4) * 0.7, GRID.mid + 0.5);
    camera.rotation.z = Math.sin(state.orbit * 0.35) * 0.01;
    pick.visible = false;
    // Let the tide drift a little on the title screen, so the sky itself keeps breathing.
    const target = run.down < 0 ? 1 : 0;
    state.tide += (target - state.tide) * Math.min(1, dt * 2.2);
  }

  function aimPlayer(dt) {
    const { run, player } = game;
    pick.visible = run.mode !== 'lost' && run.mode !== 'won';
    const eye = player.eye();
    const jitter = state.shake * 0.17;
    camera.position.set(
      eye.x + (Math.random() - 0.5) * jitter,
      eye.y + (Math.random() - 0.5) * jitter,
      eye.z + (Math.random() - 0.5) * jitter,
    );
    camera.rotation.set(
      game.camera.pitch,
      game.camera.yaw,
      Math.sin(state.time * 0.7) * 0.002 + state.shake * (Math.random() - 0.5) * 0.02,
    );
    state.shake = Math.max(0, state.shake - dt * 1.5);
  }

  /** Paint one frame from the current game state. */
  function draw(nextGame, dt) {
    game = nextGame;
    state.time += dt;

    if (game.world.version !== paintedVersion) rebuild();

    const { run } = game;
    const title = run.mode === 'title';

    // The tide eases between the two skies; the flip flash is the dramatic half-second.
    const target = run.down < 0 ? 1 : 0;
    if (!title) state.tide += (target - state.tide) * Math.min(1, dt * 4.5);
    if (Math.abs(target - state.tide) < 0.002) state.tide = target;
    blendSky(state.tide);
    sun.intensity = 2.1 + state.tide * 0.5;
    bounce.intensity = 1.45 + state.tide * 0.3;
    stars.material.opacity = 0.3 + state.tide * 0.45;
    stars.rotation.y += dt * 0.004;

    // --- the wave ---
    // flipFlash counts down from 1 over 1.25 s; the wavefront climbs the whole sky in that
    // time, and a broad ripple runs outward from it across the gap.
    const flash = Math.max(0, Math.min(1, run.flipFlash));
    const waveT = flash > 0.001 ? 1 - flash : -1;
    const live = waveT >= 0 && waveT <= 1;
    waveGroup.visible = live;
    if (live) {
      const y = 2 + waveT * 66;
      const fade = Math.sin(Math.PI * Math.min(1, waveT));
      const grow = 26 + waveT * 46;
      waveGroup.position.set(GRID.mid + 0.5, y, GRID.mid + 0.5);
      waveWall.scale.set(grow, 2.4 + fade * 2.2, grow);
      waveWall.material.opacity = 0.55 * fade;
      waveDisc.scale.set(grow * 2.7, grow * 2.7, 1);
      waveDisc.position.y = 0.2;
      waveDisc.material.opacity = 0.5 * fade;
    }
    sky.uniforms.wave.value = live ? 1 - waveT : state.tide;
    sky.uniforms.flash.value = live ? Math.sin(Math.PI * waveT) : 0;

    if (title) aimTitle(dt);
    else aimPlayer(dt);

    stepMotes(dt, run.down);
    placeBeacons();

    const targetCell = run.aim;
    highlight.visible = Boolean(targetCell) && run.mode === 'play';
    if (highlight.visible) {
      highlight.position.set(targetCell.x + 0.5, targetCell.y + 0.5, targetCell.z + 0.5);
      highlight.material.color.setHex(targetCell.id === SUNSHARD ? 0xffc95c : 0xf8f4ff);
      highlight.material.opacity = targetCell.id === SUNSHARD ? 0.9 : 0.42;
    }

    // The pick swings through its arc after a press.
    swing = Math.max(0, swing - dt * 6.2);
    const arc = Math.sin((1 - swing) * Math.PI);
    pick.rotation.x = 0.12 - arc * 1.0;
    pick.rotation.z = -0.46 + arc * 0.2;
    pick.position.x = 0.44 - arc * 0.08;
    pick.position.y = -0.4 - arc * 0.07 + Math.sin(state.time * 1.4) * 0.007;

    // The hand lamp flickers, and burns a little colder upside down.
    lamp.intensity = (run.down > 0 ? 6.5 : 8.5) + Math.sin(state.time * 3.1) * 0.8;
    lamp.color.setHex(run.down > 0 ? 0xffdeb4 : 0xbfdcff);

    renderer.render(scene, camera);
  }

  return {
    draw,
    handleEvent,
    scene,
    camera,
    pulse: () => {
      state.shake = Math.max(state.shake, 0.8);
    },
    WAVE_SWEEP,
  };
}
