// Everything you see, drawn with Three.js: a dusk dome with stars, both islands as instanced
// cubes wearing the painted atlas, amber beacons over every sunshard, dust and sparks, and the
// pick in the player's hand. This module reads state and never changes it.
import * as THREE from '../vendor/three.module.min.js';
import { BLOOM, BLOCKS, CINDER, EMPTY, GRID, SHADES, SLATE, SUNSHARD } from './config.js';
import { createRng, hashCell } from './random.js';
import { paintAtlas, tileUv } from './textures.js';

const ROOM = { [SLATE]: 26000, [CINDER]: 6000, [BLOOM]: 4000, [SUNSHARD]: 24 };
const PER_LAYER = GRID.side * GRID.side;
const FACES = ['side', 'side', 'top', 'under', 'side', 'side'];
const MOTE_LIMIT = 700;
const BEAM_HEIGHT = 26;

// ---------------------------------------------------------------------------
// The sky
// ---------------------------------------------------------------------------
function addDome(scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Color(SHADES.zenith) },
      middle: { value: new THREE.Color(SHADES.middle) },
      lower: { value: new THREE.Color(SHADES.below) },
      seam: { value: new THREE.Color(SHADES.seam) },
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
      uniform vec3 zenith; uniform vec3 middle; uniform vec3 lower; uniform vec3 seam;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        vec3 tone = mix(lower, middle, smoothstep(-0.08, 0.28, h));
        tone = mix(tone, zenith, smoothstep(0.18, 0.9, h));
        float warm = pow(max(0.0, dot(dir, normalize(vec3(0.45, 0.12, -0.88)))), 6.0);
        gl_FragColor = vec4(tone + seam * warm * 0.55, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(430, 40, 26), material);
  dome.frustumCulled = false;
  scene.add(dome);
}

function addStars(scene) {
  const count = 850;
  const places = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const tint = new THREE.Color();
  const rng = createRng(0x51eed1);
  for (let i = 0; i < count; i += 1) {
    const angle = rng.between(0, Math.PI * 2);
    const height = rng.between(-0.2, 1);
    const radius = rng.between(340, 405);
    const ring = Math.sqrt(Math.max(0, 1 - height * height));
    places[i * 3] = Math.cos(angle) * ring * radius;
    places[i * 3 + 1] = height * radius;
    places[i * 3 + 2] = Math.sin(angle) * ring * radius;
    tint.setHSL(rng.between(0.54, 0.74), rng.between(0.08, 0.45), rng.between(0.62, 0.98));
    colours[i * 3] = tint.r;
    colours[i * 3 + 1] = tint.g;
    colours[i * 3 + 2] = tint.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const stars = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 1.8,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
    }),
  );
  stars.frustumCulled = false;
  scene.add(stars);
}

/** One soft amber dot, painted once and shared by beacons and the far sun. */
function makeHalo() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, 'rgba(255, 246, 219, 1)');
  glow.addColorStop(0.22, 'rgba(255, 213, 128, 0.7)');
  glow.addColorStop(0.58, 'rgba(255, 180, 84, 0.2)');
  glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A cube whose six faces sample the six painted tiles of one block kind. */
function cubeFor(row) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const uv = geometry.getAttribute('uv');
  FACES.forEach((face, side) => {
    const rect = tileUv(row, face);
    for (let corner = 0; corner < 4; corner += 1) {
      const at = side * 4 + corner;
      const u = uv.getX(at);
      const v = uv.getY(at);
      uv.setXY(at, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0));
    }
  });
  uv.needsUpdate = true;
  return geometry;
}

/** The pick in hand: dark haft, slate head, a chip of amber lashed to the joint. */
function buildPick() {
  const pick = new THREE.Group();
  const part = (geometry, colour, x, y, z, tilt = 0) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: colour }));
    mesh.position.set(x, y, z);
    mesh.rotation.z = tilt;
    pick.add(mesh);
  };
  part(new THREE.BoxGeometry(0.05, 0.5, 0.05), 0x4b3425, 0, -0.12, 0);
  part(new THREE.BoxGeometry(0.068, 0.12, 0.068), 0x2a1e17, 0, -0.31, 0);
  part(new THREE.BoxGeometry(0.27, 0.075, 0.075), 0x66727f, 0, 0.15, 0);
  part(new THREE.BoxGeometry(0.11, 0.055, 0.055), 0x808b98, 0.18, 0.15, 0, -0.3);
  part(new THREE.BoxGeometry(0.11, 0.055, 0.055), 0x808b98, -0.18, 0.15, 0, 0.3);
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.05, 0),
    new THREE.MeshLambertMaterial({ color: 0xffcb62, emissive: 0x9d6c12, emissiveIntensity: 1.3 }),
  );
  gem.position.set(0, 0.15, 0.055);
  pick.add(gem);
  pick.traverse((piece) => {
    piece.frustumCulled = false;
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
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(SHADES.fog, SHADES.fogAmount);
  const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 900);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  addDome(scene);
  addStars(scene);
  scene.add(new THREE.HemisphereLight(0xb8c2ff, 0x6a5878, 1.45));
  // A little ambient keeps the shaded faces of the hanging island readable, never black.
  scene.add(new THREE.AmbientLight(0x9aa0c8, 0.38));
  const sun = new THREE.DirectionalLight(SHADES.sun, 1.85);
  sun.position.set(56, 96, 38);
  scene.add(sun);
  // The underside of the hanging island is lit by the void itself, so it reads as rock.
  const bounce = new THREE.DirectionalLight(0xb2a6d8, 1.45);
  bounce.position.set(-44, -80, -30);
  scene.add(bounce);

  const lamp = new THREE.PointLight(SHADES.lamp, 6, 11, 2);
  lamp.position.set(0.15, 0.1, 0.15);
  camera.add(lamp);

  const halo = makeHalo();
  const farSun = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: halo,
      color: 0xffd7a0,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  farSun.position.set(160, 215, -330);
  farSun.scale.setScalar(165);
  scene.add(farSun);

  // --- the islands --------------------------------------------------------
  const atlas = new THREE.CanvasTexture(paintAtlas());
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.anisotropy = 4;
  atlas.colorSpace = THREE.SRGBColorSpace;

  const materials = {
    [SLATE]: new THREE.MeshLambertMaterial({ map: atlas }),
    [CINDER]: new THREE.MeshLambertMaterial({ map: atlas }),
    [BLOOM]: new THREE.MeshLambertMaterial({ map: atlas, emissive: 0x74e8c8, emissiveMap: atlas, emissiveIntensity: 0.36 }),
    [SUNSHARD]: new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffc65a, emissiveMap: atlas, emissiveIntensity: 0.85 }),
  };
  const piles = {};
  for (const id of Object.keys(ROOM)) {
    const mesh = new THREE.InstancedMesh(cubeFor(BLOCKS[id].row), materials[id], ROOM[id]);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(mesh);
    piles[id] = mesh;
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const state = { time: 0, shake: 0, orbit: 0.55 };
  let paintedVersion = -1;
  let game = null;

  /** Rebuild every instance buffer from the solid cells, drawing only the exposed ones. */
  function rebuild() {
    const world = game.world;
    const buckets = { [SLATE]: [], [CINDER]: [], [BLOOM]: [], [SUNSHARD]: [] };

    for (const cell of world.solid) {
      const id = world.cells[cell];
      if (id === EMPTY || !BLOCKS[id]) continue;
      const y = Math.floor(cell / PER_LAYER);
      const rest = cell - y * PER_LAYER;
      const x = Math.floor(rest / GRID.side);
      const z = rest - x * GRID.side;
      const buried =
        world.isSolid(x + 1, y, z) && world.isSolid(x - 1, y, z) &&
        world.isSolid(x, y + 1, z) && world.isSolid(x, y - 1, z) &&
        world.isSolid(x, y, z + 1) && world.isSolid(x, y, z - 1);
      if (buried) continue;
      buckets[id].push(x, y, z, hashCell(x, y, z, 41));
    }

    for (const id of Object.keys(piles)) {
      const mesh = piles[id];
      const data = buckets[id];
      const count = Math.min(Math.floor(data.length / 4), ROOM[id]);
      mesh.count = count;
      for (let i = 0; i < count; i += 1) {
        dummy.position.set(data[i * 4] + 0.5, data[i * 4 + 1] + 0.5, data[i * 4 + 2] + 0.5);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        const shade = 0.965 + data[i * 4 + 3] * (Number(id) === SUNSHARD ? 0.09 : 0.06);
        tint.setRGB(shade, shade, Math.min(1.05, shade * 1.01));
        mesh.setColorAt(i, tint);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    paintedVersion = world.version;
  }

  // --- aim highlight ------------------------------------------------------
  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.012, 1.012, 1.012)),
    new THREE.LineBasicMaterial({ color: 0xfff0c4, transparent: true, opacity: 0.45 }),
  );
  highlight.visible = false;
  scene.add(highlight);

  // --- sunshard beacons ---------------------------------------------------
  const beacons = [];
  const beamGeometry = new THREE.CylinderGeometry(0.085, 0.085, BEAM_HEIGHT, 6, 1, true);
  for (let i = 0; i < 12; i += 1) {
    const orb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: halo,
        color: 0xffd078,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    orb.scale.setScalar(2.6);
    const beam = new THREE.Mesh(
      beamGeometry,
      new THREE.MeshBasicMaterial({
        color: 0xffca76,
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    scene.add(orb, beam);
    beacons.push({ orb, beam });
  }

  // --- dust and sparks ----------------------------------------------------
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
      size: 0.15,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  moteCloud.frustumCulled = false;
  scene.add(moteCloud);
  let moteCursor = 0;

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
      const colour = new THREE.Color(colours[Math.floor(Math.random() * colours.length)]);
      moteColours[slot * 3] = colour.r;
      moteColours[slot * 3 + 1] = colour.g;
      moteColours[slot * 3 + 2] = colour.b;
    }
    moteGeometry.attributes.position.needsUpdate = true;
    moteGeometry.attributes.color.needsUpdate = true;
  }

  function dustAt(x, y, z, id, count) {
    sprinkle(x + 0.5, y + 0.5, z + 0.5, BLOCKS[id]?.grit ?? [0xffffff], count, 3.2, 0.5);
  }

  function sparksAt(x, y, z, colour, count) {
    sprinkle(x + 0.5, y + 0.5, z + 0.5, [colour], count, 5.4, 0.9);
  }

  // --- the pick -----------------------------------------------------------
  const pick = buildPick();
  pick.scale.setScalar(0.56);
  pick.position.set(0.44, -0.4, -0.84);
  pick.rotation.set(0.12, -0.34, -0.46);
  camera.add(pick);
  let swing = 0;

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  /** Turn rule events into dust, sparks, swing and shake. */
  function handleEvent(event) {
    switch (event.type) {
      case 'break':
        dustAt(event.x, event.y, event.z, event.id, event.id === SUNSHARD ? 24 : 12);
        swing = 1;
        break;
      case 'place':
        dustAt(event.x, event.y, event.z, event.id, 6);
        swing = 0.65;
        break;
      case 'crumble':
        if (Math.random() < 0.3) dustAt(event.x, event.y, event.z, CINDER, 2);
        break;
      case 'pickup':
        sparksAt(event.x, event.y, event.z, 0xffd27a, 40);
        state.shake = Math.max(state.shake, 0.3);
        break;
      case 'hurt':
        state.shake = Math.max(state.shake, 0.6);
        break;
      case 'flip':
        state.shake = Math.max(state.shake, 0.75);
        sparksAt(GRID.mid, GRID.floor + 3, GRID.mid, 0x9ff0ff, 34);
        break;
      case 'land':
        if (event.speed > 12) state.shake = Math.max(state.shake, 0.2);
        break;
      default:
        break;
    }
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

  function placeBeacons() {
    const shards = game.world.shards.filter((shard) => !shard.gone);
    beacons.forEach((beacon, i) => {
      const shard = shards[i];
      if (!shard || shard.gone) {
        beacon.orb.visible = false;
        beacon.beam.visible = false;
        return;
      }
      beacon.orb.visible = true;
      beacon.beam.visible = true;
      beacon.orb.position.set(shard.x + 0.5, shard.y + 0.5, shard.z + 0.5);
      beacon.beam.position.set(shard.x + 0.5, shard.y + 0.5 + BEAM_HEIGHT / 2, shard.z + 0.5);
      const pulse = 0.84 + Math.sin(state.time * 2.2 + i) * 0.16;
      beacon.orb.material.opacity = 0.8 * pulse;
      beacon.orb.scale.setScalar(2.3 + pulse * 0.4);
    });
  }

  function aimCamera(dt) {
    const { run, player } = game;
    if (run.mode === 'title') {
      // The title screen is a menu over the real world: the camera circles both islands.
      state.orbit += dt * 0.045;
      const radius = 45;
      const height = 30 + Math.sin(state.orbit * 0.8) * 2.5;
      camera.position.set(
        GRID.mid + 0.5 + Math.cos(state.orbit) * radius,
        height,
        GRID.mid + 0.5 + Math.sin(state.orbit) * radius,
      );
      camera.lookAt(GRID.mid + 0.5, 30 + Math.sin(state.orbit * 0.5) * 2, GRID.mid + 0.5);
      camera.rotation.z = Math.sin(state.orbit * 0.4) * 0.02;
      pick.visible = false;
      return;
    }

    pick.visible = run.mode !== 'lost' && run.mode !== 'won';
    const eye = player.eye();
    camera.position.set(
      eye.x + (Math.random() - 0.5) * state.shake * 0.17,
      eye.y + (Math.random() - 0.5) * state.shake * 0.17,
      eye.z + (Math.random() - 0.5) * state.shake * 0.17,
    );
    camera.rotation.set(
      game.camera.pitch,
      game.camera.yaw,
      Math.sin(state.time * 0.7) * 0.002 + state.shake * (Math.random() - 0.5) * 0.02,
    );
    state.shake = Math.max(0, state.shake - dt * 1.5);
  }

  function draw(nextGame, dt) {
    game = nextGame;
    state.time += dt;

    if (game.world.version !== paintedVersion) rebuild();

    aimCamera(dt);
    stepMotes(dt, game.run.down);
    placeBeacons();

    const target = game.run.aim;
    highlight.visible = Boolean(target) && game.run.mode === 'play';
    if (highlight.visible) {
      highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
      highlight.material.color.setHex(target.id === SUNSHARD ? 0xffc95c : 0xf4f0ff);
      highlight.material.opacity = target.id === SUNSHARD ? 0.85 : 0.38;
    }

    swing = Math.max(0, swing - dt * 6.2);
    const sweep = Math.sin((1 - swing) * Math.PI);
    pick.rotation.x = 0.12 - sweep * 1.0;
    pick.rotation.z = -0.46 + sweep * 0.2;
    pick.position.x = 0.44 - sweep * 0.08;
    pick.position.y = -0.4 - sweep * 0.07 + Math.sin(state.time * 1.4) * 0.007;

    // The hand lamp flickers, and burns a little colder upside down.
    lamp.intensity = (game.run.down > 0 ? 6 : 8) + Math.sin(state.time * 3.1) * 0.8;
    lamp.color.setHex(game.run.down > 0 ? 0xffd9ab : 0xbfd4ff);

    renderer.render(scene, camera);
  }

  return { draw, handleEvent, scene, camera };
}
