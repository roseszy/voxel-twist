// The look of the game, drawn with Three.js. A dusk dome with a warm horizon, stars, the two
// islands as instanced cubes wearing the painted atlas, amber beacons over every sunshard, dust
// and sparks, and the pick in the player's hand. This file reads game state and never changes it.
import * as THREE from '../vendor/three.module.min.js';
import {
  AIR,
  BLOCKS,
  BLOOM,
  CINDER,
  FIELD,
  PALETTE,
  SHARD,
  SLATE,
} from './config.js';
import { createAtlas, tileRect } from './textures.js';
import { seeded } from './random.js';

const CAPACITY = { [SLATE]: 26000, [CINDER]: 6000, [BLOOM]: 4000, [SHARD]: 24 };
const PLANE = FIELD.size * FIELD.size;
const CUBE_FACES = ['side', 'side', 'top', 'under', 'side', 'side'];
const MAX_MOTES = 700;

// ---------------------------------------------------------------------------
// The sky
// ---------------------------------------------------------------------------
function buildSkyDome(scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      topColour: { value: new THREE.Color(PALETTE.skyTop) },
      midColour: { value: new THREE.Color(PALETTE.skyMid) },
      lowColour: { value: new THREE.Color(PALETTE.skyLow) },
      horizonColour: { value: new THREE.Color(PALETTE.horizon) },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 topColour; uniform vec3 midColour; uniform vec3 lowColour; uniform vec3 horizonColour;
      varying vec3 vDirection;
      void main() {
        vec3 dir = normalize(vDirection);
        float h = dir.y;
        vec3 colour = mix(lowColour, midColour, smoothstep(-0.08, 0.28, h));
        colour = mix(colour, topColour, smoothstep(0.18, 0.9, h));
        float warm = pow(max(0.0, dot(dir, normalize(vec3(0.45, 0.12, -0.88)))), 6.0);
        colour += horizonColour * warm * 0.55;
        gl_FragColor = vec4(colour, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(430, 40, 26), material);
  dome.frustumCulled = false;
  scene.add(dome);
  return dome;
}

function buildStars(scene, random) {
  const count = 850;
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const tint = new THREE.Color();
  for (let i = 0; i < count; i += 1) {
    const angle = random.float(0, Math.PI * 2);
    const height = random.float(-0.2, 1);
    const radius = random.float(340, 405);
    const ring = Math.sqrt(Math.max(0, 1 - height * height));
    positions[i * 3] = Math.cos(angle) * ring * radius;
    positions[i * 3 + 1] = height * radius;
    positions[i * 3 + 2] = Math.sin(angle) * ring * radius;
    tint.setHSL(random.float(0.54, 0.74), random.float(0.08, 0.45), random.float(0.62, 0.98));
    colours[i * 3] = tint.r;
    colours[i * 3 + 1] = tint.g;
    colours[i * 3 + 2] = tint.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const material = new THREE.PointsMaterial({
    size: 1.8,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  scene.add(stars);
  return stars;
}

/** A soft amber dot, painted once and reused by beacons and the distant sun. */
function makeGlowTexture() {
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

/** One cube whose six faces sample the six atlas tiles of a block kind. */
function cubeFor(row) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const uv = geometry.getAttribute('uv');
  CUBE_FACES.forEach((face, faceIndex) => {
    const rect = tileRect(row, face);
    for (let corner = 0; corner < 4; corner += 1) {
      const index = faceIndex * 4 + corner;
      const u = uv.getX(index);
      const v = uv.getY(index);
      uv.setXY(index, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0));
    }
  });
  uv.needsUpdate = true;
  return geometry;
}

/** The pick in hand: dark haft, slate head and a chip of amber lashed to the joint. */
function buildPick() {
  const pick = new THREE.Group();
  const add = (geometry, colour, x, y, z, rotationZ = 0) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: colour }));
    mesh.position.set(x, y, z);
    mesh.rotation.z = rotationZ;
    pick.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(0.05, 0.5, 0.05), 0x4b3425, 0, -0.12, 0);
  add(new THREE.BoxGeometry(0.068, 0.12, 0.068), 0x2a1e17, 0, -0.31, 0);
  add(new THREE.BoxGeometry(0.27, 0.075, 0.075), 0x7c8897, 0, 0.15, 0);
  add(new THREE.BoxGeometry(0.11, 0.055, 0.055), 0x9aa6b4, 0.18, 0.15, 0, -0.3);
  add(new THREE.BoxGeometry(0.11, 0.055, 0.055), 0x9aa6b4, -0.18, 0.15, 0, 0.3);
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.05, 0),
    new THREE.MeshLambertMaterial({ color: 0xffcb62, emissive: 0x9d6c12, emissiveIntensity: 1.3 }),
  );
  gem.position.set(0, 0.15, 0.055);
  pick.add(gem);
  pick.traverse((part) => {
    part.frustumCulled = false;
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
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(PALETTE.fog, PALETTE.fogDensity);
  const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 900);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const random = seeded(0x51eed1);
  buildSkyDome(scene);
  buildStars(scene, random);

  scene.add(new THREE.HemisphereLight(0xa9b8ff, 0x43324c, 1.7));
  const sun = new THREE.DirectionalLight(PALETTE.sunLight, 2.2);
  sun.position.set(56, 96, 38);
  scene.add(sun);
  const bounce = new THREE.DirectionalLight(PALETTE.bounceLight, 1.1);
  bounce.position.set(-44, -80, -30);
  scene.add(bounce);

  const torch = new THREE.PointLight(PALETTE.handLight, 16, 16, 2);
  torch.position.set(0.15, 0.1, 0.15);
  camera.add(torch);

  const glow = makeGlowTexture();
  const farSun = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow,
    color: 0xffd7a0,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }));
  farSun.position.set(160, 215, -330);
  farSun.scale.setScalar(165);
  scene.add(farSun);

  // --- voxel islands ------------------------------------------------------
  const atlas = createAtlas();
  const atlasTexture = new THREE.CanvasTexture(atlas);
  atlasTexture.magFilter = THREE.NearestFilter;
  atlasTexture.minFilter = THREE.NearestFilter;
  atlasTexture.generateMipmaps = false;
  atlasTexture.colorSpace = THREE.SRGBColorSpace;

  const materials = {
    [SLATE]: new THREE.MeshLambertMaterial({ map: atlasTexture }),
    [CINDER]: new THREE.MeshLambertMaterial({ map: atlasTexture }),
    [BLOOM]: new THREE.MeshLambertMaterial({ map: atlasTexture, emissive: 0x74e8c8, emissiveMap: atlasTexture, emissiveIntensity: 0.36 }),
    [SHARD]: new THREE.MeshLambertMaterial({ map: atlasTexture, emissive: 0xffc65a, emissiveMap: atlasTexture, emissiveIntensity: 0.85 }),
  };
  const meshes = {};
  for (const id of Object.keys(CAPACITY)) {
    const mesh = new THREE.InstancedMesh(cubeFor(BLOCKS[id].row), materials[id], CAPACITY[id]);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(mesh);
    meshes[id] = mesh;
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let meshVersion = -1;
  let gameRef = null;

  /** Rebuild every instance buffer from the world's solid cells, drawing only exposed ones. */
  function rebuild() {
    const world = gameRef.world;
    const buckets = { [SLATE]: [], [CINDER]: [], [BLOOM]: [], [SHARD]: [] };

    for (const index of world.solid) {
      const y = Math.floor(index / PLANE);
      const rest = index - y * PLANE;
      const x = Math.floor(rest / FIELD.size);
      const z = rest - x * FIELD.size;
      const id = world.cells[index];
      if (id === AIR || !BLOCKS[id]) continue;
      const hidden =
        world.isSolid(x + 1, y, z) && world.isSolid(x - 1, y, z) &&
        world.isSolid(x, y + 1, z) && world.isSolid(x, y - 1, z) &&
        world.isSolid(x, y, z + 1) && world.isSolid(x, y, z - 1);
      if (hidden) continue;
      buckets[id].push(x, y, z, world.shadeAt(x, y, z));
    }

    for (const id of Object.keys(meshes)) {
      const mesh = meshes[id];
      const data = buckets[id];
      const total = Math.min(Math.floor(data.length / 4), CAPACITY[id]);
      mesh.count = total;
      for (let i = 0; i < total; i += 1) {
        dummy.position.set(data[i * 4] + 0.5, data[i * 4 + 1] + 0.5, data[i * 4 + 2] + 0.5);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        const shade = 0.9 + data[i * 4 + 3] * (id === SHARD ? 0.16 : 0.2);
        tint.setRGB(shade, shade, Math.min(1.1, shade * 1.02));
        mesh.setColorAt(i, tint);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    meshVersion = world.version;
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
  // A short column of light rising from each shard, never punching down through the island below.
  const BEAM_HEIGHT = 26;
  const beamGeometry = new THREE.CylinderGeometry(0.05, 0.05, BEAM_HEIGHT, 6, 1, true);
  for (let i = 0; i < 12; i += 1) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow,
      color: 0xffd078,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    halo.scale.setScalar(2.6);
    const beam = new THREE.Mesh(
      beamGeometry,
      new THREE.MeshBasicMaterial({
        color: 0xffca76,
        transparent: true,
        opacity: 0.075,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    scene.add(halo, beam);
    beacons.push({ halo, beam });
  }

  // --- dust and sparks ----------------------------------------------------
  const motePositions = new Float32Array(MAX_MOTES * 3);
  const moteColours = new Float32Array(MAX_MOTES * 3);
  const motes = [];
  for (let i = 0; i < MAX_MOTES; i += 1) {
    motePositions[i * 3 + 1] = -999;
    motes.push({ life: 0, vx: 0, vy: 0, vz: 0 });
  }
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeometry.setAttribute('color', new THREE.BufferAttribute(moteColours, 3));
  const moteMaterial = new THREE.PointsMaterial({
    size: 0.15,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const motePoints = new THREE.Points(moteGeometry, moteMaterial);
  motePoints.frustumCulled = false;
  scene.add(motePoints);
  let moteCursor = 0;

  function emit(x, y, z, colours, count, speed, life) {
    for (let i = 0; i < count; i += 1) {
      const slot = moteCursor;
      moteCursor = (moteCursor + 1) % MAX_MOTES;
      const mote = motes[slot];
      mote.life = life * (0.7 + Math.random() * 0.6);
      mote.vx = (Math.random() - 0.5) * speed;
      mote.vy = (Math.random() - 0.4) * speed;
      mote.vz = (Math.random() - 0.5) * speed;
      motePositions[slot * 3] = x + (Math.random() - 0.5) * 0.7;
      motePositions[slot * 3 + 1] = y + (Math.random() - 0.5) * 0.7;
      motePositions[slot * 3 + 2] = z + (Math.random() - 0.5) * 0.7;
      const colour = new THREE.Color(colours[Math.floor(Math.random() * colours.length)]);
      moteColours[slot * 3] = colour.r;
      moteColours[slot * 3 + 1] = colour.g;
      moteColours[slot * 3 + 2] = colour.b;
    }
    moteGeometry.attributes.position.needsUpdate = true;
    moteGeometry.attributes.color.needsUpdate = true;
  }

  function emitDust(x, y, z, id, count) {
    emit(x + 0.5, y + 0.5, z + 0.5, BLOCKS[id]?.dust ?? [0xffffff], count, 3.2, 0.5);
  }

  function emitSparks(x, y, z, colour, count) {
    emit(x + 0.5, y + 0.5, z + 0.5, [colour], count, 5.4, 0.9);
  }

  // --- the pick -----------------------------------------------------------
  const pick = buildPick();
  pick.scale.setScalar(0.78);
  pick.position.set(0.4, -0.44, -0.74);
  pick.rotation.set(0.12, -0.34, -0.46);
  camera.add(pick);
  let swing = 0;

  const state = { time: 0, shake: 0, orbit: 0.55 };

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  /** Turn rule events into dust, sparks, swing and shake. */
  function handleEvent(event) {
    switch (event.type) {
      case 'break':
        emitDust(event.x, event.y, event.z, event.id, event.id === SHARD ? 24 : 12);
        swing = 1;
        break;
      case 'place':
        emitDust(event.x, event.y, event.z, event.id, 6);
        swing = 0.65;
        break;
      case 'crumble':
        if (Math.random() < 0.3) emitDust(event.x, event.from ?? event.y, event.z, CINDER, 2);
        break;
      case 'pickup':
        emitSparks(event.x, event.y, event.z, 0xffd27a, 40);
        state.shake = Math.max(state.shake, 0.3);
        break;
      case 'hurt':
        state.shake = Math.max(state.shake, 0.6);
        break;
      case 'flip':
        state.shake = Math.max(state.shake, 0.75);
        emitSparks(FIELD.center, FIELD.groundTop + 3, FIELD.center, 0x9ff0ff, 34);
        break;
      case 'land':
        if (event.speed > 12) state.shake = Math.max(state.shake, 0.2);
        break;
      default:
        break;
    }
  }

  function stepMotes(dt, gravityDown) {
    let changed = false;
    for (let i = 0; i < MAX_MOTES; i += 1) {
      const mote = motes[i];
      if (mote.life <= 0) continue;
      mote.life -= dt;
      changed = true;
      if (mote.life <= 0) {
        motePositions[i * 3 + 1] = -999;
        continue;
      }
      mote.vy -= 13 * gravityDown * dt;
      motePositions[i * 3] += mote.vx * dt;
      motePositions[i * 3 + 1] += mote.vy * dt;
      motePositions[i * 3 + 2] += mote.vz * dt;
      mote.vx *= 1 - 1.1 * dt;
      mote.vz *= 1 - 1.1 * dt;
    }
    if (changed) moteGeometry.attributes.position.needsUpdate = true;
  }

  function placeBeacons(game) {
    const shards = game.world.shards;
    beacons.forEach((beacon, i) => {
      const shard = shards[i];
      if (!shard || shard.taken) {
        beacon.halo.visible = false;
        beacon.beam.visible = false;
        return;
      }
      beacon.halo.visible = true;
      beacon.beam.visible = true;
      beacon.halo.position.set(shard.x + 0.5, shard.y + 0.5, shard.z + 0.5);
      beacon.beam.position.set(shard.x + 0.5, shard.y + 0.5 + BEAM_HEIGHT / 2, shard.z + 0.5);
      const pulse = 0.84 + Math.sin(state.time * 2.2 + i) * 0.16;
      beacon.halo.material.opacity = 0.8 * pulse;
      beacon.halo.scale.setScalar(2.3 + pulse * 0.4);
    });
  }

  function aimCamera(game, dt) {
    const { run, player } = game;
    if (run.mode === 'title') {
      state.orbit += dt * 0.045;
      const radius = 45;
      const height = 30 + Math.sin(state.orbit * 0.8) * 2.5;
      camera.position.set(
        FIELD.center + 0.5 + Math.cos(state.orbit) * radius,
        height,
        FIELD.center + 0.5 + Math.sin(state.orbit) * radius,
      );
      camera.lookAt(FIELD.center + 0.5, 30 + Math.sin(state.orbit * 0.5) * 2, FIELD.center + 0.5);
      camera.rotation.z = Math.sin(state.orbit * 0.4) * 0.02;
      pick.visible = false;
      return;
    }

    pick.visible = run.mode !== 'lost' && run.mode !== 'won';
    const eye = player.eye();
    const shake = state.shake;
    camera.position.set(
      eye.x + (Math.random() - 0.5) * shake * 0.17,
      eye.y + (Math.random() - 0.5) * shake * 0.17,
      eye.z + (Math.random() - 0.5) * shake * 0.17,
    );
    camera.rotation.set(
      game.camera.pitch,
      game.camera.yaw,
      Math.sin(state.time * 0.7) * 0.002 + shake * (Math.random() - 0.5) * 0.02,
    );
    state.shake = Math.max(0, shake - dt * 1.5);
  }

  function draw(game, dt) {
    gameRef = game;
    state.time += dt;

    if (game.world.version !== meshVersion) rebuild();

    aimCamera(game, dt);
    stepMotes(dt, game.run.gravityDown);
    placeBeacons(game);

    const target = game.run.target;
    highlight.visible = Boolean(target) && game.run.mode === 'play';
    if (highlight.visible) {
      highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
      highlight.material.color.setHex(target.id === SHARD ? 0xffc95c : 0xf4f0ff);
      highlight.material.opacity = target.id === SHARD ? 0.85 : 0.38;
    }

    swing = Math.max(0, swing - dt * 6.2);
    const sweep = Math.sin((1 - swing) * Math.PI);
    const drift = Math.sin(state.time * 1.4) * 0.007;
    pick.rotation.x = 0.12 - sweep * 1.0;
    pick.rotation.z = -0.46 + sweep * 0.2;
    pick.position.x = 0.4 - sweep * 0.11;
    pick.position.y = -0.44 - sweep * 0.09 + drift;

    // The hand lamp flickers a little, and burns a touch warmer upside down.
    torch.intensity = (game.run.gravityDown > 0 ? 15 : 18) + Math.sin(state.time * 3.1) * 1.4;
    torch.color.setHex(game.run.gravityDown > 0 ? 0xffd9ab : 0xbfd4ff);

    renderer.render(scene, camera);
  }

  return { draw, handleEvent, scene, camera };
}
