// Boot and the loop. Read the address, build the world from its seed, then either play — fixed
// simulation ticks under a free-running picture — or stage the ?shot= scene and raise
// window.__shotReady once it has actually painted.
import { STORE, TICK } from './config.js';
import { createGame, LOST, PAUSED, PLAYING, TITLE, WON } from './game.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const asked = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(asked) ? asked : Math.floor(Math.random() * 0xffffffff);
const shot = params.get('shot');

const canvas = document.getElementById('view');
const audio = createAudio();
let renderer;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  document.getElementById('fatal').style.display = 'flex';
  throw error;
}
const game = createGame(seed);
const input = createInput(canvas);

function storedNumber(key, fallback) {
  try {
    const value = Number.parseInt(window.localStorage.getItem(key) ?? '', 10);
    return Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

let best = storedNumber(STORE.best, 0);
let muted = storedNumber(STORE.mute, 0) === 1;
audio.setMuted(muted);

/** Remember a new best score, if it is one. */
function keepBest() {
  if (game.run.score <= best) return;
  best = game.run.score;
  try {
    window.localStorage.setItem(STORE.best, String(best));
  } catch {
    // Storage can be denied; the best then lives for this visit only.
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
    audio.setTide(1);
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
    window.localStorage.setItem(STORE.mute, muted ? '1' : '0');
  } catch {
    // Storage failures are not worth a broken game.
  }
}

/** Turn rule events into sound. The renderer handles the visible half. */
function hear(event) {
  switch (event.type) {
    case 'break': audio.dig(event.id); break;
    case 'place': audio.place(); break;
    case 'step': audio.step(); break;
    case 'land': if (event.speed > 4) audio.land(); break;
    case 'pickup': audio.pickup(); break;
    case 'bonus': audio.bonus(); break;
    case 'flip':
      audio.flip();
      audio.setTide(game.run.down);
      break;
    case 'warn': audio.warn(); break;
    case 'hurt': audio.hurt(); break;
    case 'win':
      audio.win();
      keepBest();
      break;
    case 'lose':
      audio.lose();
      keepBest();
      break;
    default: break;
  }
}

// ------------------------------------------------------------------ screenshot staging
function runShot(name) {
  stageShot(name, game);
  ui.update(game, { best, muted });
  let painted = 0;
  const paint = () => {
    renderer.draw(game, 1 / 60);
    ui.update(game, { best, muted });
    painted += 1;
    // A couple of real frames, so the picture and the HUD have settled.
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

// ------------------------------------------------------------------ the play loop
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
      const controls = {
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
      if (edge.slot >= 0) controls.slot = edge.slot;
      else if (edge.wheel !== 0) controls.slot = ((game.run.slot + edge.wheel) % 3 + 3) % 3;
      let first = true;
      while (accumulator >= TICK) {
        // One-shot presses belong to the first tick of the frame only.
        game.step(TICK, first ? controls : { ...controls, jump: false, dig: false, place: false, flip: false, slot: -1 });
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

if (shot) runShot(shot);
else playLoop();

// A handle for the curious, and for the screenshot tool.
window.__upheaval = { game, renderer, input, audio, ui, seed };
