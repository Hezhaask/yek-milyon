/** دیمەنی ستۆدیۆ: ڕووناکییە جووڵاوەکان، زەویی نەخشدار، تۆز و پارچە زێڕینەکان (Canvas 2D). */
const TAU = Math.PI * 2;
/** focus: چەندێک ڕووناکییەکان لەسەر خانەی پرسیار کۆ دەبنەوە. flash: تیشکی ساتی گۆڕان. */
const MOODS = {
  idle:  { beam: [240, 200, 105], glow: [18, 104, 78],  power: 0.8,  spread: 1,   speed: 0.6,  focus: 0,    flash: 0 },
  play:  { beam: [140, 235, 195], glow: [12, 88, 68],   power: 0.72, spread: 0.8, speed: 0.55, focus: 0.15, flash: 0.12 },
  tense: { beam: [255, 196, 88],  glow: [58, 40, 8],    power: 1.15, spread: 0.1, speed: 0.4,  focus: 0.96, flash: 0 },
  win:   { beam: [110, 255, 180], glow: [18, 150, 92],  power: 1.25, spread: 1.4, speed: 2,    focus: 0,    flash: 0.6 },
  gold:  { beam: [255, 218, 120], glow: [104, 74, 14],  power: 1.12, spread: 1.6, speed: 2.4,  focus: 0,    flash: 0.75 },
  lose:  { beam: [230, 66, 54],   glow: [84, 14, 14],   power: 0.62, spread: 0.3, speed: 0.2,  focus: 0.3,  flash: 0.3 },
};
const NUMS = ['power', 'spread', 'speed', 'focus'];
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** تیشکێکی نەرم: لە ناوەڕاستدا چڕ و لە لێوارەکاندا دەتوێتەوە */
function beamMask() {
  const W = 128, H = 384, c = canvas(W, H), g = c.getContext('2d'), im = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H, half = 0.025 + 0.4 * v, d = Math.abs(x / W - 0.5) / half;
    const a = (Math.exp(-d * d * 3) * 0.7 + Math.exp(-d * d * 22) * 0.45) * (1 - v) ** 1.5 * Math.min(1, v * 30 + 0.3);
    const k = (y * W + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.min(255, a * 255);
  }
  g.putImageData(im, 0, 0); return c;
}
function glowMask() {
  const c = canvas(128, 128), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,.5)'); r.addColorStop(0.5, 'rgba(255,255,255,.13)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return c;
}
/** وێنەیەکی سپی بە ڕەنگی ئێستای ڕووناکی دەپۆشێت */
class Tinted {
  constructor(mask) { this.mask = mask; this.c = canvas(mask.width, mask.height); this.g = this.c.getContext('2d'); }
  paint(color) {
    const { g, c } = this;
    g.globalCompositeOperation = 'copy'; g.drawImage(this.mask, 0, 0);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
}

function shiftHue([r, g, b], hue, sat) {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [r, g, b];
  const s = Math.min(1, (d / (1 - Math.abs(2 * l - 1))) * sat);
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const h = (mx === R ? ((G - B) / d + 6) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4) * 60 + hue;
  const k = (n) => (((n + h / 30) % 12) + 12) % 12, a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
}

function starPath(g, x, y, r, rot = 0) {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = rot + (i * TAU) / 16, q = i % 2 ? r * 0.765 : r;
    g[i ? 'lineTo' : 'moveTo'](x + Math.sin(a) * q, y - Math.cos(a) * q);
  }
  g.closePath();
}

export class Stage {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d', { alpha: false });
    this.moods = structuredClone(MOODS); this.base = this.moods.play; this.cur = structuredClone(MOODS.idle); this.flash = 0;
    this.beam = new Tinted(beamMask()); this.halo = new Tinted(glowMask()); this.target = this.moods.idle;
    this.t = 0; this.last = 0; this.bits = [];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dust = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.5 + 0.4, s: Math.random() * 0.012 + 0.004, p: Math.random() * TAU }));
    addEventListener('resize', () => this.resize());
    this.resize();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  /** ثیم: ڕەنگی گشتیی ستۆدیۆ دەگۆڕێت، بەڵام سەوزی دروست و سووری هەڵە وەک خۆیان دەمێننەوە */
  theme(hue, sat) {
    const f = (c) => shiftHue(c, hue, sat);
    const live = Object.keys(this.moods).find((k) => this.moods[k] === this.target);
    this.base = { ...MOODS.play, beam: f(MOODS.play.beam), glow: f(MOODS.play.glow) };
    this.moods.play = this.base; this.moods.idle = { ...MOODS.idle, glow: f(MOODS.idle.glow) };
    if (live) this.target = this.moods[live];
  }

  setReduced(v) { this.reduced = v; }
  mood(name) {
    this.target = this.moods[name] || this.moods.idle;
    if (!this.reduced) this.flash = Math.max(this.flash, this.target.flash);
  }

  /** هەتا ئاستەکە بەرزتر بێت، ستۆدیۆکە تاریکتر و ڕووناکییەکان زێڕینتر دەبن */
  level(lv) {
    const k = (lv - 1) / 14, a = this.base, mix = (x, y) => x + (y - x) * k;
    this.moods.play = { ...a, beam: a.beam.map((v, i) => mix(v, [255, 205, 110][i])), glow: a.glow.map((v, i) => mix(v, [34, 44, 26][i])), power: mix(a.power, 0.95), focus: mix(a.focus, 0.6) };
  }

  resize() {
        this.w = innerWidth; this.h = this.cv.clientHeight || innerHeight;
    // لە شاشەی 4Kـدا وردیی وێنەکە سنووردار دەکرێت تا جووڵەکە نەرم بمێنێتەوە
    const d = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.6e6 / (this.w * this.h)));
    this.cv.width = Math.round(this.w * d); this.cv.height = Math.round(this.h * d);
    this.g.setTransform(d, 0, 0, d, 0, 0);
    this.floor = this.#drawFloor();
  }

  /** زەویی ستۆدیۆ: بازنەکان و ئەستێرەی هەشت‌پەڕ، یەک جار دەکێشرێت */
  #drawFloor() {
    const s = 900, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d'); g.translate(s / 2, s / 2);
    g.strokeStyle = 'rgba(232,193,90,.9)';
    [430, 415, 300, 190, 178].forEach((r, i) => { g.lineWidth = i % 2 ? 1.5 : 3; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); });
    g.lineWidth = 2;
    for (let i = 0; i < 16; i++) { const a = (i * TAU) / 16; starPath(g, Math.sin(a) * 357, Math.cos(a) * 357, 46, a); g.stroke(); }
    for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8; starPath(g, Math.sin(a) * 245, Math.cos(a) * 245, 48, -a); g.stroke(); }
    for (const r of [165, 120, 70]) { starPath(g, 0, 0, r); g.stroke(); }
    return c;
  }

  burst(n = 90, colors = ['#ffe9a8', '#e8c15a', '#fff8e0', '#2fd08a']) {
    if (this.reduced) n = Math.min(n, 24);
    for (let i = 0; i < n; i++) this.bits.push({
      x: this.w * (0.5 + (Math.random() - 0.5) * 0.3), y: this.h * 0.42,
      vx: (Math.random() - 0.5) * this.w * 1.1, vy: -Math.random() * this.h * 0.95 - 80,
      r: Math.random() * 6 + 3, a: Math.random() * TAU, va: (Math.random() - 0.5) * 9, life: 1,
      k: 0.28 + Math.random() * 0.22, c: colors[(Math.random() * colors.length) | 0],
    });
    if (this.bits.length > 420) this.bits.splice(0, this.bits.length - 420);
  }

  rain(seconds = 8) {
    const end = performance.now() + seconds * 1000;
    const drop = () => { this.burst(34); if (performance.now() < end) setTimeout(drop, 420); };
    drop();
  }

  frame(now) {
    requestAnimationFrame(this.frame);
    if (document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    if (this.reduced && now - this.last < 100) return;
    this.last = now;
    const m = this.cur, T = this.target, e = 1 - Math.exp(-dt * 3.2);
    for (const k of NUMS) m[k] += (T[k] - m[k]) * e;
    for (const k of ['beam', 'glow']) for (let i = 0; i < 3; i++) m[k][i] += (T[k][i] - m[k][i]) * e;
    this.t += dt * m.speed * (this.reduced ? 0 : 1);
    this.flash *= Math.exp(-dt * 2.6);
    this.#draw(dt);
  }

  /** دەروازەی ستۆدیۆ: تاقە ئیسلامییە ڕووناکەکان، هەریەک لە دوای ئەوی تر دەدرەوشێتەوە */
  #portal(col) {
    const { g, w, h, cur: m, t } = this, base = h * 0.87, unit = Math.min(w * 0.62, h * 0.5);
    g.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const a = unit * (0.62 + 0.3 * k), top = base - h * (0.6 + 0.11 * k), spring = top + a * 1.2;
      const p = new Path2D();
      p.moveTo(w / 2 - a, base); p.lineTo(w / 2 - a, spring);
      p.bezierCurveTo(w / 2 - a, spring - a * 0.62, w / 2 - a * 0.5, top + a * 0.34, w / 2, top);
      p.bezierCurveTo(w / 2 + a * 0.5, top + a * 0.34, w / 2 + a, spring - a * 0.62, w / 2 + a, spring);
      p.lineTo(w / 2 + a, base);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 - k * 1.1), f = (0.35 + 0.65 * pulse) * m.power * (1 - k * 0.13);
      for (const [lw, al] of [[20, 0.035], [9, 0.07], [2, 0.42]]) { g.lineWidth = lw; g.strokeStyle = col(m.beam, al * f); g.stroke(p); }
      // تیشکی ڕاکردوو بەسەر تاقەکەدا
      const run = a * 0.9, gap = a * 3.1;
      g.setLineDash([run, gap]); g.lineDashOffset = -t * 210 - k * 130;
      g.lineWidth = 7; g.strokeStyle = col(m.beam, 0.13 * m.power); g.stroke(p);
      g.lineWidth = 2.2; g.strokeStyle = col([255, 246, 215], 0.62 * m.power); g.stroke(p);
      g.setLineDash([]);
    }
  }

  #draw(dt) {
    const { g, w, h, cur: m, t } = this;
    const col = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
    const solid = col(m.beam, 1), beam = this.beam.paint(solid), halo = this.halo.paint(solid);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.fillStyle = '#030908'; g.fillRect(0, 0, w, h);
    const gr = g.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, Math.max(w, h) * 0.72);
    gr.addColorStop(0, col(m.glow, 0.85)); gr.addColorStop(0.5, col(m.glow, 0.28)); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);

    g.globalCompositeOperation = 'lighter';
    this.#portal(col);

    // زەوی: درەوشانەوە، نەخش، و ئاسۆی ڕووناک
    const fw = Math.max(w * 1.25, 760), fh = fw * 0.3, fy = h * 0.9;
    g.globalAlpha = Math.min(1, 0.36 * m.power); g.drawImage(halo, w / 2 - fw * 0.62, fy - fh * 0.75, fw * 1.24, fh * 1.5);
    g.save(); g.translate(w / 2, fy); g.scale(1, fh / fw); g.rotate(t * 0.12);
    g.globalAlpha = Math.min(0.62, 0.22 + 0.2 * m.power); g.drawImage(this.floor, -fw / 2, -fw / 2, fw, fw); g.restore();

    // تیشکەکان، چرا، و پەڵەی ڕووناکی لەسەر زەوی
    const n = w < 700 ? 6 : 10, L = Math.hypot(w * 0.4, h) * 1.12;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5, x = w / 2 + u * w * 1.12;
      const sweep = -u * 0.95 + Math.sin(t * 1.3 + i * 1.7) * 0.36 * m.spread;
      const aim = Math.atan2(w / 2 - x + Math.sin(t * 2 + i) * 14, h * 0.44);
      const a = sweep + (aim - sweep) * m.focus, W = L * (0.3 - 0.08 * m.focus);
      g.save(); g.translate(x, -8); g.rotate(-a);
      g.globalAlpha = Math.min(1, (0.5 + 0.1 * Math.sin(t * 1.9 + i * 2.3)) * m.power); g.drawImage(beam, -W / 2, 0, W, L); g.restore();
      const r = 34 + 16 * m.power; g.globalAlpha = Math.min(1, 0.85 * m.power); g.drawImage(halo, x - r, -r - 2, r * 2, r * 2);
      const px = x + Math.tan(a) * fy;
      if (m.focus < 0.7 && px > -120 && px < w + 120) { g.globalAlpha = 0.3 * m.power * (1 - m.focus); g.drawImage(halo, px - 110, fy - 26, 220, 52); }
    }
    if (this.flash > 0.01) { const R = Math.max(w, h); g.globalAlpha = Math.min(0.7, this.flash); g.drawImage(halo, w / 2 - R, h * 0.42 - R, R * 2, R * 2); }

    // تۆز لەناو ڕووناکیدا
    g.fillStyle = col(m.beam, 1);
    for (const p of this.dust) {
      if (!this.reduced) { p.y -= p.s * dt * 2; p.x += Math.sin(this.last / 3000 + p.p) * 0.00012; }
      if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
      g.globalAlpha = 0.2 + 0.25 * Math.sin(this.last / 900 + p.p);
      if (g.globalAlpha > 0) { g.beginPath(); g.arc(p.x * w, p.y * h, p.r, 0, TAU); g.fill(); }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';

    // ئەستێرە زێڕینەکانی ئاهەنگ
    this.bits = this.bits.filter((b) => b.life > 0 && b.y < h + 30);
    for (const b of this.bits) {
      b.vy += h * 0.85 * dt; b.vx *= 1 - 0.7 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt; b.life -= b.k * dt;
      g.globalAlpha = Math.max(0, Math.min(1, b.life * 2.5)); g.fillStyle = b.c;
      starPath(g, b.x, b.y, b.r, b.a); g.fill();
    }
    g.globalAlpha = 1;
  }
}
