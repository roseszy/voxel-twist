// The block atlas: every texture in the game is painted here, at load, pixel by pixel. There is
// nothing to fetch and nothing to decode — a 32×32 tile per block face, laid out three columns
// wide (side, top, underside) and one row per block kind.
import { BLOOM, CINDER, SHARD, SLATE } from './config.js';
import { seeded } from './random.js';

const TILE = 32;
const COLUMNS = 3;
const ROWS = 4;

/** Where each face of a cube samples from in the atlas. */
export const FACE_COLUMN = { side: 0, top: 1, under: 2 };

// The base colour of each face, how far its broad mottling swings, and how much grain sits on top.
const PAINT = {
  [SLATE]: {
    side: { rgb: [102, 115, 133], mottle: 24, grain: 17 },
    top: { rgb: [98, 128, 83], mottle: 30, grain: 15 },
    under: { rgb: [71, 92, 72], mottle: 22, grain: 13 },
  },
  [CINDER]: {
    side: { rgb: [136, 86, 52], mottle: 26, grain: 18 },
    top: { rgb: [152, 98, 58], mottle: 24, grain: 17 },
    under: { rgb: [103, 65, 40], mottle: 20, grain: 15 },
  },
  [BLOOM]: {
    side: { rgb: [48, 106, 99], mottle: 18, grain: 11 },
    top: { rgb: [78, 152, 132], mottle: 21, grain: 11 },
    under: { rgb: [39, 87, 83], mottle: 15, grain: 10 },
  },
  [SHARD]: {
    side: { rgb: [74, 66, 94], mottle: 19, grain: 13 },
    top: { rgb: [85, 75, 104], mottle: 17, grain: 13 },
    under: { rgb: [59, 52, 77], mottle: 15, grain: 11 },
  },
};

/** Smooth blotches over the tile, sampled from a tiny seeded lattice. */
function blotches(random) {
  const side = 8;
  const points = new Float32Array(side * side);
  for (let i = 0; i < points.length; i += 1) points[i] = random.next();
  const at = (x, y) => points[(y % side) * side + (x % side)];
  return (u, v) => {
    const x = u * 3.2;
    const y = v * 3.2;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

/** Fill the whole atlas with mottled base colour, one ImageData pass. */
function undercoat(ctx, canvas) {
  const image = ctx.createImageData(canvas.width, canvas.height);
  const pixels = image.data;
  const random = seeded(0x51a7e1);

  for (const id of Object.keys(PAINT)) {
    const row = Number(id) - 1;
    for (const face of Object.keys(FACE_COLUMN)) {
      const column = FACE_COLUMN[face];
      const { rgb, mottle, grain } = PAINT[id][face];
      const fieldA = blotches(random.split());
      const fieldB = blotches(random.split());
      const grainRandom = random.split();
      const [r, g, b] = rgb;
      for (let y = 0; y < TILE; y += 1) {
        for (let x = 0; x < TILE; x += 1) {
          const u = (x + 0.5) / TILE;
          const v = (y + 0.5) / TILE;
          const broad = (fieldA(u, v) - 0.5) * mottle;
          const fine = (fieldB(u * 2.3, v * 2.3) - 0.5) * mottle * 0.55;
          const grit = (grainRandom.next() - 0.5) * grain;
          const shift = broad + fine + grit;
          const offset = ((row * TILE + y) * canvas.width + (column * TILE + x)) * 4;
          pixels[offset] = Math.max(0, Math.min(255, r + shift));
          pixels[offset + 1] = Math.max(0, Math.min(255, g + shift));
          pixels[offset + 2] = Math.max(0, Math.min(255, b + shift * 0.9));
          pixels[offset + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** Scatter single pixels or little clumps of colour across a tile. */
function sprinkle(ctx, ox, oy, palette, count, random, largest = 2) {
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = palette[random.int(0, palette.length - 1)];
    ctx.fillRect(
      ox + random.int(0, TILE - 1),
      oy + random.int(0, TILE - 1),
      random.int(1, largest),
      random.int(1, largest),
    );
  }
}

/** A jagged line from a list of points, moved to the tile's corner. */
function stroke(ctx, ox, oy, points, colour, width = 1) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(ox + x, oy + y) : ctx.lineTo(ox + x, oy + y)));
  ctx.stroke();
}

/** A soft light edge and a darker lower edge, so cubes read as solid. */
function rim(ctx, ox, oy) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(ox, oy, TILE, 1);
  ctx.fillRect(ox, oy, 1, TILE);
  ctx.fillStyle = 'rgba(6, 8, 16, 0.28)';
  ctx.fillRect(ox, oy + TILE - 1, TILE, 1);
  ctx.fillRect(ox + TILE - 1, oy, 1, TILE);
}

/** Slate is bedded rock: short seams, pale chips, lichen on its face, turf on top, roots below. */
function detailSlate(ctx, ox, oy, face, random) {
  if (face === 'side') {
    for (let i = 0; i < 3; i += 1) {
      const y = random.int(5, TILE - 6);
      const from = random.int(0, 8);
      const to = random.int(TILE - 10, TILE);
      stroke(ctx, ox, oy, [[from, y], [(from + to) / 2, y + random.float(-1.5, 1.5)], [to, y + random.float(-1.5, 1.5)]], 'rgba(37, 44, 58, 0.45)');
    }
    for (let i = 0; i < 5; i += 1) {
      ctx.fillStyle = random.chance(0.5) ? 'rgba(160, 174, 190, 0.45)' : 'rgba(49, 58, 74, 0.4)';
      ctx.fillRect(ox + random.int(2, TILE - 4), oy + random.int(2, TILE - 3), random.int(2, 4), 1);
    }
    sprinkle(ctx, ox, oy, ['#8c9aaa', '#78889a', '#bfcbd6', '#5a687b', '#9aa8b6'], 34, random);
  } else if (face === 'top') {
    for (let i = 0; i < 22; i += 1) {
      const x = random.int(1, TILE - 3);
      const y = random.int(1, TILE - 4);
      const height = random.int(2, 4);
      stroke(ctx, ox, oy, [[x, y + height], [x + 1, y + 1], [x + 2, y]], random.chance(0.5) ? 'rgba(90, 126, 72, 0.75)' : 'rgba(148, 186, 114, 0.72)');
    }
    sprinkle(ctx, ox, oy, ['#5d7a4a', '#b4d096', '#8fb373', '#cadbae', '#789a5e'], 26, random);
    for (let i = 0; i < 3; i += 1) {
      if (!random.chance(0.45)) continue;
      ctx.fillStyle = random.chance(0.5) ? '#ead88c' : '#dcecc4';
      ctx.fillRect(ox + random.int(0, TILE - 1), oy + random.int(0, TILE - 1), 1, 1);
    }
  } else {
    for (let i = 0; i < 10; i += 1) {
      const x = random.int(3, TILE - 4);
      const reach = random.int(4, 13);
      stroke(ctx, ox, oy, [[x, 1], [x + random.float(-2.5, 2.5), reach * 0.6], [x + random.float(-1.5, 1.5), reach]], 'rgba(45, 68, 46, 0.65)');
    }
    sprinkle(ctx, ox, oy, ['#a8ca8c', '#4b6647', '#6e8e5f', '#587450'], 24, random, 2);
  }
  rim(ctx, ox, oy);
}

/** Cinder is crumbly rubble: deep splits, warm pebbles and a few pale chips. */
function detailCinder(ctx, ox, oy, face, random) {
  for (let i = 0; i < 4; i += 1) {
    const x = random.int(3, TILE - 9);
    const y = random.int(3, TILE - 9);
    const length = random.int(3, 9);
    stroke(ctx, ox, oy, [[x, y], [x + length * 0.55, y + length * 0.35], [x + length, y + random.float(-1, 1)]], 'rgba(55, 31, 17, 0.55)');
  }
  sprinkle(ctx, ox, oy, face === 'top'
    ? ['#d09a62', '#b57a49', '#8e5935', '#603b25', '#e2b079']
    : ['#b57a49', '#8c5834', '#ca925d', '#5e3a24', '#d9a775'], 40, random);
  for (let i = 0; i < 7; i += 1) {
    ctx.fillStyle = 'rgba(255, 220, 180, 0.35)';
    ctx.fillRect(ox + random.int(1, TILE - 2), oy + random.int(1, TILE - 2), 1, 1);
  }
  rim(ctx, ox, oy);
}

/** Bloom is a lamp crystal: mint veins and a glow that pools toward the centre of the face. */
function detailBloom(ctx, ox, oy, face, random) {
  for (let i = 0; i < 7; i += 1) {
    const x = random.int(2, TILE - 3);
    ctx.strokeStyle = 'rgba(158, 255, 230, 0.38)';
    ctx.lineWidth = random.chance(0.3) ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(ox + x, oy + 2);
    ctx.lineTo(ox + x + random.int(-3, 4), oy + TILE - 2);
    ctx.stroke();
  }
  const cx = ox + TILE / 2;
  const cy = oy + TILE / 2;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, TILE / 2);
  glow.addColorStop(0, face === 'top' ? 'rgba(216, 255, 242, 0.85)' : 'rgba(150, 242, 216, 0.38)');
  glow.addColorStop(0.5, 'rgba(104, 231, 198, 0.28)');
  glow.addColorStop(1, 'rgba(54, 122, 112, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(ox, oy, TILE, TILE);
  sprinkle(ctx, ox, oy, ['#bcffe9', '#6ce0bf', '#2b6a62', '#d9fff3'], 16, random, 1);
  rim(ctx, ox, oy);
}

/** Sunshard is amber crystal in dark host rock: faceted growths that catch the light. */
function detailShard(ctx, ox, oy, face, random) {
  const amber = ['#d99b38', '#ffd06c', '#ffe9a9', '#a96c2b', '#ca892a'];
  const growths = random.int(3, 5);
  for (let i = 0; i < growths; i += 1) {
    const cx = ox + random.int(5, TILE - 6);
    const cy = oy + random.int(5, TILE - 6);
    const corners = random.int(3, 5);
    const reach = random.float(3, 7);
    ctx.beginPath();
    for (let c = 0; c < corners; c += 1) {
      const angle = (c / corners) * Math.PI * 2 + random.float(0, 0.3);
      const r = reach * random.float(0.55, 1.15);
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r * 0.85;
      if (c === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = amber[random.int(0, amber.length - 1)];
    ctx.fill();
  }
  sprinkle(ctx, ox, oy, ['#ffe9a9', '#ffd06c'], 8, random, 1);
  rim(ctx, ox, oy);
}

const DETAIL = {
  [SLATE]: detailSlate,
  [CINDER]: detailCinder,
  [BLOOM]: detailBloom,
  [SHARD]: detailShard,
};

/**
 * Paint and return the atlas canvas. The renderer wraps it in a Three.js texture; nothing else
 * needs to know how it was drawn.
 */
export function createAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * TILE;
  canvas.height = ROWS * TILE;
  const ctx = canvas.getContext('2d');
  undercoat(ctx, canvas);

  for (const id of Object.keys(DETAIL)) {
    const row = Number(id) - 1;
    for (const face of Object.keys(FACE_COLUMN)) {
      const random = seeded(0x3c00 + row * 977 + FACE_COLUMN[face] * 131);
      DETAIL[id](ctx, FACE_COLUMN[face] * TILE, row * TILE, face, random);
    }
  }
  return canvas;
}

/** The atlas rectangle of one block face, in UV space with v measured from the bottom. */
export function tileRect(row, face) {
  const column = FACE_COLUMN[face] ?? FACE_COLUMN.side;
  return {
    u0: column / COLUMNS,
    u1: (column + 1) / COLUMNS,
    v0: 1 - (row + 1) / ROWS,
    v1: 1 - row / ROWS,
  };
}
