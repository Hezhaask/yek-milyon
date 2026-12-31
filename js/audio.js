/**
 * بزوێنەری دەنگ — هەموو دەنگەکان ڕاستەوخۆ بە Web Audio دروست دەکرێن.
 * هیچ فایلێکی دەنگیی دەرەکی بەکار نایەت، بۆیە هیچ مافێکی کەسی تر لەئارادا نییە.
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.muted = false;
    this.mode = 'full'; // full | fx
    this.bed = null;
    this.bedWanted = null;
    this.plain = false; // true: بێ مۆسیقا
  }

  configure({ volume, muted, mode }) {
    if (volume !== undefined) this.volume = clamp(Number(volume) || 0, 0, 1);
    if (muted !== undefined) this.muted = !!muted;
    if (mode !== undefined && mode !== this.mode) {
      this.mode = mode;
      if (mode === 'fx') this.#stopBedNodes(0.3);
      else if (this.bedWanted !== null) this.startBed(this.bedWanted);
    }
    if (this.ctx) this.master.gain.setTargetAtTime(this.#level(), this.ctx.currentTime, 0.03);
  }

  #level() { return this.muted ? 0 : this.volume ** 1.5; }

  /** دەبێت لەناو کرتەی بەکارهێنەردا بانگ بکرێت (مەرجی Safari و Chrome). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* پشتگیری نەکراوە */ }
      this.ctx = new AC();
      this.#buildGraph();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else this.ctx.resume().catch(() => {});
      });
      // iOS دوای پەیوەندیی تەلەفۆنی دەنگەکە ڕادەگرێت؛ بە کرتەی دواتر دەگەڕێتەوە
      document.addEventListener('pointerdown', () => {
        if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      });
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  #buildGraph() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.#level();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
    this.master.connect(comp).connect(c.destination);

    this.dry = c.createGain(); this.dry.connect(this.master);
    // هۆڵی ستۆدیۆ: دەنگدانەوەیەکی دروستکراو
    const len = Math.floor(c.sampleRate * 2.8);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
    }
    const conv = c.createConvolver(); conv.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.32;
    this.send = c.createGain(); this.send.connect(conv); conv.connect(wet).connect(this.master);

    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = n.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = n;
  }

  get ready() { return !!this.ctx && this.ctx.state !== 'closed'; }

  #out(node, wet = 0.5, dest) {
    if (dest) { node.connect(dest); return; }
    node.connect(this.dry);
    if (wet > 0) { const s = this.ctx.createGain(); s.gain.value = wet; node.connect(s).connect(this.send); }
  }

  /** دەنگێکی تۆنی لەگەڵ envelope */
  tone(f, at, dur, { type = 'sine', gain = 0.2, attack = 0.01, to = null, cutoff = null, wet = 0.5, detune = 0, dest } = {}) {
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let last = o;
    if (cutoff) {
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
      lp.frequency.setValueAtTime(cutoff, t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.35), t + dur);
      o.connect(lp); last = lp;
    }
    last.connect(g);
    this.#out(g, wet, dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(at, dur, { from = 800, to = 4000, q = 1, gain = 0.15, attack = 0.02, type = 'bandpass', wet = 0.5, dest } = {}) {
    const c = this.ctx, t = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g); this.#out(g, wet, dest);
    s.start(t); s.stop(t + dur + 0.05);
  }

  /** لێدانی دەفی گەورە */
  boom(at = 0, gain = 0.6, f = 95, dest) {
    this.tone(f, at, 0.9, { to: 34, gain, attack: 0.004, wet: 0.5, dest });
    this.noise(at, 0.12, { from: 900, to: 200, gain: gain * 0.25, attack: 0.003, dest });
  }

  bell(f, at, dur = 1.6, gain = 0.16) {
    [[1, 1], [2.01, 0.45], [3.02, 0.2], [4.6, 0.09]].forEach(([m, a]) =>
      this.tone(f * m, at, dur / Math.sqrt(m), { gain: gain * a, attack: 0.004, wet: 0.9 }));
  }

  brass(midis, at, dur, gain = 0.09) {
    midis.forEach((m) => [-7, 6].forEach((d) =>
      this.tone(hz(m), at, dur, { type: 'sawtooth', gain, attack: 0.05, cutoff: 2600, detune: d, wet: 0.7 })));
  }

  play(name, arg) {
    if (!this.ready) return;
    try { (this.plain ? this.plainCues : this.cues)[name]?.call(this, arg); } catch (e) { console.warn('audio', name, e); }
  }

  /** چەپڵەی ئامادەبووان: تەنها دەنگی خاو، بێ ئاواز */
  applause(at, dur, gain = 0.05) {
    for (let t = 0; t < dur; t += 0.022 + Math.random() * 0.03) {
      const fade = Math.min(1, t * 3) * Math.min(1, (dur - t) * 1.2);
      this.noise(at + t, 0.045, { from: 900 + Math.random() * 1400, to: 700, q: 1.2, gain: Math.max(0.002, gain * fade * (0.5 + Math.random())), attack: 0.002, wet: 0.35 });
    }
  }
  click(at = 0, f = 2100, gain = 0.12) { this.noise(at, 0.035, { from: f, to: f * 0.8, q: 5, gain: gain * 2.2, attack: 0.001, wet: 0.12 }); }
  whoosh(at = 0, dur = 0.7, up = true, gain = 0.16) { this.noise(at, dur, { from: up ? 260 : 3600, to: up ? 3600 : 240, gain, attack: up ? dur * 0.75 : 0.03 }); }
  /** لێدانێکی نەرم و گەرم، بەبێ لێواری تیژ؛ لەسەر بڵندگۆی مۆبایلیش دەبیسترێت */
  heart(at = 0, gain = 0.3) { this.tone(128, at, 0.24, { to: 62, gain, attack: 0.022, wet: 0.35 }); this.tone(190, at, 0.13, { to: 95, gain: gain * 0.3, attack: 0.02, wet: 0.3 }); }
  thud(at = 0, gain = 0.5) { this.tone(78, at, 0.32, { to: 40, gain, attack: 0.004, wet: 0.25 }); this.noise(at, 0.07, { from: 500, to: 160, gain: gain * 0.3, attack: 0.002 }); }

  /** دەنگەکانی وەشانی بێ مۆسیقا: کرتە، با، کاتژمێر و چەپڵە. نە ئاواز، نە ئاکۆرد، نە پاشبنەما. */
  plainCues = {
    ui() { this.click(); },
    intro() { this.whoosh(0, 1.8, true, 0.2); this.thud(1.8, 0.55); this.applause(1.9, 3.2, 0.05); },
    question() { this.whoosh(0, 0.8); this.thud(0.85, 0.4); },
    option() { this.whoosh(0, 0.16, true, 0.07); this.click(0.1, 1500, 0.08); },
    select() { this.click(0, 1300, 0.16); this.click(0.07, 1900, 0.12); },
    /** چاوەڕوانیی وەڵام: لێدانی نەرمی دڵ لەگەڵ هەوایەکی هێواش، بێ تەقەتەقی کاتژمێر */
    lock(seconds = 2.5) {
      this.noise(0, seconds + 0.2, { from: 220, to: 620, q: 0.7, gain: 0.05, attack: seconds * 0.85, type: 'lowpass', wet: 0.6 });
      for (let t = 0.05, gap = 0.86; t < seconds - 0.15; t += gap, gap = Math.max(0.6, gap * 0.95)) { this.heart(t, 0.34); this.heart(t + 0.2, 0.2); }
    },
    correct() { this.whoosh(0, 0.35); this.click(0.33, 2600, 0.14); this.applause(0.35, 1.9, 0.055); },
    wrong() { this.thud(0, 0.7); this.whoosh(0.05, 1.1, false, 0.2); this.thud(0.4, 0.45); },
    haven() { this.whoosh(0, 0.5); this.thud(0.5, 0.5); this.applause(0.5, 2.6, 0.075); },
    million() { this.whoosh(0, 1.3, true, 0.22); this.thud(1.3, 0.7); this.applause(1.3, 7, 0.09); },
    gameover() { this.whoosh(0, 0.9, false, 0.13); this.applause(0.7, 2.4, 0.045); },
    lifeline() { this.whoosh(0, 0.45, true, 0.13); this.click(0.42, 1800, 0.12); },
    eliminate() { this.whoosh(0, 0.4, false, 0.2); this.thud(0.05, 0.35); },
    ring() { this.cues.ring.call(this); },
    tick() { this.click(0, 2000, 0.16); },
  };

  cues = {
    ui() { this.tone(660, 0, 0.09, { gain: 0.09, wet: 0.2 }); },

    intro() {
      this.noise(0, 2.2, { from: 200, to: 5200, gain: 0.16, attack: 1.9 });
      this.tone(hz(26), 0, 3.2, { type: 'sawtooth', gain: 0.12, attack: 1.8, cutoff: 500 });
      this.boom(2.1, 0.8);
      this.brass([50, 57, 62, 65], 2.12, 1.3);
      this.brass([48, 55, 60, 64], 3.2, 1.1);
      this.boom(3.2, 0.5); this.boom(4.2, 0.8);
      this.brass([50, 57, 62, 66, 69], 4.2, 3, 0.1);
      [74, 78, 81, 86].forEach((m, i) => this.bell(hz(m), 4.3 + i * 0.13, 2.4, 0.1));
    },

    /** دەرکەوتنی پرسیار؛ هەتا ئاستەکە بەرز بێت، تۆنەکە بەرزترە */
    question(level = 1) {
      const r = 38 + Math.floor((level - 1) / 5) * 2;
      this.noise(0, 1, { from: 300, to: 3800, gain: 0.11, attack: 0.8 });
      this.boom(0.95, 0.65);
      this.brass([r, r + 7, r + 12, r + 15], 0.97, 1.7, 0.075);
      this.bell(hz(r + 36), 1.05, 2, 0.08);
    },

    option(i = 0) {
      this.tone(hz(62 + [0, 3, 5, 7][i]), 0, 0.35, { type: 'triangle', gain: 0.15, wet: 0.6 });
      this.noise(0, 0.14, { from: 3000, to: 900, gain: 0.05, attack: 0.004 });
    },

    select() {
      this.tone(hz(57), 0, 0.5, { type: 'triangle', gain: 0.2 });
      this.tone(hz(64), 0.07, 0.5, { type: 'triangle', gain: 0.16 });
    },

    /** قفڵکردنی وەڵام: لێدان + گرژیی هەڵکشاو تا ئاشکرابوون */
    lock(seconds = 2.5) {
      this.boom(0, 0.8, 80);
      this.brass([38, 45, 50, 51], 0, 1.1, 0.07);
      this.tone(hz(38), 0.2, seconds, { type: 'sawtooth', to: hz(45), gain: 0.07, attack: seconds * 0.8, cutoff: 700 });
      this.noise(0.2, seconds, { from: 250, to: 3200, gain: 0.07, attack: seconds * 0.9, q: 3 });
      for (let t = 0.6, step = 0.52; t < seconds; t += step, step = Math.max(0.17, step * 0.9)) this.boom(t, 0.36, 72);
    },

    correct(level = 1) {
      const r = 60 + Math.min(level, 14) % 5;
      this.boom(0, 0.55);
      this.brass([r, r + 4, r + 7], 0, 0.4); this.brass([r + 5, r + 9, r + 12], 0.28, 0.4);
      this.brass([r + 7, r + 12, r + 16, r + 19], 0.56, 1.7, 0.085);
      [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.bell(hz(r + 12 + s), 0.5 + i * 0.07, 1.6, 0.085));
      this.noise(0.5, 1.6, { from: 6000, to: 2200, gain: 0.05, attack: 0.01, type: 'highpass' });
    },

    wrong() {
      this.boom(0, 0.95, 70);
      this.brass([44, 45, 50], 0, 0.9, 0.09);
      this.tone(hz(50), 0.35, 2.3, { type: 'sawtooth', to: hz(33), gain: 0.15, cutoff: 1100 });
      this.tone(hz(51), 0.35, 2.3, { type: 'sawtooth', to: hz(32), gain: 0.11, cutoff: 900 });
      this.boom(1.1, 0.7, 60);
    },

    haven() {
      [0, 0.32, 0.64].forEach((t) => this.boom(t, 0.6));
      this.brass([50, 57, 62], 0, 0.3); this.brass([53, 60, 65], 0.32, 0.3);
      this.brass([57, 62, 66, 69], 0.64, 2.6, 0.1);
      for (let i = 0; i < 14; i++) this.bell(hz(74 + [0, 4, 7, 12, 16][i % 5]), 0.7 + i * 0.09, 1.7, 0.07);
    },

    million() {
      this.noise(0, 1.6, { from: 200, to: 7000, gain: 0.2, attack: 1.4 });
      const ch = [[50, 57, 62, 66], [55, 59, 62, 67], [57, 61, 64, 69], [50, 57, 62, 66, 74]];
      ch.forEach((c, i) => { this.boom(1.5 + i * 0.75, 0.85); this.brass(c, 1.5 + i * 0.75, i === 3 ? 4.6 : 0.95, 0.1); });
      for (let i = 0; i < 40; i++) this.bell(hz(74 + [0, 4, 7, 12, 16, 19][(i * 5) % 6]), 1.7 + i * 0.14, 1.8, 0.07);
      for (let i = 0; i < 12; i++) this.boom(3.8 + i * 0.3, 0.3 + (i % 4 === 0 ? 0.3 : 0));
    },

    gameover() {
      this.brass([50, 57, 62, 65], 0, 1.2, 0.06); this.brass([46, 53, 58, 62], 1, 1.2, 0.06);
      this.brass([45, 52, 57, 61], 2, 1.1, 0.06); this.brass([38, 50, 57, 62], 3, 3.2, 0.075);
      this.boom(3, 0.5); this.bell(hz(74), 3.1, 3, 0.09);
    },

    lifeline() {
      [62, 66, 69, 74].forEach((m, i) => this.bell(hz(m), i * 0.08, 1.2, 0.12));
      this.noise(0, 0.6, { from: 700, to: 5000, gain: 0.07, attack: 0.4 });
    },

    eliminate() {
      this.noise(0, 0.5, { from: 4500, to: 250, gain: 0.17, attack: 0.006 });
      this.boom(0.05, 0.4);
    },

    ring() {
      for (let i = 0; i < 2; i++) for (let k = 0; k < 10; k++)
        this.tone(k % 2 ? 1180 : 980, i * 1 + k * 0.045, 0.05, { gain: 0.08, wet: 0.2 });
    },

    tick() { this.tone(1500, 0, 0.05, { gain: 0.07, wet: 0.15 }); },
  };

  /**
   * پاشبنەمای گرژی. ئاستی گرژی 0 (شاشەی سەرەکی) تا 3 (پرسیارە زۆر قورسەکان).
   */
  startBed(intensity = 1) {
    this.bedWanted = intensity;
    if (!this.ready || this.mode === 'fx' || this.plain) return;
    this.#stopBedNodes(0.6);
    const c = this.ctx, bus = c.createGain();
    bus.gain.setValueAtTime(0.0001, c.currentTime);
    bus.gain.exponentialRampToValueAtTime([0.34, 0.42, 0.52, 0.62][intensity], c.currentTime + 1.6);
    bus.connect(this.dry);
    const s = c.createGain(); s.gain.value = 0.45; bus.connect(s).connect(this.send);

    const root = [38, 38, 37, 36][intensity];
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320 + intensity * 130; lp.Q.value = 3;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09 + intensity * 0.05;
    const depth = c.createGain(); depth.gain.value = 150;
    lfo.connect(depth).connect(lp.frequency); lfo.start();
    const oscs = [lfo];
    const chord = [[0, 7, 12, 19], [0, 7, 12, 15], [0, 7, 13, 15], [0, 6, 12, 13]][intensity];
    chord.forEach((n, i) => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(root + n); o.detune.value = (i % 2 ? 6 : -6);
      const g = c.createGain(); g.gain.value = 0.055; o.connect(g).connect(lp); o.start(); oscs.push(o);
    });
    lp.connect(bus);

    // لێدانی دڵ و کاتژمێر، بە پێشوەختەکردن بۆ ئەوەی کاتەکان ورد بن
    const beat = [0, 1.15, 0.92, 0.72][intensity];
    let timer = null;
    if (beat) {
      let next = c.currentTime + 1, n = 0;
      timer = setInterval(() => {
        if (c.state !== 'running') return;
        if (next < c.currentTime) next = c.currentTime + 0.05;
        while (next < c.currentTime + 0.5) {
          const at = next - c.currentTime;
          this.tone(62, at, 0.3, { to: 38, gain: 0.55, attack: 0.006, wet: 0, dest: bus });
          this.tone(56, at + beat * 0.27, 0.25, { to: 36, gain: 0.32, attack: 0.006, wet: 0, dest: bus });
          this.tone(n % 2 ? 1900 : 2300, at + beat * 0.5, 0.035, { gain: 0.045, attack: 0.002, wet: 0, dest: bus });
          if (intensity > 1 && n % 8 === 7) this.tone(hz(root + 37), at, 1.4, { type: 'triangle', gain: 0.07, attack: 0.3, wet: 0, dest: bus });
          next += beat; n++;
        }
      }, 180);
    }
    this.bed = { bus, oscs, timer };
  }

  stopBed(fade = 0.5) { this.bedWanted = null; this.#stopBedNodes(fade); }

  #stopBedNodes(fade) {
    const b = this.bed; if (!b) return;
    this.bed = null;
    clearInterval(b.timer);
    const t = this.ctx.currentTime;
    b.bus.gain.cancelScheduledValues(t);
    b.bus.gain.setTargetAtTime(0.0001, t, fade / 3);
    b.oscs.forEach((o) => o.stop(t + fade + 0.2));
    setTimeout(() => b.bus.disconnect(), (fade + 1.5) * 1000);
  }
}

export const audio = new AudioEngine();
