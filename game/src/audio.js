// Every sound in UPHEAVAL is made here at run time: a sky drone, wind in the gap, and short hits
// for mining, building, footsteps, pickups, bonus shards and the tide turning. Nothing is fetched.
// Browsers only allow audio after a gesture, so every call is a silent no-op until unlock().
const SUNSHARD_ID = 4;

export function createAudio() {
  let ctx = null;
  let master = null;
  let tideFilter = null;
  let lowVoice = null;
  let highVoice = null;
  let noise = null;
  let ready = false;
  let muted = false;

  function buildNoise() {
    const frames = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Make the context and the ambient bed. Safe to call on every click. */
  function unlock() {
    if (ready) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try {
      ctx = new Ctor();
    } catch {
      return;
    }
    ready = true;
    noise = buildNoise();

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);

    // The bed: two low voices through a slow filter, and a breath of wind on top.
    tideFilter = ctx.createBiquadFilter();
    tideFilter.type = 'lowpass';
    tideFilter.frequency.value = 300;
    tideFilter.Q.value = 3;
    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.0001;
    tideFilter.connect(bedGain).connect(master);
    bedGain.gain.setTargetAtTime(0.55, ctx.currentTime, 1.8);

    lowVoice = ctx.createOscillator();
    lowVoice.type = 'sawtooth';
    lowVoice.frequency.value = 55;
    const lowGain = ctx.createGain();
    lowGain.gain.value = 0.055;
    lowVoice.connect(lowGain).connect(tideFilter);
    lowVoice.start();

    highVoice = ctx.createOscillator();
    highVoice.type = 'sine';
    highVoice.frequency.value = 82.4;
    const highGain = ctx.createGain();
    highGain.gain.value = 0.08;
    highVoice.connect(highGain).connect(tideFilter);
    highVoice.start();

    const breath = ctx.createOscillator();
    breath.frequency.value = 0.05;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 110;
    breath.connect(breathDepth).connect(tideFilter.frequency);
    breath.start();

    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.8;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.03;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();
  }

  /** A pitched blip, optionally gliding to another pitch. */
  function blip(from, options = {}) {
    if (!ctx) return;
    const { to = from, wave = 'sine', length = 0.15, level = 0.15, delay = 0 } = options;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, to), start + length);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + Math.min(0.02, length * 0.3));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(envelope).connect(master);
    osc.start(start);
    osc.stop(start + length + 0.03);
  }

  /** A filtered noise hit: grit, wind, impact. */
  function knock(options = {}) {
    if (!ctx) return;
    const { length = 0.1, level = 0.15, hz = 800, shape = 'lowpass', q = 0.9, delay = 0, glide = 0 } = options;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = shape;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(hz, start);
    if (glide !== 0) filter.frequency.exponentialRampToValueAtTime(Math.max(40, hz + glide), start + length);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(level, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(envelope).connect(master);
    source.start(start);
    source.stop(start + length + 0.03);
  }

  return {
    unlock,

    get muted() {
      return muted;
    },

    setMuted(value) {
      muted = Boolean(value);
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.04);
    },

    /** A block breaks: a chip of noise and a low thud, pitched by what it was. */
    dig(id) {
      const base = id === SUNSHARD_ID ? 880 : id === 2 ? 430 : 270;
      knock({ length: 0.085, level: 0.15, hz: base, glide: -200 });
      blip(base * 0.5, { to: base * 0.34, wave: 'square', length: 0.07, level: 0.045 });
      if (id === SUNSHARD_ID) blip(1320, { length: 0.5, level: 0.05 });
    },

    place() {
      knock({ length: 0.07, level: 0.09, hz: 460 });
      blip(185, { to: 108, wave: 'triangle', length: 0.1, level: 0.11 });
    },

    step() {
      knock({ length: 0.045, level: 0.03, hz: 330 });
    },

    land() {
      knock({ length: 0.12, level: 0.11, hz: 230 });
      blip(118, { to: 68, length: 0.1, level: 0.09 });
    },

    pickup() {
      [784, 1175, 1568].forEach((hz, i) =>
        blip(hz, { wave: 'triangle', length: 0.22 + i * 0.06, level: 0.12 - i * 0.02, delay: i * 0.085 }),
      );
      knock({ length: 0.5, level: 0.035, hz: 3400, shape: 'highpass', delay: 0.04 });
    },

    /** A rim or tide-timed shard: a brighter, higher answer on top of the pickup. */
    bonus() {
      [1046, 1318, 1568, 2093].forEach((hz, i) =>
        blip(hz, { wave: 'sine', length: 0.3, level: 0.085, delay: 0.06 + i * 0.07 }),
      );
      knock({ length: 0.6, level: 0.03, hz: 5200, shape: 'highpass', delay: 0.08 });
    },

    /** The whole sky rolling over: a deep boom, a rising sweep, and a shimmer at the peak. */
    flip() {
      knock({ length: 1.35, level: 0.12, hz: 110, glide: 1900, shape: 'bandpass', q: 1.4 });
      blip(38, { to: 72, wave: 'sawtooth', length: 1.2, level: 0.16 });
      blip(210, { to: 880, length: 1.05, level: 0.06, delay: 0.1 });
      blip(1046, { to: 1568, wave: 'sine', length: 0.7, level: 0.045, delay: 0.55 });
      knock({ length: 0.5, level: 0.04, hz: 4800, shape: 'highpass', delay: 0.62 });
    },

    warn() {
      blip(660, { length: 0.1, level: 0.05 });
      blip(660, { length: 0.1, level: 0.05, delay: 0.17 });
    },

    hurt() {
      knock({ length: 0.35, level: 0.18, hz: 320, glide: -220 });
      blip(175, { to: 52, wave: 'sawtooth', length: 0.4, level: 0.16 });
    },

    win() {
      [523, 659, 784, 1046, 1318].forEach((hz, i) =>
        blip(hz, { wave: 'triangle', length: 0.75, level: 0.11, delay: i * 0.1 }),
      );
      knock({ length: 1.4, level: 0.04, hz: 4200, shape: 'highpass', delay: 0.25 });
    },

    lose() {
      [392, 330, 262, 196].forEach((hz, i) =>
        blip(hz, { to: hz * 0.94, wave: 'triangle', length: 0.55, level: 0.12, delay: i * 0.17 }),
      );
      knock({ length: 0.9, level: 0.07, hz: 210, glide: -160 });
    },

    /** The bed leans brighter and a little out of tune while the world is upside down. */
    setTide(down) {
      if (!ctx || !tideFilter) return;
      tideFilter.frequency.setTargetAtTime(down > 0 ? 320 : 540, ctx.currentTime, 1.3);
      if (lowVoice) lowVoice.detune.setTargetAtTime(down > 0 ? 0 : 34, ctx.currentTime, 1.3);
      if (highVoice) highVoice.detune.setTargetAtTime(down > 0 ? 0 : -34, ctx.currentTime, 1.3);
    },
  };
}
