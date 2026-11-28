// The block atlas, painted into a canvas while the page loads. One 32-pixel tile per face,
// three faces across (side, top, underside) and one row per block kind. The renderer wraps
// this canvas in a texture; no image is fetched and nothing is decoded.
import { BLOOM, CINDER, SLATE, SUNSHARD } from './config.js';
import { createRng } from './random.js';

const TILE = 32;
const FACE_COLUMNS = ['side', 'top', 'under'];
const ROWS = 4;
const COLS = FACE_COLUMNS.length;

/** Where each face sits in the atlas, as a column index. */
export const FACE_COLUMN = { side: 0, top: 1, under: 2 };

// The quiet base colour of every face, how far blotches may swing it, and its grain.
const BASE = {
  [SLATE]: {
    side: [103, 116, 135, 19, 9],
    top: [101, 131, 84, 23, 8],
    under: [94, 103, 79, 18, 8],
  },
  [CINDER]: {
    side: [140, 90, 56, 22, 10],
    top: [156, 101, 61, 21, 9],
    under: [109, 71, 46, 17, 8],
  },
  [BLOOM]: {
    side: [53, 111, 103, 15, 7],
    top: [83, 157, 137, 18, 7],
    under: [45, 93, 89, 12, 6],
  },
  [SUNSHARD]: {
    side: [76, 68, 96, 16, 8],
    top: [88, 78, 107, 15, 8],
    under: [62, 55, 80, 12, 7],
  },
};

/** A small wrapped lattice, sampled smoothly: the cloudy base under every tile. */
function makeCloud(rng) {
  const span = 8;
  const cell = new Float32Array(span * span);
  for (let i = 0; i < cell.length; i += 1) cell[i] = rng.draw();
  const look = (ix, iy) => cell[(((iy % span) + span) % span) * span + (((ix % span) + span) % span)];

  return (u, v) => {
    const x = u * 3.2;
    const y = v * 3.2;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const upper = look(x0, y0) + (look(x0 + 1, y0) - look(x0, y0)) * sx;
    const lower = look(x0, y0 + 1) + (look(x0 + 1, y0 + 1) - look(x0, y0 + 1)) * sx;
    return upper + (lower - upper) * sy;
  };
}

/** Lay the mottled foundation of all twelve tiles in one ImageData pass. */
function layBase(ctx, canvas) {
  const picture = ctx.createImageData(canvas.width, canvas.height);
  const bytes = picture.data;
  const rng = createRng(0x51a7e1);

  for (const key of Object.keys(BASE)) {
    const row = Number(key) - 1;
    FACE_COLUMNS.forEach((face, column) => {
      const [red, green, blue, swing, grain] = BASE[key][face];
      const broad = makeCloud(rng.fork());
      const fine = makeCloud(rng.fork());
      const grit = rng.fork();
      for (let py = 0; py < TILE; py += 1) {
        for (let px = 0; px < TILE; px += 1) {
          const u = (px + 0.5) / TILE;
          const v = (py + 0.5) / TILE;
          const lift =
            (broad(u, v) - 0.5) * swing +
            (fine(u * 2.4, v * 2.4) - 0.5) * swing * 0.55 +
            (grit.draw() - 0.5) * grain;
          const at = ((row * TILE + py) * canvas.width + column * TILE + px) * 4;
          bytes[at] = Math.max(0, Math.min(255, red + lift));
          bytes[at + 1] = Math.max(0, Math.min(255, green + lift));
          bytes[at + 2] = Math.max(0, Math.min(255, blue + lift * 0.9));
          bytes[at + 3] = 255;
        }
      }
    });
  }
  ctx.putImageData(picture, 0, 0);
}

/** Little colour chips, one or two pixels wide. */
function chips(ctx, ox, oy, colours, amount, rng, widest = 2) {
  for (let i = 0; i < amount; i += 1) {
    ctx.fillStyle = rng.pick(colours);
    ctx.fillRect(ox + rng.int(0, TILE - 1), oy + rng.int(0, TILE - 1), rng.int(1, widest), rng.int(1, widest));
  }
}

/** A bent line in tile coordinates. */
function stroke(ctx, ox, oy, points, colour, width = 1) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(ox + x, oy + y) : ctx.lineTo(ox + x, oy + y)));
  ctx.stroke();
}

/** A lit top-left edge and a shaded bottom-right one, so each cube reads as a cube. */
function bevel(ctx, ox, oy) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.075)';
  ctx.fillRect(ox, oy, TILE, 1);
  ctx.fillRect(ox, oy, 1, TILE);
  ctx.fillStyle = 'rgba(6, 8, 16, 0.28)';
  ctx.fillRect(ox, oy + TILE - 1, TILE, 1);
  ctx.fillRect(ox + TILE - 1, oy, 1, TILE);
}

/** Slate: bedded rock, pale seams, lichen; turf on top, roots hanging from the underside. */
function paintSlate(ctx, ox, oy, face, rng) {
  if (face === 'side') {
    for (let i = 0; i < 3; i += 1) {
      const y = rng.int(5, TILE - 6);
      stroke(
        ctx,
        ox,
        oy,
        [[rng.int(0, 8), y], [(TILE / 2) + rng.between(-2, 2), y + rng.between(-1.6, 1.6)], [rng.int(TILE - 10, TILE), y + rng.between(-1.6, 1.6)]],
        'rgba(36, 43, 57, 0.42)',
      );
    }
    for (let i = 0; i < 5; i += 1) {
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(160, 174, 190, 0.45)' : 'rgba(49, 58, 74, 0.4)';
      ctx.fillRect(ox + rng.int(2, TILE - 4), oy + rng.int(2, TILE - 3), rng.int(2, 4), 1);
    }
    chips(ctx, ox, oy, ['#8d9bab', '#79899b', '#c0ccd7', '#5b697c', '#9ba9b7'], 16, rng);
  } else if (face === 'top') {
    for (let i = 0; i < 22; i += 1) {
      const x = rng.int(1, TILE - 3);
      const y = rng.int(1, TILE - 4);
      const tall = rng.int(2, 4);
      stroke(ctx, ox, oy, [[x, y + tall], [x + 1, y + 1], [x + 2, y]], rng.chance(0.5) ? 'rgba(91, 127, 73, 0.75)' : 'rgba(149, 187, 115, 0.72)');
    }
    chips(ctx, ox, oy, ['#5e7b4b', '#b5d197', '#90b474', '#cbdcaf', '#799b5f'], 13, rng);
    for (let i = 0; i < 3; i += 1) {
      if (!rng.chance(0.45)) continue;
      ctx.fillStyle = rng.chance(0.5) ? '#ebd98d' : '#ddecc5';
      ctx.fillRect(ox + rng.int(0, TILE - 1), oy + rng.int(0, TILE - 1), 1, 1);
    }
  } else {
    for (let i = 0; i < 10; i += 1) {
      const x = rng.int(3, TILE - 4);
      const reach = rng.int(4, 13);
      stroke(
        ctx,
        ox,
        oy,
        [[x, 1], [x + rng.between(-2.5, 2.5), reach * 0.6], [x + rng.between(-1.5, 1.5), reach]],
        'rgba(44, 67, 45, 0.65)',
      );
    }
    chips(ctx, ox, oy, ['#a9cb8d', '#4c6748', '#6f8f60', '#597551'], 23, rng, 2);
  }
  bevel(ctx, ox, oy);
}

/** Cinder: dry warm rubble split by dark cracks and a few bright dust specks. */
function paintCinder(ctx, ox, oy, face, rng) {
  for (let i = 0; i < 4; i += 1) {
    const x = rng.int(3, TILE - 9);
    const y = rng.int(3, TILE - 9);
    const run = rng.int(3, 9);
    stroke(ctx, ox, oy, [[x, y], [x + run * 0.55, y + run * 0.35], [x + run, y + rng.between(-1, 1)]], 'rgba(56, 32, 18, 0.55)');
  }
  chips(
    ctx,
    ox,
    oy,
    face === 'top'
      ? ['#d19b63', '#b67b4a', '#8f5a36', '#613c26', '#e3b17a']
      : ['#b67b4a', '#8d5935', '#cb935e', '#5f3b25', '#daa876'],
    24,
    rng,
  );
  for (let i = 0; i < 7; i += 1) {
    ctx.fillStyle = 'rgba(255, 221, 181, 0.35)';
    ctx.fillRect(ox + rng.int(1, TILE - 2), oy + rng.int(1, TILE - 2), 1, 1);
  }
  bevel(ctx, ox, oy);
}

/** Bloom: mint crystal, veined from top to bottom, glowing out of the middle of the face. */
function paintBloom(ctx, ox, oy, face, rng) {
  for (let i = 0; i < 7; i += 1) {
    const x = rng.int(2, TILE - 3);
    ctx.strokeStyle = 'rgba(159, 255, 231, 0.38)';
    ctx.lineWidth = rng.chance(0.3) ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(ox + x, oy + 2);
    ctx.lineTo(ox + x + rng.int(-3, 4), oy + TILE - 2);
    ctx.stroke();
  }
  const cx = ox + TILE / 2;
  const cy = oy + TILE / 2;
  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, TILE / 2);
  halo.addColorStop(0, face === 'top' ? 'rgba(217, 255, 243, 0.85)' : 'rgba(151, 243, 217, 0.38)');
  halo.addColorStop(0.5, 'rgba(105, 232, 199, 0.28)');
  halo.addColorStop(1, 'rgba(55, 123, 113, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(ox, oy, TILE, TILE);
  chips(ctx, ox, oy, ['#bdffe9', '#6de1c0', '#2c6b63', '#dafff4'], 15, rng, 1);
  bevel(ctx, ox, oy);
}

/** Sunshard: amber prisms growing out of dark host rock, faceted to catch the light. */
function paintSunshard(ctx, ox, oy, face, rng) {
  const amber = ['#da9c39', '#ffd16d', '#ffeaaa', '#aa6d2c', '#cb8a2b'];
  const growths = rng.int(3, 5);
  for (let i = 0; i < growths; i += 1) {
    const cx = ox + rng.int(5, TILE - 6);
    const cy = oy + rng.int(5, TILE - 6);
    const corners = rng.int(3, 5);
    const reach = rng.between(3, 7);
    ctx.beginPath();
    for (let c = 0; c < corners; c += 1) {
      const angle = (c / corners) * Math.PI * 2 + rng.between(0, 0.3);
      const far = reach * rng.between(0.55, 1.15);
      const px = cx + Math.cos(angle) * far;
      const py = cy + Math.sin(angle) * far * 0.85;
      if (c === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = rng.pick(amber);
    ctx.fill();
  }
  chips(ctx, ox, oy, ['#ffeaaa', '#ffd16d'], 8, rng, 1);
  bevel(ctx, ox, oy);
}

const PAINTERS = {
  [SLATE]: paintSlate,
  [CINDER]: paintCinder,
  [BLOOM]: paintBloom,
  [SUNSHARD]: paintSunshard,
};

/** Paint the whole atlas and hand the canvas back; the renderer makes it a texture. */
export function paintAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TILE;
  canvas.height = ROWS * TILE;
  const ctx = canvas.getContext('2d');
  layBase(ctx, canvas);

  for (const key of Object.keys(PAINTERS)) {
    const row = Number(key) - 1;
    FACE_COLUMNS.forEach((face, column) => {
      const rng = createRng(0x3c00 + row * 977 + column * 131);
      PAINTERS[key](ctx, column * TILE, row * TILE, face, rng);
    });
  }
  return canvas;
}

/**
 * The atlas rectangle of one face in UV space, v measured from the bottom. A half-texel inset
 * keeps a mip level from bleeding one tile into the next.
 */
export function tileUv(row, face) {
  const column = FACE_COLUMN[face] ?? FACE_COLUMN.side;
  const padU = 0.5 / (COLS * TILE);
  const padV = 0.5 / (ROWS * TILE);
  return {
    u0: column / COLS + padU,
    u1: (column + 1) / COLS - padU,
    v0: 1 - (row + 1) / ROWS + padV,
    v1: 1 - row / ROWS - padV,
  };
}
