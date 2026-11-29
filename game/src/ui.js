// The DOM side of the game: the title, pause, win and loss screens, and the HUD with hearts,
// the live score, the shard tally, the tide clock, the hotbar, the surge charge and a compass
// to the nearest shard. It also raises the full-width banner that names the flip. It reads run
// state and writes text and classes; the markup lives in index.html.
import { BLOCKS, POCKETS, RUN } from './config.js';
import { LOST, PAUSED, PLAYING, TITLE, WON } from './game.js';

const SWATCH = {
  [POCKETS[0]]: 'linear-gradient(160deg, #93a2b4, #5c6a7c)',
  [POCKETS[1]]: 'linear-gradient(160deg, #c08454, #6f432a)',
  [POCKETS[2]]: 'linear-gradient(160deg, #7ff0cd, #2e8f7d)',
};

const byId = (id) => document.getElementById(id);
const clock = (seconds) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
const commas = (value) => String(Math.max(0, Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function createUI(handlers) {
  const screens = {
    title: byId('screen-title'),
    pause: byId('screen-pause'),
    won: byId('screen-won'),
    lost: byId('screen-lost'),
  };
  const hud = byId('hud');
  const heartsBox = byId('hearts');
  const hotbar = byId('hotbar');
  const surgeBox = byId('surge-pips');
  const toast = byId('toast');
  const hint = byId('hint');
  const crosshair = byId('crosshair');
  const damage = byId('damage');
  const wash = byId('flipwash');
  const banner = byId('flip-banner');
  const bannerWord = byId('flip-word');
  const bannerSub = byId('flip-sub');
  const muteChip = byId('mute-chip');
  const arrow = byId('nearest-arrow');
  const arrowDistance = byId('nearest-distance');
  const tide = byId('tide');
  const tideFill = byId('tide-fill');
  const shardCount = byId('shard-count');
  const tideName = byId('tide-name');
  const tideClock = byId('tide-clock');
  const scoreLive = byId('score-live');
  const bonusLive = byId('bonus-live');
  const surgeCharge = byId('surge-charge');
  const titleSeed = byId('title-seed');
  const titleBest = byId('title-best');
  const wonBest = byId('won-best');

  // Build the repeated pieces once.
  const hearts = [];
  for (let i = 0; i < RUN.hearts; i += 1) {
    const heart = document.createElement('i');
    heartsBox.append(heart);
    hearts.push(heart);
  }

  const slots = POCKETS.map((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.innerHTML = `<span class="key">${index + 1}</span><span class="count">0</span><span class="swatch"></span><span class="name">${BLOCKS[id].code}</span>`;
    slot.querySelector('.swatch').style.background = SWATCH[id];
    hotbar.append(slot);
    return { node: slot, count: slot.querySelector('.count') };
  });

  const pips = [];
  for (let i = 0; i < RUN.maxSurges; i += 1) {
    const pip = document.createElement('i');
    surgeBox.append(pip);
    pips.push(pip);
  }

  let shown = null;
  const seen = {
    hearts: -1, shards: -1, slot: -1, surges: -1, bag: '', tip: null, toast: null,
    score: -1, bonus: -1, banner: false, timed: null, charge: -1,
  };

  function showScreen(name) {
    if (shown === name) return;
    shown = name;
    Object.entries(screens).forEach(([key, node]) => node.classList.toggle('hidden', key !== name));
    hud.classList.toggle('hidden', name !== 'play' && name !== 'pause');
  }

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  // Clicking a menu is the only dependable way to get pointer lock back.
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

  function raiseBanner(game) {
    const { run } = game;
    const on = run.bannerLeft > 0 && run.mode === PLAYING;
    if (seen.banner === on) return;
    seen.banner = on;
    banner.classList.toggle('show', on);
    if (!on) return;
    banner.classList.toggle('up', run.down < 0);
    text(bannerWord, run.flipReason === 'surge' ? 'YOU CALLED THE TIDE' : 'THE TIDE TURNS');
    text(bannerSub, run.down < 0 ? 'gravity falls up' : 'gravity falls down');
  }

  function update(game, extras = {}) {
    const { run } = game;
    const best = extras.best ?? 0;
    const muted = Boolean(extras.muted);

    showScreen(
      run.mode === TITLE ? 'title'
        : run.mode === PAUSED ? 'pause'
          : run.mode === WON ? 'won'
            : run.mode === LOST ? 'lost'
              : 'play',
    );

    if (run.mode === TITLE) {
      text(titleSeed, String(run.seed));
      text(titleBest, best > 0 ? commas(best) : '—');
      return;
    }
    if (run.mode === WON) {
      text(byId('won-score'), commas(run.score));
      text(byId('won-time'), clock(run.elapsed));
      text(byId('won-flips'), String(run.flips));
      text(byId('won-bonus'), commas(run.bonus));
      text(wonBest, best > 0 ? commas(best) : '—');
      return;
    }
    if (run.mode === LOST) {
      text(byId('lost-shards'), `${run.carried}/${RUN.shards}`);
      text(byId('lost-time'), clock(run.elapsed));
      text(byId('lost-score'), commas(run.score));
      text(byId('lost-bonus'), commas(run.bonus));
      return;
    }

    // ---- in play, or paused behind a still-visible HUD ----
    if (seen.hearts !== run.hearts) {
      seen.hearts = run.hearts;
      hearts.forEach((heart, i) => heart.classList.toggle('spent', i >= run.hearts));
    }
    if (seen.shards !== run.carried) {
      seen.shards = run.carried;
      text(shardCount, String(run.carried));
    }
    if (seen.score !== run.score) {
      seen.score = run.score;
      text(scoreLive, commas(run.score));
    }
    if (seen.bonus !== run.bonus) {
      seen.bonus = run.bonus;
      text(bonusLive, run.bonus > 0 ? `+${commas(run.bonus)} bonus` : '');
    }
    // The bag is mutated in place, so compare its contents rather than its identity.
    const bagKey = POCKETS.map((id) => run.bag[id] ?? 0).join(',');
    if (seen.slot !== run.slot || seen.bag !== bagKey) {
      seen.slot = run.slot;
      seen.bag = bagKey;
      slots.forEach((slot, i) => {
        const held = run.bag[POCKETS[i]] ?? 0;
        text(slot.count, String(held));
        slot.node.classList.toggle('active', i === run.slot);
        slot.node.classList.toggle('empty', held <= 0);
      });
    }
    if (seen.surges !== run.surges) {
      seen.surges = run.surges;
      pips.forEach((pip, i) => pip.classList.toggle('spent', i >= run.surges));
    }
    if (seen.charge !== run.charge) {
      seen.charge = run.charge;
      text(surgeCharge, run.surges >= RUN.maxSurges ? 'full' : `${run.charge}/${RUN.perSurge}`);
    }

    text(tideClock, `${Math.max(0, Math.ceil(run.tideLeft))}s`);
    text(tideName, run.down > 0 ? 'tide falling' : 'tide rising');
    const ratio = Math.max(0, Math.min(1, run.tideLeft / RUN.tide));
    tideFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
    tide.classList.toggle('up', run.down < 0);
    tide.classList.toggle('warn', run.tideLeft <= RUN.warn);
    const timed = run.sinceFlip <= RUN.timed && run.flips > 0;
    if (seen.timed !== timed) {
      seen.timed = timed;
      tide.classList.toggle('timed', timed);
    }

    const note = run.noteLeft > 0 ? run.note : '';
    if (note !== seen.toast) {
      seen.toast = note;
      text(toast, note);
      toast.classList.toggle('show', note !== '');
    }

    if (run.tip !== seen.tip) {
      seen.tip = run.tip;
      hint.style.opacity = run.tip ? '1' : '0';
      hint.innerHTML = run.tip;
    }
    if (run.mode === PAUSED) hint.style.opacity = '0';

    crosshair.classList.toggle('on-target', Boolean(run.aim));
    damage.style.opacity = String(Math.min(1, run.hurtFlash) * 0.85);
    wash.style.opacity = String(Math.min(1, run.flipFlash) * 0.7);
    wash.classList.toggle('up', run.down < 0);
    muteChip.classList.toggle('show', muted);
    raiseBanner(game);
    pointArrow(game);
  }

  return {
    update,
    showScreen,
    setBest(best) {
      text(titleBest, best > 0 ? commas(best) : '—');
      text(wonBest, best > 0 ? commas(best) : '—');
    },
  };
}
