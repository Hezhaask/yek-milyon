/** دیمەنی ستۆدیۆ: ڕووناکییە جووڵاوەکان، زەویی نەخشدار، تۆز و پارچە زێڕینەکان (Canvas 2D). */
const TAU = Math.PI * 2;
const MOODS = {
  idle:  { beam: [232, 193, 90],  glow: [16, 96, 70],  power: 0.75, spread: 1,    speed: 0.6 },
  play:  { beam: [150, 225, 190], glow: [13, 82, 62],  power: 0.6,  spread: 0.85, speed: 0.5 },
  tense: { beam: [240, 200, 100], glow: [70, 54, 14],  power: 0.95, spread: 0.3,  speed: 0.22 },
  win:   { beam: [120, 255, 180], glow: [20, 150, 90], power: 1.2,  spread: 1.3,  speed: 1.8 },
  gold:  { beam: [255, 218, 120], glow: [140, 100, 20], power: 1.4, spread: 1.5,  speed: 2.2 },
  lose:  { beam: [215, 70, 60],   glow: [90, 18, 18],  power: 0.6,  spread: 0.4,  speed: 0.15 },
};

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
    this.cur = structuredClone(MOODS.idle); this.target = MOODS.idle;
    this.t = 0; this.last = 0; this.bits = [];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dust = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.5 + 0.4, s: Math.random() * 0.012 + 0.004, p: Math.random() * TAU }));
    addEventListener('resize', () => this.resize());
    this.resize();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  setReduced(v) { this.reduced = v; }
  mood(name) { this.target = MOODS[name] || MOODS.idle; }

  resize() {
    const d = Math.min(devicePixelRatio || 1, 1.5);
    this.w = innerWidth; this.h = innerHeight;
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
    for (const k of ['power', 'spread', 'speed']) m[k] += (T[k] - m[k]) * e;
    for (const k of ['beam', 'glow']) for (let i = 0; i < 3; i++) m[k][i] += (T[k][i] - m[k][i]) * e;
    this.t += dt * m.speed * (this.reduced ? 0 : 1);
    this.#draw(dt);
  }

  #draw(dt) {
    const { g, w, h, cur: m, t } = this;
    const col = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#040b09'; g.fillRect(0, 0, w, h);
    let gr = g.createRadialGradient(w / 2, h * 0.38, 0, w / 2, h * 0.38, Math.max(w, h) * 0.75);
    gr.addColorStop(0, col(m.glow, 0.75)); gr.addColorStop(0.55, col(m.glow, 0.22)); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);

    // زەوی
    const fw = Math.max(w * 1.25, 760), fh = fw * 0.3, fy = h * 0.9;
    g.save(); g.translate(w / 2, fy); g.scale(1, fh / fw); g.rotate(t * 0.12);
    g.globalAlpha = 0.2 + 0.12 * m.power; g.drawImage(this.floor, -fw / 2, -fw / 2, fw, fw); g.restore();

    // ڕووناکییەکان
    g.globalCompositeOperation = 'lighter';
    const n = w < 700 ? 6 : 9, L = h * 1.15;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : i / (n - 1) - 0.5;
      const x = w / 2 + u * w * 1.25;
      const a = -u * 1.05 + Math.sin(t * 1.3 + i * 1.7) * 0.34 * m.spread;
      const wd = 0.075 + 0.02 * Math.sin(t + i);
      gr = g.createLinearGradient(x, -20, x + Math.sin(a) * L, Math.cos(a) * L);
      gr.addColorStop(0, col(m.beam, 0.34 * m.power)); gr.addColorStop(0.35, col(m.beam, 0.1 * m.power)); gr.addColorStop(1, col(m.beam, 0));
      g.fillStyle = gr; g.beginPath(); g.moveTo(x - 5, -20); g.lineTo(x + 5, -20);
      g.lineTo(x + Math.sin(a + wd) * L, Math.cos(a + wd) * L); g.lineTo(x + Math.sin(a - wd) * L, Math.cos(a - wd) * L); g.fill();
    }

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
