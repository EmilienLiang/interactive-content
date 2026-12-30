// Happy 的总接口（约定第 4 节）。位置、缩放、镜像、层级、移动、截图、姿势切换在这里；正面模型的绑骨和动作在 front.js；
// 侧面和背面姿势由 poses/ 里的插件用 HappyActor.registerView 挂上来。
(function () {
  'use strict';
  const { sin, PI, max, min, abs } = Math;
  const clamp = (x, a, b) => min(b, max(a, x)), sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
  const EASE = { linear: t => t, in: t => t * t * t, out: t => 1 - Math.pow(1 - t, 3), inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, back: t => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2) };
  const views = {};
  const SWAP = .09, SETTLE = .24;               // 切换姿势：先压扁 0.09 秒，换图，再回弹 0.24 秒
  const TURN = [.12, .2];                       // 正面和背面互换：轻轻一跳，身子收窄再展开，看着是转了个身

  class HappyActor {
    static async create(o) {
      const a = new HappyActor(o); await a.ready; return a;
    }
    static registerView(name, def) { views[name] = def; for (const a of HappyActor.live) a._loadView(name); }

    constructor(o) {
      const T = this.T = o.THREE; this.o = o; this.W = o.width || 390; this.H = o.height || 844; this.cv = o.canvas;
      const R = this.R = new T.WebGLRenderer({ canvas: o.canvas, alpha: true, premultipliedAlpha: true, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' });
      R.outputColorSpace = T.LinearSRGBColorSpace; R.autoClear = false; R.setClearColor(0, 0);
      this.scene = new T.Scene(); this.cam = new T.OrthographicCamera(0, this.W, 0, -this.H, -4000, 4000);
      this.p = { x: this.W / 2, y: 700, size: 300, flip: false };
      this.F = { sad: 0, inkPaw: false, crumbs: false, pull: 0, speed: 1, clip: null, shadow: 1, tint: null, face: null };
      this.vis = false; this.mv = null; this.gaze = null; this.v = 'front'; this.shown = 'front'; this.sw = null; this.poses = {}; this.vel = { x: 0, y: 0 }; this.subs = {}; this.dead = false; this.now = 0;
      this.resize({ width: this.W, height: this.H, pixelRatio: o.pixelRatio || window.devicePixelRatio || 1 });
      HappyActor.live.add(this);
      this.ready = (async () => {
        this.front = await HappyActor.Front.create(this);
        this.scene.add(this.front.group); this.shadow = this._makeShadow();
        await Promise.all(Object.keys(views).map(n => this._loadView(n)));
      })();
      o.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
      o.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });
    }

    // ---------- 素材 ----------
    async texture(key) {
      const T = this.T, im = await this.o.image(key), t = new T.Texture(im);
      t.colorSpace = T.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = min(4, this.R.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
      this.R.initTexture(t); return t;
    }
    async _loadView(name) {
      if (this.poses[name]) return; const def = views[name], T = this.T, tex = {}; this.poses[name] = { loading: true };
      try {
        const keys = Array.isArray(def.assets) ? def.assets : [].concat(def.assets || []);
        for (const k of keys) {
          const im = await this.o.image(k), t = new T.Texture(im); t.colorSpace = T.NoColorSpace; t.premultiplyAlpha = !!def.premultiplied; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = min(4, this.R.capabilities.getMaxAnisotropy()); t.needsUpdate = true; tex[k] = t; this.R.initTexture(t);
        }
        const p = await def.create(T, tex, this), g = new T.Group(); g.add(p.object3D); g.visible = false; this.scene.add(g); this.poses[name] = { p, g, def };
      } catch (e) { console.warn('姿势 ' + name + ' 没有加载成功，用正面姿势顶替：', e); delete this.poses[name]; }
    }
    _makeShadow() {
      // 影子单独画：正面用三块椭圆（身体、两只前爪），其他姿势用一块
      const T = this.T, g = new T.Group(), list = [], geo = new T.PlaneGeometry(2, 2);
      for (let i = 0; i < 3; i++) {
        const m = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: { a: { value: 0 } }, depthTest: false, depthWrite: false, transparent: true, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
          vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader: 'precision highp float;varying vec2 v;uniform float a;void main(){float d=clamp(1.-dot(v,v),0.,1.);float k=a*d*d*(1.6-.6*d);gl_FragColor=vec4(vec3(.17,.12,.09)*k,k);}' }));
        m.renderOrder = -10; m.frustumCulled = false; g.add(m); list.push(m);
      }
      this.scene.add(g); return { g, list };
    }

    // ---------- 约定里的接口 ----------
    resize(s) {
      if (s.width) this.W = s.width; if (s.height) this.H = s.height; const k = this.k = clamp(s.pixelRatio || 1, 1, 2.5);
      this.R.setPixelRatio(k); this.R.setSize(this.W, this.H, false); this.side = s.side || 0; this.up = s.up || 0;
      this.cam.left = -this.side; this.cam.right = this.W - this.side;
      this.cam.top = this.up; this.cam.bottom = this.up - this.H; this.cam.updateProjectionMatrix(); this._drop();
    }
    view(name) {
      if (name === this.v) return; this.v = name; const real = this.poses[name] && this.poses[name].p ? name : 'front';
      if (real === this.shown && !this.sw) return;
      if (!this.vis) { this.shown = real; this.sw = null; return; }
      this.sw = { t: 0, to: real, done: false, turn: real === 'back' || this.shown === 'back' }; this.emit('view', name);
    }
    place(q) { this._endMove(); const f = q.flip; Object.assign(this.p, q); this.p.flip = !!f; this.vel.x = this.vel.y = 0; if (this.front) this.front.jump(); }
    moveTo(q, ms, o) {
      this._endMove(); o = o || {}; const from = Object.assign({}, this.p), to = Object.assign({}, from, q); if (q.flip != null) this.p.flip = !!q.flip;
      const e = typeof o.ease === 'function' ? o.ease : EASE[o.ease] || EASE.inOut;
      return new Promise(done => { this.mv = { from, to, t: 0, ms: max(1, ms || 1), e, hop: !!o.hop, done }; });
    }
    _endMove() { const m = this.mv; this.mv = null; if (m) m.done(); }
    show() { this.vis = true; } hide() { this.vis = false; }
    get isVisible() { return this.vis; }
    layer(n) { this.o.setLayer && this.o.setLayer(n); }
    act(name, opts) { return this.front ? this.front.act(name, opts) : Promise.resolve(); }
    look(x, y) { this.gaze = x == null ? null : { x, y }; }
    set(o) { Object.assign(this.F, o); }
    // 事件：stamp（爪子拍到的瞬间）、step（踩下一只爪子，带 'R' 或 'L'）、land（蹦完落地）、bump（蹦上来顶到最高点）、bark、nose（大鼻子贴满镜头）。返回取消函数
    on(type, fn) { (this.subs[type] || (this.subs[type] = new Set())).add(fn); return () => this.subs[type].delete(fn); }
    emit(type, arg) { const s = this.subs[type]; if (s) for (const f of [...s]) try { f(arg); } catch (e) { console.error(e); } }
    // 身体上某个部位现在的设计坐标：mouth 嘴、nose 鼻尖、eyes 两眼之间、head 头心、top 头顶、pawR 右前爪、pawL 左前爪
    anchor(name) { 
      if (this.shown === 'front') return this.front.anchor(name); const q = this.poses[this.shown].p, p = this.p, r = this.rect();
      if (q.anchor) { const [x, y] = q.anchor(name); return { x: p.x + (p.flip ? -x : x) * p.size, y: p.y - y * p.size }; } return { x: r.x + r.w / 2, y: r.y + r.h * .4 };
    }
    get frontOn() { return this.shown === 'front'; }

    get state() {
      const f = this.v === 'front', s = this.front.state();
      return { view: this.v, act: this.front.name, facing: f ? s.facing : this.v === 'eat' || this.v === 'trot' || this.v === 'back' ? 'back' : this.p.flip ? 'left' : 'right', blur: f && s.blur, eyesClosed: f && s.eyesClosed, tongue: f && s.tongue, nose: f && s.nose };
    }

    // ---------- 每帧 ----------
    tick(dt) {
      if (this.lost) return; dt = min(dt, .1); this.now += dt; const p = this.p, m = this.mv, px = p.x, py = p.y;
      if (m) { m.t += dt * 1000; const k = min(1, m.t / m.ms), e = m.e(k); for (const n of ['x', 'y', 'size']) p[n] = mix(m.from[n], m.to[n], e); if (k >= 1) this._endMove(); }
      if (dt > 0) { this.vel.x = (p.x - px) / dt; this.vel.y = (p.y - py) / dt; }
      if (this.sw) { const s = this.sw, [a, b] = s.turn ? TURN : [SWAP, SETTLE]; s.t += dt; if (!s.done && s.t >= a) { s.done = true; this.shown = s.to; } if (s.t > a + b) this.sw = null; }
      this._pose(dt); this._draw(null, this.cam);
    }
    // 整体的附加变形：小跳、切换姿势时的压缩回弹。单位是身高
    _extra() {
      const r = { y: 0, sx: 1, sy: 1 }, m = this.mv, s = this.sw;
      if (m && m.hop) { const n = max(1, Math.round(m.ms / 270)), a = abs(sin(m.t / m.ms * PI * n)); r.y -= .17 * a; const g = sm(.32, 0, a); r.sy *= 1 - .09 * g + .04 * a; r.sx *= 1 + .06 * g - .02 * a; }
      if (s && s.turn) { const [a, b] = TURN, k = s.t < a ? sm(0, a, s.t) : 1 - sm(a, a + b, s.t), j = sin(PI * clamp(s.t / (a + b), 0, 1)); r.sx *= 1 - .5 * k; r.sy *= 1 + .03 * j; r.y -= .06 * j; }
      else if (s) { const q = s.t < SWAP ? -.2 * sm(0, SWAP, s.t) : (u => -.2 * Math.exp(-14 * u) * Math.cos(30 * u))(s.t - SWAP); r.sy *= 1 + q; r.sx *= 1 - q * .55; }
      return r;
    }
    _pose(dt) {
      const x = this._extra(), front = this.shown === 'front', p = this.p;
      this.front.group.visible = this.vis && front; this.front.tick(dt, x, front && this.vis);
      for (const n in this.poses) {
        const q = this.poses[n]; if (!q.g) continue; q.g.visible = this.vis && this.shown === n; if (!q.g.visible) continue;
        q.p.tick && q.p.tick(dt, { speed: this.F.speed, moving: !!this.mv, vx: this.vel.x / p.size, vy: this.vel.y / p.size, inkPaw: !!this.F.inkPaw, flip: p.flip });
        q.g.position.set(p.x, -(p.y + x.y * p.size), 0); q.g.scale.set((p.flip ? -1 : 1) * p.size * x.sx, p.size * x.sy, p.size);
      }
      // 影子
      const S = this.shadow.list, on = this.vis && this.F.shadow > 0; this.shadow.g.visible = on; if (!on) return;
      const put = (i, cx, cy, rx, ry, a) => { const m = S[i]; m.visible = a > .003; m.position.set(cx, -cy, -100); m.scale.set(rx, ry, 1); m.material.uniforms.a.value = a * this.F.shadow; };
      if (front) this.front.shadows(put);
      else { const q = this.poses[this.shown], r = q.p.rect ? q.p.rect() : { x: -.5, w: 1 }, air = sm(0, .2, -x.y); if (q.def.shadow === false) S.forEach(m => m.visible = false); else { const cx = p.x + (p.flip ? -1 : 1) * (r.x + r.w / 2) * p.size; put(0, cx, p.y - 1, r.w * .5 * p.size * (1 - .2 * air), .032 * p.size, .3 * (1 - .6 * air)); S[1].visible = S[2].visible = false; } }
    }

    // ---------- 画 ----------
    _drop() { if (this.acc) { this.acc.dispose(); this.acc = null; } }
    _draw(target, cam, n) {
      const R = this.R, T = this.T, blur = this.vis && this.shown === 'front' && this.front.blurAt; let q = null;
      if (blur) {      // 甩头：把头在一小段时间里的多个位置叠起来平均，得到真正的运动模糊
        const w = target ? target.width : Math.round(this.W * this.k * .6), h = target ? target.height : Math.round(this.H * this.k * .6);
        if (!this.acc || this.acc.width !== w || this.acc.height !== h) { this._drop(); this.acc = new T.WebGLRenderTarget(w, h, { depthBuffer: false, type: R.extensions.has('EXT_color_buffer_float') || R.extensions.has('EXT_color_buffer_half_float') ? T.HalfFloatType : T.UnsignedByteType }); }
        R.setRenderTarget(this.acc); R.setScissorTest(false); R.clear(); this.front.smear(n || 7, o => R.render(o, cam)); q = this.front.accQuad; q.material.uniforms.map.value = this.acc.texture; q.visible = true;
      }
      R.setRenderTarget(target); const c = !target && this.F.clip;
      R.setScissorTest(false); R.clear();
      if (c) { R.setScissor(c.x + this.side, this.H - this.up - c.y - c.h, c.w, c.h); R.setScissorTest(true); }
      if (this.vis) R.render(this.scene, cam);
      R.setScissorTest(false); if (q) q.visible = false; if (target) R.setRenderTarget(null);
    }
    // 能拍照的姿势：正面，以及自带取景范围 photo 的姿势（背面坐着）。正转着身按快门，按要转成的那一面拍
    get _shot() { const q = this.poses[this.v]; return q && q.p && q.def.photo ? this.v : 'front'; }
    // 证件照的取景框（设计坐标）：正面是头和胸口，背面放宽到整个背影带尾巴。跟着 place 的位置走，不跟着动作走
    photoFrame(w, h) { const p = this.p, n = this._shot, k = n === 'front' ? { w: .64, x: 0, y: 1.045 } : this.poses[n].def.photo, fw = k.w * p.size, fh = fw * h / w; return { x: p.x + (p.flip ? -k.x : k.x) * p.size - fw / 2, y: p.y - k.y * p.size, w: fw, h: fh }; }
    snapshot(o) {
      o = Object.assign({ w: 300, h: 400, bg: '#fff', type: 'image/jpeg', quality: .92 }, o); const T = this.T, ss = 2, w = Math.round(o.w * ss), h = Math.round(o.h * ss), f = o.frame || this.photoFrame(o.w, o.h);
      const vis = this.vis, shown = this.shown, sw = this.sw; this.vis = true; this.shown = this._shot; this.sw = null;
      const fo = this.front.o, turn = fo.turn; fo.turn = abs(turn) > .5 ? Math.sign(turn) : 0;          // 头正转到一半也按转到位的样子拍，和 state.facing 的判断一致
      const fr = this.front, zoom = fr.zoom, op = fr.R.noseOp; if (op > .5) { fr.zoom = 1; fr.R.noseOp = 1; } else fr.zoom = 0;        // 正扑过来：鼻子贴上来了就按贴满画面拍，还没贴上就按没扑的样子拍
      const rt = new T.WebGLRenderTarget(w, h, { depthBuffer: true }), cam = new T.OrthographicCamera(f.x, f.x + f.w, -f.y, -(f.y + f.h), -4000, 4000); cam.updateProjectionMatrix();
      this.front.frame = f; this._pose(0); const acc = this.acc; this.acc = null; this._draw(rt, cam, 15); this._drop(); this.acc = acc;
      const px = new Uint8Array(w * h * 4); this.R.readRenderTargetPixels(rt, 0, 0, w, h, px); rt.dispose();
      this.front.frame = null; this.vis = vis; this.shown = shown; this.sw = sw; fo.turn = turn; fr.zoom = zoom; fr.R.noseOp = op; this._pose(0);
      // 自己把预乘透明的像素合到底色上，不依赖画布的 preserveDrawingBuffer，Safari 和 Chrome 结果一致
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const clear = !o.bg || o.bg === 'transparent';
      if (!clear) { g.fillStyle = o.bg; g.fillRect(0, 0, w, h); } const im = g.getImageData(0, 0, w, h), d = im.data;
      for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4, j = (h - 1 - y) * w * 4; x < w; x++, i += 4, j += 4) {
        const a = px[j + 3] / 255; if (clear) { d[i + 3] = px[j + 3]; for (let n = 0; n < 3; n++) d[i + n] = a ? px[j + n] / a : 0; } else for (let n = 0; n < 3; n++) d[i + n] = px[j + n] + d[i + n] * (1 - a);
      }
      g.putImageData(im, 0, 0); const out = document.createElement('canvas'); out.width = o.w; out.height = o.h; const u = out.getContext('2d'); u.imageSmoothingQuality = 'high'; u.drawImage(c, 0, 0, o.w, o.h);
      return out.toDataURL(clear ? 'image/png' : o.type, o.quality);
    }

    // ---------- 命中和包围盒 ----------
    rect() {
      if (this.shown === 'front') return this.front.rect(); const p = this.p, q = this.poses[this.shown].p, r = q.rect ? q.rect() : { x: -.5, y: 0, w: 1, h: .8 };
      // 插件的本地坐标 y 向上，y 是包围盒的下边
      const x = p.flip ? -(r.x + r.w) : r.x; return { x: p.x + x * p.size, y: p.y - (r.y + r.h) * p.size, w: r.w * p.size, h: r.h * p.size };
    }
    hit(x, y) {
      if (!this.vis) return false; if (this.shown === 'front') return this.front.hit(x, y);
      const r = this.rect(), m = 12; return x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m;
    }
  }
  HappyActor.live = new Set(); HappyActor.views = views; HappyActor.EASE = EASE; HappyActor.util = { clamp, sm, mix };
  window.HappyActor = HappyActor;
})();
