// Happy 替身：一张静态图加位移、缩放、旋转。接口和约定第 4 节一致，真模型没到位或浏览器不支持 WebGL 时顶上。
//
// 真模型怎么接：外壳调用 await HappyActor.create(o)，没有 create 就用 new HappyActor(o)，有 ready 会等它。
// o = {canvas, THREE, width, height, labels, img(键名), image(键名) 得到 Promise<Image>, json(键名), bin(键名) 得到 ArrayBuffer, has(键名), setLayer('back'|'mid'|'front')}
// 外壳每帧调用 h.tick(dt 秒，已含倍速)，尺寸变化时调用 h.resize({width, height, pixelRatio})，模型不要自己开 requestAnimationFrame。
// 启动时抛错会自动换成替身。state.facing 取 front、left、right、back，左右以屏幕为准。
(function () {
  'use strict';
  const Game = window.Game, EASE = Game.EASE, IMG = { h: 578, ax: 214, ay: 588, w: 552, H: 600 };   // 图里小狗的身高、脚底中心、图的宽高
  const S = Math.sin, PI = Math.PI, bump = k => S(PI * Math.min(1, Math.max(0, k)));
  // 每个动作给出偏移（以身高为单位）、旋转、缩放。once 是一次性动作的时长（毫秒）
  const ACTS = {
    idle: {}, bark: { once: 460, f: (k, t) => ({ y: -.05 * bump(k), r: -.03 * S(k * PI * 4), sy: 1 + .05 * bump(k) }) },
    popUp: { once: 900, f: k => ({ y: k < .45 ? .9 * (1 - EASE.out(k / .45)) - .12 * bump(k / .45) : -.08 * bump((k - .45) / .55) }) },
    lookL: { f: () => ({ x: -.05, r: -.08, sx: .86 }), facing: 'left' }, lookR: { f: () => ({ x: .05, r: .08, sx: .86 }), facing: 'right' },
    tilt: { once: 1100, f: k => ({ r: .2 * bump(k) }) },
    yawn: { once: 1500, f: k => ({ r: -.08 * bump(k), sy: 1 + .05 * bump(k) }), eyes: k => k > .2 && k < .8 },
    tongue: { f: (k, t) => ({ y: .008 * S(t * 16) }), tongue: true },
    shakeOff: { once: 760, f: k => ({ r: .22 * S(k * PI * 9) * bump(k) }), blur: k => k > .1 && k < .9 },
    duck: { f: (k, t) => ({ y: .78 * EASE.out(Math.min(1, t * 3)), x: -.25 }), tail: t => t > .25 },
    lunge: { once: 1200, f: k => { const z = k < .3 ? EASE.in(k / .3) : k > .8 ? 1 - (k - .8) / .2 : 1; return { z }; }, nose: k => k > .25 && k < .82 },
    tug: { f: (k, t, F) => ({ y: .03 + .05 * F.pull, r: .13 * S(t * 11) * (.4 + F.pull) }) },
    pawUp: { f: () => ({ r: .05, y: -.01 }), paw: () => 1 },
    stamp: { once: 380, f: k => ({ y: .05 * bump(k), r: .06 * bump(k) }), paw: k => k < .5 ? 1 : 0 },
    sleep: { f: (k, t) => ({ sy: .62 + .015 * S(t * 2.2), sx: 1.1 }), eyes: () => true },
    joy: { f: (k, t) => ({ y: -.05 * Math.abs(S(t * 9)), r: .05 * S(t * 9) }) },
    step: { f: (k, t) => ({ y: -.03 * Math.abs(S(t * 8)), r: .07 * S(t * 8) }) },
    shakeHand: { once: 1900, f: k => ({ r: .05 * bump(k), y: -.01 * S(k * PI * 8) }), paw: k => k > .1 && k < .9 ? 1 : 0 },
    hopLoop: { f: (k, t) => ({ y: -.3 * Math.abs(S(t * 4.6)) }) },
    held: { f: (k, t) => ({ sy: 1.12, sx: .93, r: .03 * S(t * 2.4) }) }
  };

  const BACK = { eat: 1, trot: 1, back: 1 };          // 背对镜头的姿势：脸用一块白毛盖住，朝向算背面

  class HappyStub {
    constructor(o) {
      this.cv = o.canvas; this.g = this.cv.getContext('2d'); this.o = o; this.im = null; o.image('happy_stub').then(i => { this.im = i; });
      this.p = { x: 195, y: 700, size: 300, flip: false }; this.F = { sad: 0, inkPaw: false, crumbs: false, pull: 0, speed: 1 };
      this.v = 'front'; this.vis = false; this.t = 0; this.hold = 'idle'; this.cur = 'idle'; this.t0 = 0; this.done = null; this.mv = null; this.gaze = null; this.spin = 0;
    }
    resize(s) { this.dx = (s.side || 0) * s.pixelRatio; this.dy = (s.up || 0) * s.pixelRatio; this.k = s.pixelRatio; this.cv.width = Math.round(s.width * this.k); this.cv.height = Math.round(s.height * this.k); }
    view(name) { this.v = name; }
    place(p) { this._endMove(); Object.assign(this.p, p); if (p.flip == null) this.p.flip = false; }
    moveTo(p, ms, o) {
      this._endMove(); o = o || {}; const from = Object.assign({}, this.p); if (p.flip != null) this.p.flip = p.flip;
      return new Promise(done => { this.mv = { from, to: Object.assign({}, from, p), t: 0, ms: Math.max(1, ms || 1), e: EASE[o.ease] || EASE.inOut, hop: o.hop, done }; });
    }
    _endMove() { const m = this.mv; this.mv = null; if (m) m.done(); }
    show() { this.vis = true; } hide() { this.vis = false; }
    layer(n) { this.o.setLayer(n); }
    act(name) {
      const a = ACTS[name]; if (!a) { console.warn('没有这个动作：' + name); return Promise.resolve(); }
      if (this.done) { const d = this.done; this.done = null; d(); }
      this.cur = name; this.t0 = this.t; if (!a.once) { this.hold = name; return Promise.resolve(); }
      return new Promise(r => { this.done = r; });
    }
    look(x, y) { this.gaze = x == null ? null : { x, y }; }
    set(o) { Object.assign(this.F, o); }
    get _k() { const a = ACTS[this.cur]; return a.once ? Math.min(1, (this.t - this.t0) * 1000 / a.once) : 0; }
    // 当前姿态：偏移、旋转、缩放，已换算成设计像素
    _pose() {
      const a = ACTS[this.cur], q = this.p, t = this.t - this.t0, r = Object.assign({ x: 0, y: 0, r: 0, sx: 1, sy: 1, z: 0 }, this.v === 'front' && a.f ? a.f(this._k, t, this.F) : null), F = this.F;
      if (this.v === 'front') { r.sy *= 1 + .008 * S(this.t * 2.4); r.y += .05 * F.sad; r.sy *= 1 - .05 * F.sad; r.r += .05 * F.sad; if (this.gaze) r.r += Math.max(-.08, Math.min(.08, (this.gaze.x - q.x) / 1600)); }
      else if (this.v === 'back') r.r += .02 * S(this.t * 9);           // 背对镜头坐着，和正面一样高
      else { const w = S(this.t * 12 * F.speed); r.sy *= this.v === 'creep' ? .55 : this.v === 'eat' ? .7 : .8; r.sx *= this.v === 'eat' || this.v === 'trot' ? .8 : 1.15; r.y -= (this.v === 'run' ? .06 : .02) * Math.abs(w); r.r += .05 * w; }
      const hop = this.mv && this.mv.hop ? -.18 * Math.abs(S(this.mv.t / this.mv.ms * PI * Math.max(2, Math.round(this.mv.ms / 260)))) : 0;
      return { x: q.x + r.x * q.size, y: q.y + (r.y + hop) * q.size, r: r.r, sx: r.sx, sy: r.sy, z: r.z, size: q.size };
    }
    tick(dt) {
      this.t += dt; const a = ACTS[this.cur], m = this.mv;
      if (m) { m.t += dt * 1000; const k = Math.min(1, m.t / m.ms), e = m.e(k); for (const n of ['x', 'y', 'size']) this.p[n] = m.from[n] + (m.to[n] - m.from[n]) * e; if (k >= 1) this._endMove(); }
      if (a.once && this._k >= 1) { const d = this.done; this.done = null; this.cur = this.hold; this.t0 = this.t; if (d) d(); }
      const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height);
      if (!this.vis || !this.im) return;
      g.setTransform(this.k, 0, 0, this.k, this.dx, this.dy); this._draw(g, this._pose());
      if (this.o.labels) { g.setTransform(this.k, 0, 0, this.k, this.dx, this.dy); g.font = '11px sans-serif'; g.textAlign = 'center'; const s = this.v + ' ' + this.cur, y = Math.min(Game.H - 6, Math.max(14, this.p.y + 14)); g.fillStyle = 'rgba(43,39,35,.7)'; g.fillRect(this.p.x - 38, y - 11, 76, 15); g.fillStyle = '#fff'; g.fillText(s, this.p.x, y); }
    }
    _draw(g, q) {
      const a = ACTS[this.cur], k = this._k, s = q.size / IMG.h, F = this.F, front = this.v === 'front';
      g.save(); g.translate(q.x, q.y); if (this.p.flip) g.scale(-1, 1);
      if (q.z) { const z = 1 + q.z * 3.4; g.translate(0, -.66 * q.size); g.scale(z, z); g.translate(0, .66 * q.size); }
      g.rotate(q.r); g.scale(s * q.sx, s * q.sy); g.translate(-IMG.ax, -IMG.ay);
      const at = (x, y, rx, ry, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
      if (front && a.blur && a.blur(k)) { g.globalAlpha = .34; for (const d of [-26, 0, 26]) g.drawImage(this.im, d, 0); g.globalAlpha = 1; } else g.drawImage(this.im, 0, 0);
      if (front) {
        if (a.eyes && a.eyes(k)) { at(176, 150, 17, 15, '#f4f1ee'); at(269, 153, 17, 15, '#f4f1ee'); g.strokeStyle = '#3a3230'; g.lineWidth = 3; for (const x of [176, 269]) { g.beginPath(); g.arc(x, 146, 11, .3, 2.8); g.stroke(); } }
        if (a.tongue) at(221, 238, 11, 17, '#e98a94');
        if (F.sad > .3) { at(182, 146, 3.4, 3.4, '#fff'); at(275, 149, 3.4, 3.4, '#fff'); }
        if (F.crumbs) for (const c of [[196, 226], [204, 240], [246, 236], [252, 222]]) at(c[0], c[1], 4, 3.4, '#b98343');
        if (a.paw && a.paw(k)) { at(150, 430, 30, 26, '#f7f4f1'); if (F.inkPaw) at(150, 436, 20, 17, '#c8372d'); } else if (F.inkPaw) at(150, 574, 34, 11, '#c8372d');
      } else if (BACK[this.v]) { const c = g.createRadialGradient(0, 0, 0, 0, 0, 1); c.addColorStop(.66, '#f4f0ed'); c.addColorStop(1, 'rgba(244,240,237,0)'); g.translate(221, 172); g.scale(118, 112); g.fillStyle = c; g.fillRect(-1, -1, 2, 2); }      // 边缘渐隐，不留一个圆片的边
      g.restore();
    }
    rect() {
      const q = this._pose(), s = q.size / IMG.h, w = 370 * s * q.sx, h = q.size * q.sy;
      return { x: q.x - w * .52, y: q.y - h, w, h };
    }
    hit(x, y) { if (!this.vis) return false; const r = this.rect(), m = 12; return x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m; }
    snapshot(o) {
      o = Object.assign({ w: 300, h: 400, bg: '#fff' }, o); const c = document.createElement('canvas'); c.width = o.w; c.height = o.h; const g = c.getContext('2d');
      g.fillStyle = o.bg; g.fillRect(0, 0, o.w, o.h); if (!this.im) return c.toDataURL('image/jpeg', .9);
      const u = o.h / (.86 * this.p.size), q = this._pose();        // 取景框固定：头和胸口，高度是身高的 86%
      g.setTransform(u, 0, 0, u, o.w / 2 - this.p.x * u, o.h / 2 - (this.p.y - .64 * this.p.size) * u); this._draw(g, q);
      return c.toDataURL('image/jpeg', .9);
    }
    get state() {
      const a = ACTS[this.cur], k = this._k, f = this.v === 'front', on = v => f && !!(typeof v === 'function' ? v(k) : v);
      return { view: this.v, act: this.cur, facing: f ? a.facing || 'front' : BACK[this.v] ? 'back' : this.p.flip ? 'left' : 'right', blur: on(a.blur), eyesClosed: on(a.eyes), tongue: on(a.tongue), nose: on(a.nose), tailOnly: f && !!(a.tail && a.tail(this.t - this.t0)) };
    }
  }
  HappyStub.ACTS = Object.keys(ACTS);
  window.HappyStub = HappyStub;
})();
