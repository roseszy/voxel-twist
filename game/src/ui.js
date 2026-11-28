// The DOM side of the game: the title, pause, win and loss screens, plus the HUD — hearts, the
// sunshard tally, the tide clock, the hotbar, the surge pips and the compass to the nearest shard.
// This module only reads run state and writes text and classes; the markup lives in index.html.
import { BLOCKS, HOTBAR, RULES } from './config.js';
import { LOST, PAUSED, PLAYING, TITLE, WON } from './game.js';

const SWATCH = {
  [HOTBAR[0]]: 'linear-gradient(160deg, #93a2b4, #5c6a7c)',
  [HOTBAR[1]]: 'linear-gradient(160deg, #c08454, #6f432a)',
  [HOTBAR[2]]: 'linear-gradient(160deg, #7ff0cd, #2e8f7d)',
};

const pick = (id) => document.getElementById(id);
const clock = (seconds) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export function createUI(handlers) {
  const screens = {
    title: pick('screen-title'),
    pause: pick('screen-pause'),
    won: pick('screen-won'),
    lost: pick('screen-lost'),
  };
  const hud = pick('hud');
  const heartsBox = pick('hearts');
  const hotbar = pick('hotbar');
  const surgeBox = pick('surge-pips');
  const toast = pick('toast');
  const hint = pick('hint');
  const crosshair = pick('crosshair');
  const damage = pick('damage');
  const wash = pick('flipwash');
  const muteChip = pick('mute-chip');
  const arrow = pick('nearest-arrow');
  const arrowDistance = pick('nearest-distance');
  const tide = pick('tide');
  const tideFill = pick('tide-fill');
  const shardCount = pick('shard-count');
  const tideName = pick('tide-name');
  const tideClock = pick('tide-clock');
  const titleSeed = pick('title-seed');
  const titleBest = pick('title-best');
  const wonBest = pick('won-best');

  // Build the repeated bits once.
  const hearts = [];
  for (let i = 0; i < RULES.hearts; i += 1) {
    const heart = document.createElement('i');
    heartsBox.append(heart);
    hearts.push(heart);
  }

  const slots = HOTBAR.map((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.innerHTML = `<span class="key">${index + 1}</span><span class="count">0</span><span class="swatch"></span><span class="name">${BLOCKS[id].label}</span>`;
    slot.querySelector('.swatch').style.background = SWATCH[id];
    hotbar.append(slot);
    return { node: slot, count: slot.querySelector('.count') };
  });

  const pips = [];
  for (let i = 0; i < RULES.surgeMax; i += 1) {
    const pip = document.createElement('i');
    surgeBox.append(pip);
    pips.push(pip);
  }

  let shownScreen = null;
  const last = { hearts: -1, shards: -1, slot: -1, surges: -1, inventory: null, hint: null, toast: null };

  function showScreen(name) {
    if (shownScreen === name) return;
    shownScreen = name;
    Object.entries(screens).forEach(([key, node]) => node.classList.toggle('hidden', key !== name));
    hud.classList.toggle('hidden', name !== 'play' && name !== 'pause');
  }

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  // Clicking a menu is the only reliable way to get pointer lock back.
  screens.title.addEventListener('click', () => handlers.onStart());
  screens.won.addEventListener('click', () => handlers.onStart());
  screens.lost.addEventListener('click', () => handlers.onStart());
  screens.pause.addEventListener('click', () => handlers.onResume());

  function pointArrow(game) {
    const { run, player } = game;
    if (!run.nearest) {
      arrow.style.opacity = '0.2';
      arrow.style.transform = 'rotate(0deg)';
      text(arrowDistance, 'none');
      return;
    }
    const dx = run.nearest.shard.x + 0.5 - player.pos.x;
    const dz = run.nearest.shard.z + 0.5 - player.pos.z;
    const yaw = game.camera.yaw;
    const forward = dx * -Math.sin(yaw) + dz * -Math.cos(yaw);
    const right = dx * Math.cos(yaw) + dz * -Math.sin(yaw);
    const bearing = (Math.atan2(right, forward) * 180) / Math.PI;
    arrow.style.opacity = '1';
    arrow.style.transform = `rotate(${bearing.toFixed(1)}deg)`;
    text(arrowDistance, `${Math.round(run.nearest.distance)}m`);
  }

  function update(game, extras = {}) {
    const { run } = game;
    const best = extras.best ?? 0;
    const muted = Boolean(extras.muted);
    const mode = run.mode;

    showScreen(
      mode === TITLE ? 'title'
        : mode === PAUSED ? 'pause'
          : mode === WON ? 'won'
            : mode === LOST ? 'lost'
              : 'play',
    );

    if (mode === TITLE) {
      text(titleSeed, String(run.seed));
      text(titleBest, best > 0 ? String(best) : '—');
      return;
    }
    if (mode === WON) {
      text(pick('won-score'), String(run.score));
      text(pick('won-time'), clock(run.time));
      text(pick('won-flips'), String(run.flips));
      text(wonBest, best > 0 ? String(best) : '—');
      return;
    }
    if (mode === LOST) {
      text(pick('lost-shards'), `${run.shardCount}/${RULES.shardGoal}`);
      text(pick('lost-time'), clock(run.time));
      text(pick('lost-score'), String(run.score));
      return;
    }

    // ---- in play, or paused behind a still-visible HUD ----
    if (last.hearts !== run.hearts) {
      last.hearts = run.hearts;
      hearts.forEach((heart, i) => heart.classList.toggle('spent', i >= run.hearts));
    }
    if (last.shards !== run.shardCount) {
      last.shards = run.shardCount;
      text(shardCount, String(run.shardCount));
    }
    if (last.slot !== run.slot || last.inventory !== run.inventory) {
      last.slot = run.slot;
      last.inventory = run.inventory;
      slots.forEach((slot, i) => {
        const id = HOTBAR[i];
        text(slot.count, String(run.inventory[id] ?? 0));
        slot.node.classList.toggle('active', i === run.slot);
        slot.node.classList.toggle('empty', (run.inventory[id] ?? 0) <= 0);
      });
    }
    if (last.surges !== run.surges) {
      last.surges = run.surges;
      pips.forEach((pip, i) => pip.classList.toggle('spent', i >= run.surges));
    }

    const seconds = Math.max(0, Math.ceil(run.tide));
    text(tideClock, `${seconds}s`);
    text(tideName, run.gravityDown > 0 ? 'tide falling' : 'tide rising');
    const ratio = Math.max(0, Math.min(1, run.tide / RULES.tideSeconds));
    tideFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
    tide.classList.toggle('up', run.gravityDown < 0);
    tide.classList.toggle('warn', run.tide <= RULES.tideWarning);

    const message = run.messageTimer > 0 ? run.message : '';
    if (message !== last.toast) {
      last.toast = message;
      text(toast, message);
      toast.classList.toggle('show', message !== '');
    }

    if (run.hint !== last.hint) {
      last.hint = run.hint;
      hint.style.opacity = run.hint ? '1' : '0';
      hint.innerHTML = run.hint;
    }
    if (mode === PAUSED) hint.style.opacity = '0';

    crosshair.classList.toggle('on-target', Boolean(run.target));
    damage.style.opacity = String(Math.min(1, run.hurtFlash) * 0.85);
    wash.style.opacity = String(Math.min(1, run.flipFlash) * 0.7);
    muteChip.classList.toggle('show', muted);
    pointArrow(game);
  }

  return {
    update,
    showScreen,
    setBest(best) {
      text(titleBest, best > 0 ? String(best) : '—');
      text(wonBest, best > 0 ? String(best) : '—');
    },
  };
}
