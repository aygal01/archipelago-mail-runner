// audio.js — every sound is synthesised live with WebAudio oscillators and
// filtered noise: the engine's putter, slipstream wind, rain on the canopy,
// ring chimes, the stall horn, touchdown thumps and the post-office stamp
// of a completed delivery. No audio files, nothing to download.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.rainGain = null;
  }

  // Browsers only allow audio after a gesture, so the context is born on
  // the first key press or click and the loops start then.
  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(this.engineGain).connect(ctx.destination);
    this.engineOsc.start();
    engineOsc2.start();
    this.engineOsc2 = engineOsc2;

    // Wind and rain share one looping noise buffer at different bands.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const makeNoise = (type, freq) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
      return gain;
    };
    this.windGain = makeNoise('bandpass', 700);
    this.rainGain = makeNoise('highpass', 2600);
  }

  // Called every frame with the flight state; smooths toward targets so
  // the engine note glides instead of stepping.
  updateFlightAudio(throttle, speed, rain, airborne) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + throttle * 118 + speed * 0.22;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(airborne || throttle > 0.03 ? 0.028 + throttle * 0.05 : 0.012, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.09, speed * 0.0009), t, 0.15);
    this.rainGain.gain.setTargetAtTime(rain * 0.05, t, 0.3);
  }

  tone(freq, dur, type = 'sine', gain = 0.12, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  ringChime(combo) {
    const base = 660 * Math.pow(1.059, Math.min(combo, 12));
    this.tone(base, 0.34, 'sine', 0.14);
    this.tone(base * 1.5, 0.42, 'sine', 0.09, 0.06);
  }

  deliveryStamp() {
    this.tone(180, 0.16, 'triangle', 0.22, 0, 70);
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.11, 0.1 + i * 0.1));
  }

  touchdownThump(sink) {
    this.tone(96, 0.28, 'sine', Math.min(0.3, 0.08 + sink * 0.05), 0, 44);
  }

  stallHorn() {
    this.tone(392, 0.22, 'square', 0.045);
    this.tone(392, 0.22, 'square', 0.045, 0.26);
  }

  photoShutter() {
    this.tone(2400, 0.05, 'square', 0.06);
    this.tone(1500, 0.07, 'square', 0.05, 0.07);
  }

  cargoRelease() {
    this.tone(880, 0.5, 'sine', 0.08, 0, 330);
  }

  warningBeep() {
    this.tone(1180, 0.14, 'square', 0.05);
  }

  uiClick() {
    this.tone(740, 0.07, 'triangle', 0.07);
  }

  crashCrunch() {
    this.tone(70, 0.7, 'sawtooth', 0.24, 0, 30);
    this.tone(210, 0.4, 'square', 0.1, 0.05, 60);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ctx && muted) {
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      this.windGain.gain.setTargetAtTime(0, t, 0.05);
      this.rainGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }
}
