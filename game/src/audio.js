// Sound, all of it generated at run time with WebAudio. No files, no fetch: a drone for the sky,
// wind in the gap between the islands, and short synthesised hits for everything the player does.
// Browsers only allow audio after a gesture, so every call is a silent no-op until unlock().
import { CINDER, SHARD } from './config.js';

export function createAudio() {
  let ctx = null;
  let output = null;
  let bedFilter = null;
  let droneA = null;
  let droneB = null;
  let noise = null;
  let enabled = false;
  let muted = false;

  function buildNoise() {
    const frames = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Create the context and the ambient bed. Safe to call on every click. */
  function unlock() {
    if (enabled) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    try {
      ctx = new AudioCtor();
    } catch {
      return;
    }
    enabled = true;
    noise = buildNoise();

    output = ctx.createGain();
    output.gain.value = muted ? 0 : 0.6;
    output.connect(ctx.destination);

    // The bed: two low oscillators through a slow lowpass, plus a breath of wind.
    bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.value = 300;
    bedFilter.Q.value = 3;
    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.0001;
    bedFilter.connect(bedGain).connect(output);
    bedGain.gain.setTargetAtTime(0.55, ctx.currentTime, 1.8);

    droneA = ctx.createOscillator();
    droneA.type = 'sawtooth';
    droneA.frequency.value = 55;
    const gainA = ctx.createGain();
    gainA.gain.value = 0.055;
    droneA.connect(gainA).connect(bedFilter);
    droneA.start();

    droneB = ctx.createOscillator();
    droneB.type = 'sine';
    droneB.frequency.value = 82.4;
    const gainB = ctx.createGain();
    gainB.gain.value = 0.08;
    droneB.connect(gainB).connect(bedFilter);
    droneB.start();

    // A very slow breath on the filter, so the drone never sits still.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 110;
    lfo.connect(lfoDepth).connect(bedFilter.frequency);
    lfo.start();

    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.8;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.03;
    wind.connect(windFilter).connect(windGain).connect(output);
    wind.start();
  }

  /** A pitched blip with an optional glide. */
  function blip(freq, options = {}) {
    if (!ctx) return;
    const { to = freq, kind = 'sine', duration = 0.15, gain = 0.15, delay = 0 } = options;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();
    osc.type = kind;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, to), start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, duration * 0.3));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(envelope).connect(output);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  /** A filtered noise hit: grit, wind, impact. */
  function burst(options = {}) {
    if (!ctx) return;
    const { duration = 0.1, gain = 0.15, freq = 800, kind = 'lowpass', q = 0.9, delay = 0, sweep = 0 } = options;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = kind;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, start);
    if (sweep !== 0) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freq + sweep), start + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(envelope).connect(output);
    source.start(start);
    source.stop(start + duration + 0.03);
  }

  return {
    unlock,
    get muted() {
      return muted;
    },
    setMuted(value) {
      muted = Boolean(value);
      if (output && ctx) output.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.04);
    },

    /** A block breaks: a chip of noise and a low thud depending on what it was. */
    dig(id) {
      const base = id === SHARD ? 880 : id === CINDER ? 430 : 270;
      burst({ duration: 0.085, gain: 0.15, freq: base, sweep: -200 });
      blip(base * 0.5, { to: base * 0.34, kind: 'square', duration: 0.07, gain: 0.045 });
      if (id === SHARD) {
        blip(1320, { duration: 0.5, gain: 0.05, kind: 'sine' });
      }
    },

    place() {
      burst({ duration: 0.07, gain: 0.09, freq: 460 });
      blip(185, { to: 108, kind: 'triangle', duration: 0.1, gain: 0.11 });
    },

    step() {
      burst({ duration: 0.045, gain: 0.03, freq: 330 });
    },

    land() {
      burst({ duration: 0.12, gain: 0.11, freq: 230 });
      blip(118, { to: 68, duration: 0.1, gain: 0.09 });
    },

    pickup() {
      [784, 1175, 1568].forEach((freq, i) => blip(freq, { kind: 'triangle', duration: 0.22 + i * 0.06, gain: 0.12 - i * 0.02, delay: i * 0.085 }));
      burst({ duration: 0.5, gain: 0.035, freq: 3400, kind: 'highpass', delay: 0.04 });
    },

    flip() {
      // A rising swell under a low boom: the whole sky rolling over.
      burst({ duration: 1.2, gain: 0.1, freq: 130, sweep: 1700, kind: 'bandpass', q: 1.4 });
      blip(40, { to: 66, kind: 'sawtooth', duration: 1.1, gain: 0.14 });
      blip(210, { to: 840, duration: 0.95, gain: 0.055, delay: 0.1 });
    },

    warn() {
      blip(660, { duration: 0.1, gain: 0.05 });
      blip(660, { duration: 0.1, gain: 0.05, delay: 0.17 });
    },

    hurt() {
      burst({ duration: 0.35, gain: 0.18, freq: 320, sweep: -220 });
      blip(175, { to: 52, kind: 'sawtooth', duration: 0.4, gain: 0.16 });
    },

    win() {
      [523, 659, 784, 1046, 1318].forEach((freq, i) => blip(freq, { kind: 'triangle', duration: 0.75, gain: 0.11, delay: i * 0.1 }));
      burst({ duration: 1.4, gain: 0.04, freq: 4200, kind: 'highpass', delay: 0.25 });
    },

    lose() {
      [392, 330, 262, 196].forEach((freq, i) => blip(freq, { to: freq * 0.94, kind: 'triangle', duration: 0.55, gain: 0.12, delay: i * 0.17 }));
      burst({ duration: 0.9, gain: 0.07, freq: 210, sweep: -160 });
    },

    /** The bed leans brighter and slightly out of tune when the world is upside down. */
    setTide(gravityDown) {
      if (!ctx || !bedFilter) return;
      bedFilter.frequency.setTargetAtTime(gravityDown > 0 ? 320 : 540, ctx.currentTime, 1.3);
      if (droneA) droneA.detune.setTargetAtTime(gravityDown > 0 ? 0 : 34, ctx.currentTime, 1.3);
      if (droneB) droneB.detune.setTargetAtTime(gravityDown > 0 ? 0 : -34, ctx.currentTime, 1.3);
    },
  };
}
