// Boot and the loop. Parse the address, build the world from its seed, then either play (fixed
// simulation ticks under a free-running render) or stage the ?shot= scene and raise
// window.__shotReady once it has actually painted.
import { STORAGE, TICK } from './config.js';
import { seeded } from './random.js';
import { createGame, LOST, PAUSED, PLAYING, TITLE, WON } from './game.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const requestedSeed = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(requestedSeed) ? requestedSeed : Math.floor(Math.random() * 0xffffffff);
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const audio = createAudio();
let renderer;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  document.getElementById('fatal').style.display = 'flex';
  throw error;
}
const game = createGame(seeded(seed), seed);
const input = createInput(canvas);

function storedNumber(key, fallback) {
  try {
    const value = Number.parseInt(window.localStorage.getItem(key) ?? '', 10);
    return Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

let best = storedNumber(STORAGE.best, 0);
let muted = storedNumber(STORAGE.mute, 0) === 1;
audio.setMuted(muted);

function rememberBest() {
  if (game.run.score <= best) return;
  best = game.run.score;
  try {
    window.localStorage.setItem(STORAGE.best, String(best));
  } catch {
    // Storage can be denied; the best then lasts this visit only.
  }
}

const ui = createUI({
  onStart() {
    audio.unlock();
    audio.setTide(1);
    game.begin();
    input.resetLook();
    input.lock();
    ui.setBest(best);
  },
  onResume() {
    audio.unlock();
    game.run.mode = PLAYING;
    input.lock();
  },
});

ui.setBest(best);

canvas.addEventListener('click', () => {
  const mode = game.run.mode;
  if (mode === TITLE || mode === WON || mode === LOST) {
    audio.unlock();
    game.begin();
    input.resetLook();
    input.lock();
  } else if (mode === PAUSED) {
    game.run.mode = PLAYING;
    input.lock();
  } else if (!input.locked) {
    input.lock();
  }
});

function toggleMute() {
  muted = !muted;
  audio.setMuted(muted);
  try {
    window.localStorage.setItem(STORAGE.mute, muted ? '1' : '0');
  } catch {
    // Ignore storage failures.
  }
}

/** Translate rule events into sound. The renderer does the visible half. */
function hear(event) {
  switch (event.type) {
    case 'break': audio.dig(event.id); break;
    case 'place': audio.place(); break;
    case 'step': audio.step(); break;
    case 'land': if (event.speed > 4) audio.land(); break;
    case 'pickup': audio.pickup(); break;
    case 'flip':
      audio.flip();
      audio.setTide(game.run.gravityDown);
      break;
    case 'warn': audio.warn(); break;
    case 'hurt': audio.hurt(); break;
    case 'win':
      audio.win();
      rememberBest();
      break;
    case 'lose':
      audio.lose();
      rememberBest();
      break;
    default: break;
  }
}

// ------------------------------------------------------------------ screenshot mode
function runShot(name) {
  stageShot(name, game);
  ui.update(game, { best, muted });
  let painted = 0;
  const paint = () => {
    renderer.draw(game, 1 / 60);
    ui.update(game, { best, muted });
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

// ------------------------------------------------------------------ play loop
function playLoop() {
  let accumulator = 0;
  let previous = performance.now();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.run.mode === PLAYING) game.run.mode = PAUSED;
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min((now - previous) / 1000, 0.25);
    previous = now;
    const edge = input.consume();

    if (edge.mute) toggleMute();
    if (edge.pause && game.run.mode === PLAYING) game.run.mode = PAUSED;
    if (edge.restart && game.run.mode !== PLAYING && game.run.mode !== TITLE) {
      game.begin();
      input.resetLook();
      input.lock();
    }

    if (game.run.mode === PLAYING) {
      accumulator = Math.min(accumulator + elapsed, 0.2);
      const move = input.move();
      const base = {
        forward: move.forward,
        strafe: move.strafe,
        yaw: input.yaw,
        pitch: input.pitch,
        sprint: input.sprinting(),
        digHeld: input.digHeld,
        placeHeld: input.placeHeld,
        jump: edge.jump,
        dig: edge.dig,
        place: edge.place,
        flip: edge.flip,
        slot: -1,
      };
      if (edge.slot >= 0) base.slot = edge.slot;
      else if (edge.wheel !== 0) {
        const count = 3;
        base.slot = ((game.run.slot + edge.wheel) % count + count) % count;
      }
      let first = true;
      while (accumulator >= TICK) {
        // One-shot presses belong to the first tick of the frame only.
        game.step(TICK, first ? base : { ...base, jump: false, dig: false, place: false, flip: false, slot: -1 });
        first = false;
        accumulator -= TICK;
      }
    } else {
      accumulator = 0;
    }

    for (const event of game.drainEvents()) {
      renderer.handleEvent(event);
      hear(event);
    }
    renderer.draw(game, elapsed);
    ui.update(game, { best, muted });
  }

  requestAnimationFrame(frame);
}

if (shotName) runShot(shotName);
else playLoop();

// A handle for the curious, and for the screenshot tool.
window.__upheaval = { game, renderer, input, audio, ui, seed };
