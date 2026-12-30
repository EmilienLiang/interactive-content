// Happy 正面模型：分层贴图、网格变形、动作时序。
// 所有零件都用原画的坐标（1672 x 941，y 向下），脚底中心是 (1138, 895)，头顶到脚底 843。零件由 tools/front_layers.py 切好。
(function () {
  'use strict';
  const A = window.HappyActor, { clamp, sm, mix } = A.util, { sin, cos, PI, abs, max, min, exp, pow, sqrt, hypot, random } = Math, TAU = PI * 2;
  const CX = 1138, CY = 895, TALL = 843, NX = 1139, NY = 398, LAYDROP = 232, HEADLAY = 158;     // NX NY 是颈部转轴；趴下时整体下移、头再往前爪上放
  const bump = k => k <= 0 || k >= 1 ? 0 : sin(PI * k), ease = (a, b, k, dt) => b + (a - b) * exp(-k * dt), env = (t, a, b, c, d) => sm(a, b, t) * sm(d, c, t), gauss = v => exp(-v * v);

  // ---------- 着色器：只有贴图采样，比旧模型便宜得多 ----------
  const VERT = 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const FLAT = 'precision highp float;varying vec2 v;uniform sampler2D map;uniform float op;uniform vec3 tint;\n#ifdef TWO\nuniform sampler2D map2;uniform float k;\n#endif\n#ifdef CHIN\nuniform vec4 occ;uniform float occA;\n#endif\nvoid main(){vec4 c=texture2D(map,v);\n#ifdef TWO\nc=mix(c,texture2D(map2,v),k);\n#endif\n#ifdef CHIN\nvec2 d=(v-occ.xy)/occ.zw;c.rgb*=1.-occA*exp(-dot(d,d));\n#endif\ngl_FragColor=vec4(c.rgb*tint,c.a)*op;}';
  const HEAD = `precision highp float;varying vec2 v;uniform sampler2D a,b,c;uniform float k,op,wet,time;uniform vec2 lids,gaze,e1,e2;uniform vec4 box;uniform vec3 tint;
float S(float l,float h,float x){float t=clamp((x-l)/(h-l),0.,1.);return t*t*(3.-2.*t);}
float lid(vec2 g,float m,float n){return n<.01?0.:m*S(5.,-5.,g.y-(-37.+n*76.))*S(0.,.1,n);}
float shine(vec2 g,float s){float r=length(g*vec2(1.,1.08));
 float glint=exp(-dot(g-vec2(-6.,-8.),g-vec2(-6.,-8.))/(11.+4.*sin(time*5.+s)))+.75*exp(-dot(g-vec2(6.,7.),g-vec2(6.,7.))/(7.+3.*sin(time*6.3+s*2.)));
 float tear=exp(-pow((r-16.5)/2.,2.))*S(3.,13.,g.y)*(.30+.2*sin(time*3.7+g.x*.35+s));return (glint*.9+tear)*S(24.,19.,r);}
void main(){
 vec2 p=vec2(mix(box.x,box.z,v.x),mix(box.y,box.w,1.-v.y)),g1=p-e1,g2=p-e2;
 float w=S(27.,13.,length(g1*vec2(1.,1.15)))+S(27.,13.,length(g2*vec2(1.,1.15)));
 vec2 q=v-vec2(gaze.x/(box.z-box.x),-gaze.y/(box.w-box.y))*w;
 vec4 col=texture2D(a,q);if(k>.002)col=mix(col,texture2D(b,q),k);
 float m1=S(1.25,.85,length(g1/vec2(46.,38.))),m2=S(1.25,.85,length(g2/vec2(46.,38.))),l=max(lid(g1,m1,lids.x),lid(g2,m2,lids.y));
 if(l>.002)col=mix(col,texture2D(c,v),l);
 if(wet>.01)col.rgb+=wet*(1.-l)*(shine(g1,0.)+shine(g2,1.7))*vec3(.92,.96,1.)*col.a;
 gl_FragColor=vec4(min(col.rgb,vec3(col.a))*tint,col.a)*op;}`;

  // ---------- 每个动作：f(t 秒, k 进度, T 目标, D 直接叠加的偏移, R 这一帧的附加信息, g 模型) ----------
  // T 会被平滑追上，D 立刻生效并在换动作时自动衰减，所以动作之间不会跳
  const ACTS = {
    idle: { life: 1, f() { } },

    bark: { once: .5, over: 1, f(t, k, T, D, R, g) {
      const n = g.opts.times || 1, L = .42, u = t % L, i = min(n - 1, t / L | 0), v = t - i * L; g.once = n * L + .08;
      const e = env(v, 0, .07, .2, .34); if (v > .045 && v < .25) R.face = 'bark'; R.faceMs = 45; T.turn = 0;
      D.pitch += .17 * e; D.hy -= 15 * e; D.heave += 10 * e; D.sq += .02 * e - .045 * bump(v / .1); D.y -= 13 * bump((v - .05) / .2); D.jaw += .6 * bump((v - .05) / .18); D.tilt += .03 * sin(v * 30) * e; T.earS += .22 * e; T.tailV = max(T.tailV, 1);
      if (g.barked !== i) { g.barked = i; g.a.emit('bark', i); }
    } },

    popUp: { once: 1.12, body: 'beg', f(t, k, T, D, R, g) {
      const d = g.sink(), H = 128, up = .44, hold = .52, land = .76; let y;
      if (t < up) y = mix(d, -H, 1 - pow(1 - t / up, 2.3)); else if (t < hold) y = -H + 12 * bump((t - up) / (hold - up)); else if (t < land) y = -H * (1 - pow((t - hold) / (land - hold), 2)); else y = 0;
      D.y += y; R.face = t > .1 && t < .98 ? 'pant' : null; R.body = t < land - .03 ? 'beg' : 'sit'; R.rate.beg = 26;
      const b = t - land; if (b > 0) { const q = exp(-8 * b) * cos(25 * b); D.sq -= .13 * q; D.hy += 26 * q; }
      if (t < up) D.sq += .07 * sm(0, .1, t) * sm(up, up * .5, t); D.sq -= .10 * bump((t - up + .02) / .12); D.hy += 16 * bump((t - up + .02) / .13);
      D.tilt += .05 * sin(t * 17) * sm(up, .1, t); T.tailV = 1.3; T.earS = .1;
      if (t >= up && !g.flag) { g.flag = 1; g.a.emit('bump'); } if (t >= land && g.flag === 1) { g.flag = 2; g.a.emit('land'); }
    } },

    lookL: { life: .4, f(t, k, T, D, R, g) { g.turning(-1, t, T, D, R); } },
    lookR: { life: .4, f(t, k, T, D, R, g) { g.turning(1, t, T, D, R); } },

    tilt: { once: 1.7, f(t, k, T, D, R, g) {
      const s = g.side, e = env(t, 0, .1, 1.32, 1.6); T.tilt = s * .335 * e; T.hx = s * 16 * e; T.hy = 8 * e; T.pitch = .05 * e; T.earS = .10 * e; T.lean = -s * 7 * e; T.gx = -s * .9 * e; T.gy = -.6 * e; T.tailV = .65; R.rate.tilt = 15; R.lookK = .3;
      D.tilt += s * .075 * exp(-6 * t) * sin(15 * t) * sm(0, .16, t); D.ear += .1 * bump((t - .55) / .16) + .08 * bump((t - .86) / .14);
    } },

    yawn: { once: 2.25, f(t, k, T, D, R, g) {
      const o = env(t, .30, .62, 1.42, 1.72); T.pitch = .30 * env(t, .12, .6, 1.4, 1.9); T.hy = -20 * o; T.tilt = .07 * o; T.heave = 12 * o; T.earS = -.05 * o; T.lidL = T.lidR = env(t, .04, .26, 1.74, 2.05); T.tailV = .1; R.lookK = 0;
      if (t > .3 && t < 1.64) { R.face = 'yawn'; R.faceMs = 110; } T.jaw = -1 + 1.12 * o; R.rate.jaw = 26; R.rate.pitch = 9; D.hx += 1.6 * sin(t * 31) * o; D.pitch += .012 * sin(t * 24) * o;
      D.hy += 7 * bump((t - 1.78) / .26); D.jaw += .25 * bump((t - 1.72) / .12) + .2 * bump((t - 1.92) / .12);
    } },

    tongue: { life: .5, f(t, k, T, D, R) {
      const e = sm(0, .25, t), w = t * TAU * 3.5; R.face = 'pant'; R.faceMs = 90; D.jaw += e * (.10 + .30 * sin(w)); D.hy += e * 2.6 * sin(w - .6); D.heave += e * 3 * sin(w - .3); T.tilt = .07 * sin(t * 1.25 + .5); T.pitch = .05; T.earS = .05; T.tailV = 1.05;
    } },

    shakeOff: { once: 1.12, f(t, k, T, D, R, g) {
      const roll = u => .50 * env(u, .1, .22, .74, .92) * sin(TAU * 7.2 * (u - .1)), e = env(t, .1, .22, .74, .92), w = TAU * 7.2 * (t - .1);
      if (t > .1 && t < .88) { R.face = 'shake'; R.faceMs = 40; R.blur = roll; R.blurT = t; } T.lidL = T.lidR = t < .9 ? 1 : 0; R.rate.lidL = R.rate.lidR = 40; T.hy = 16 * sm(0, .1, t) * sm(1, .85, t);
      D.tilt += -.13 * bump(t / .16) + roll(t); D.hx += 17 * e * sin(w + .35); D.lean += -13 * e * sin(w - .5); D.sq += .018 * e * sin(w * 2); D.tailA += .16 * e * sin(w); R.stiff = e; T.tailV = .5; R.lookK = 0;
      if (t > .9 && !g.flag) { g.flag = 1; g.ear[0].v += 9; g.ear[1].v += 9; } D.tilt += .06 * sin((t - .9) * 22) * sm(.9, .94, t) * exp(-7 * max(0, t - .9));
    } },

    lunge: { once: 1.55, f(t, k, T, D, R, g) {
      const wind = env(t, 0, .13, .14, .22), z = t < 1.16 ? pow(sm(.13, .37, t), 1.5) : 1 - sm(1.16, 1.42, t), on = sm(.72, .82, z); D.hs -= .06 * wind; D.hy += 26 * wind; D.sq -= .06 * wind; T.earS = .16; R.lookK = 0;
      R.zoom = z; R.noseOp = on; const s = t - .4; R.sniff = on * (.018 * sin(s * 26) + .03 * bump(s / .16) - .03 * bump((s - .22) / .2) - .03 * bump((s - .5) / .2)); R.noseTilt = on * .035 * sin(s * 5);
      if (on > .9 && !g.flag) { g.flag = 1; g.a.emit('nose'); } if (t > 1.36) { const b = t - 1.36; D.hs += .05 * exp(-9 * b) * cos(24 * b); D.hy -= 14 * exp(-9 * b) * cos(24 * b); } T.tailV = 1.1;
    } },

    tug: { f(t, k, T, D, R, g) {
      const p = g.q.pull, e = sm(0, .22, t), w = g.phase(TAU * (1.75 + .9 * p)), a = e * (.12 + .24 * p), yank = pow(max(0, sin(g.phase2(TAU * (.75 + .25 * p)))), 5) * e * (.35 + .65 * p);
      R.face = 'bite'; R.faceMs = 60; D.tilt += a * sin(w) + .04 * e * sin(w * 2.3); D.hx += e * (12 + 30 * p) * sin(w + .35); D.yaw += -.2 * e * sin(w); D.lean += -e * (6 + 16 * p) * sin(w - .7);
      T.y = 12 + 22 * p; T.sq = -.035 - .055 * p; T.hy = 16 + 22 * p; T.pitch = .10; D.y += 15 * yank; D.hy += 38 * yank; D.sq -= .05 * yank; D.pitch -= .12 * yank; T.gy = -1.6; T.lidL = T.lidR = .16 + .2 * p; T.earS = .06; T.tailV = 1.25;
      D.liftR += .3 * e * max(0, sin(w * .5)) * (.3 + p); D.liftL += .3 * e * max(0, -sin(w * .5)) * (.3 + p); R.lookK = .3;
    } },

    pawUp: { life: .6, f(t, k, T, D, R) {
      T.arm = 1; R.rate.arm = 13; D.armR += .055 * sin(t * 3.1) * sm(.3, .6, t); D.armY -= 7 * sin(t * 3.1) * sm(.3, .6, t); T.lean = 11; T.tilt = .075; T.hx = 5; T.earS = .05; T.pitch = .04; T.tailV = .75; D.armS += .07 * exp(-7 * t) * sin(t * 19) * sm(.05, .2, t);
    } },

    stamp: { once: .66, over: 1, f(t, k, T, D, R, g) {
      const hit = .225; R.keep = 1; T.arm = t < hit - .055 ? 1 : 0; R.rate.arm = t < hit - .055 ? 34 : 60; const up = env(t, 0, .13, .16, .22); D.armY -= 52 * up; D.armR += .20 * up; D.armS += .10 * up; D.heave += 13 * up; D.hy -= 12 * up; D.tilt -= .06 * up; T.pitch = .05; T.gy = 1.5 * sm(.1, .2, t); T.lean = 6;
      const b = t - hit; if (b > -.03) { const q = exp(-9 * max(0, b)) * cos(27 * max(0, b)) * sm(-.03, 0, b); D.press += sm(-.03, 0, b) * sm(.36, .14, b); D.sq -= .085 * q; D.hy += 30 * q; D.pitch -= .10 * q; D.lean -= 7 * q; T.earS = .3 * sm(.12, 0, b); }
      if (b >= 0 && !g.flag) { g.flag = 1; g.a.emit('stamp'); }
    } },

    sleep: { body: 'lay', f(t, k, T, D, R, g) {
      const s = sm(.2, .7, t); T.lidL = T.lidR = t > .25 ? 1 : 0; R.rate.lidL = R.rate.lidR = 5; T.breath = 2.2 * s; R.slow = s; T.tilt = .045; T.pitch = -.03; T.tailV = 0; T.earS = 0; R.lookK = 0; R.noBlink = 1; const br = sin(g.br); D.hy += s * -7 * br; D.hs += s * .012 * br; D.jaw += s * .10 * max(0, br);
      const c = (t + 2.2) % 5.6; D.ear += .16 * bump((c - 4.6) / .13) + .12 * bump((c - 4.86) / .12);
    } },

    peek: { once: 1.7, over: 1, f(t, k, T, D, R, g) {
      const e = env(t, 0, .12, .95, 1.35), both = g.hold === 'sleep' ? 1 : 0; if (both) { T.lidR = 1 - .94 * env(t, .05, .2, .95, 1.25); T.lidL = 1; } R.rate.lidR = 20; T.hy -= 20 * e; T.tilt = .10 * e; T.earS = .05 * e; T.gx = -1.3 * e; T.gy = -1.3 * e; R.noBlink = 1; D.ear += .1 * bump((t - .06) / .14); D.hy += 6 * bump((t - 1.3) / .3);
    } },

    // 开心：伸舌头喘气，尾巴猛摇，头左右晃。身体坐稳不蹦不歪，两只前爪踩在地上不动（它真实的样子就是这样）
    joy: { f(t, k, T, D, R, g) {
      const e = sm(0, .3, t), w = t * TAU * 1.05, a = sin(w) + .18 * sin(w * 2.3 + .6), b = t * TAU * 3.6; R.face = 'pant'; R.faceMs = 80; T.earS = .06; T.pitch = .05; T.tailV = 1.75;
      D.tilt += e * .15 * a; D.hx += e * 11 * a; D.yaw += e * .13 * sin(w - .5); D.hy += e * (2.2 * sin(b - .6) + 3 * abs(a)); D.jaw += e * (.08 + .26 * sin(b)); D.heave += e * 2.4 * sin(b - .3);
      const h = t % 3.4; T.lidL = T.lidR = h > 1.7 && h < 2.35 ? 1 : 0; R.rate.lidL = R.rate.lidR = 24; R.noBlink = 1;
    } },

    // 踩键盘、正面挪步：抬爪照旧，身体只留一点点重心移动，看起来是在踩，不是在跳舞
    step: { life: .3, f(t, k, T, D, R, g) {
      const e = sm(0, .2, t), w = g.phase(TAU * 1.75 * max(.2, g.a.F.speed)), s = sin(w), lift = v => pow(max(0, v), .75), i = s > 0 ? 1 : -1; D.liftR += e * lift(s); D.liftL += e * lift(-s); D.lean += e * 3.4 * s; D.hx += e * 2.6 * s; D.tilt += -e * .017 * s; const q = sm(.42, 0, abs(s)); D.sq -= e * .012 * q; D.hy += e * 6 * q;
      T.pitch = -.05; T.gy = 1.1; T.gx = -1.2 * i; T.tailV = 1.15; T.earS = .07; if (t > .1 && g.foot && g.foot !== i) g.a.emit('step', g.foot > 0 ? 'R' : 'L'); g.foot = i;
    } },

    shakeHand: { once: 2.3, f(t, k, T, D, R) {
      T.arm = t < 1.92 ? 1 : 0; R.rate.arm = 14; const e = env(t, .46, .6, 1.5, 1.72), w = TAU * 2.7 * (t - .5); D.armY += 27 * e * sin(w); D.armR += -.085 * e * sin(w); D.hy += 6 * e * sin(w - .5); D.heave -= 5 * e * sin(w - .3); D.armS += .06 * env(t, .1, .3, 1.7, 1.9);
      if (t > .52 && t < 1.95) R.face = 'pant'; T.lean = 11; T.tilt = .06; T.pitch = .06; T.tailV = 1.35; T.earS = .09; T.gy = -.6; const h = env(t, .8, .95, 1.45, 1.6); T.lidL = T.lidR = h; R.noBlink = 1;
    } },

    hopLoop: { f(t, k, T, D, R, g) {
      const P = .68, u = (t % P) / P, gd = .27, n = t / P | 0, e = sm(0, .1, t); R.face = 'pant'; R.faceMs = 80; T.tailV = 1.4; T.pitch = .07; T.earS = .05; D.tilt += .055 * (n % 2 ? 1 : -1) * bump((u - gd) / (1 - gd));
      if (u < gd) { const q = bump(u / gd); D.sq -= e * .15 * q; D.hy += e * 24 * q; } else { const s = (u - gd) / (1 - gd); D.y -= e * 300 * 4 * s * (1 - s); D.sq += e * .065 * sm(.5, 0, s) * sm(0, .08, s); const l = .75 * bump(s); D.liftR += e * l; D.liftL += e * l; }
      if (g.hopN !== n) { if (t > .2) g.a.emit('land'); g.hopN = n; }
    } },

    held: { life: .5, body: 'lift', f(t, k, T, D, R, g) {
      const c = t % 3.4, burst = env(c, 1.5, 1.7, 2.3, 2.6); T.kick = .12 + .75 * burst; T.tailV = .5; T.earS = -.02; T.hy = -4; D.roll += .022 * sin(t * 1.9); D.y += 5 * sin(t * 2.3); T.pitch = .03;
    } }
  };
  A.ACTS = Object.keys(ACTS);

  const REST = { x: 0, y: 0, sq: 0, roll: 0, lean: 0, heave: 0, tilt: 0, yaw: 0, pitch: 0, hx: 0, hy: 0, hs: 1, turn: 0, earS: 0, ear: 0, liftR: 0, liftL: 0, press: 0, arm: 0, armR: 0, armY: 0, armS: 1, jaw: 0, lidL: 0, lidR: 0, gx: 0, gy: 0, tailV: .42, tailA: 0, breath: 1, kick: 0, lay: 0, beg: 0, lift: 0 };
  const RATE = { tilt: 9, yaw: 10, pitch: 9, hx: 9, hy: 10, turn: 10.5, lidL: 30, lidR: 30, gx: 16, gy: 16, arm: 14, lay: 9, beg: 18, lift: 16, y: 11, sq: 12, tailV: 5, kick: 7, breath: 3, jaw: 24 };
  const KEYS = Object.keys(REST);

  class Front {
    static async create(a) { const f = new Front(a), m = a.o.json('hf_rig'); if (!m) throw new Error('缺少 hf_rig.json'); await f.load(m); return f; }
    constructor(a) {
      this.a = a; this.T = a.T; this.group = new a.T.Group(); this.L = {}; this.tint = { value: new a.T.Vector3(1, 1, 1) };
      this.q = Object.assign({ sad: 0, ink: 0, crumbs: 0, pull: 0 }, REST); this.o = Object.assign({ br: 0 }, REST); this.res = {}; this.lastD = {};
      this.hold = 'idle'; this.shot = null; this.t = 0; this.st = 0; this.once = 0; this.opts = {}; this.done = null; this.now = random() * 50; this.br = 0; this.wag = 0; this.side = 1; this.flag = 0; this.R = { rate: {} };
      this.face = { a: 'head', b: 'head', k: 1 }; this.ear = [{ e: 0, v: 0 }, { e: 0, v: 0 }]; this.tail = Array(7).fill(0); this.swing = { e: 0, v: 0 }; this.pv = null; this.w1 = this.w2 = 0;
      this.nextBlink = 1.6; this.blinkAt = -9; this.glance = { at: 2, x: 0, y: 0, until: 0 }; this.root = { x: 0, y: 0, sx: 1, sy: 1, r: 0, z: 1 };
    }

    // ---------- 装载 ----------
    async load(m) {
      this.meta = m; const tex = this.tex = {}; for (const n of Object.keys(m.layers)) tex[n] = await this.a.texture('hf_' + n);
      const flat = (n, nx, ny, order, o) => this._layer(n, nx, ny, order, this._mat(FLAT, Object.assign({ map: { value: tex[n] } }, o && o.u), o && o.d));
      flat('tail', 15, 15, 1); flat('lay', 22, 10, 2); flat('lift', 26, 30, 2); flat('beg', 14, 16, 3, { d: { CHIN: 1 }, u: { occ: { value: new this.T.Vector4() }, occA: { value: 0 } } }); flat('body', 14, 16, 3, { d: { CHIN: 1 }, u: { occ: { value: new this.T.Vector4() }, occA: { value: 0 } } });
      flat('layink', 6, 4, 2.5); flat('liftink', 6, 6, 2.5); flat('begink', 4, 4, 3.5); flat('legL', 6, 16, 4); flat('legR', 6, 16, 5); flat('legRink', 6, 6, 6);
      const D = m.depth, bx = m.layers.head.box; this._layer('head', D.nx, D.ny, 8, this._mat(HEAD, this._headU('closed', bx, [1074.2, 256], [1210.8, 262]))); this._layer('turned', D.nx, D.ny, 10, this._mat(HEAD, this._headU('lookclosed', bx, [1010, 258], [1121, 258])), 'look');
      this.L.turned.mat.uniforms.a.value = this.L.turned.mat.uniforms.b.value = tex.look; this._depth(this.L.head, D); this._depth(this.L.turned, D, 1);
      flat('crumbs', 10, 6, 9); this._depth(this.L.crumbs, D);
      flat('arm', 8, 9, 12, { d: { TWO: 1 }, u: { map2: { value: tex.armink }, k: { value: 0 } } }); flat('nose', 1, 1, 15);
      // 甩头时用来叠加的整屏贴图
      const q = this.accQuad = new this.T.Mesh(new this.T.PlaneGeometry(2, 2), this._mat('precision highp float;varying vec2 v;uniform sampler2D map;void main(){gl_FragColor=texture2D(map,v);}', { map: { value: null } })); q.material.vertexShader = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'; q.renderOrder = 8; q.frustumCulled = false; q.visible = false; this.group.add(q);
      // 尾巴每个顶点挂在哪两节骨头上
      const t = this.L.tail; this.tn = [[1271, 692], [1314, 660], [1352, 618], [1387, 581], [1419, 550], [1456, 532], [1509, 524]]; t.bk = []; t.bt = []; for (let i = 0; i < t.n; i++) { const u = clamp(((t.x[i] - 1271) * .78 + (692 - t.y[i]) * .68) / 44, 0, 5.999), k = u | 0; t.bk.push(k); t.bt.push(u - k); }
    }
    _mat(fs, u, d) { const T = this.T; return new T.ShaderMaterial({ defines: d || {}, uniforms: Object.assign({ op: { value: 1 }, tint: this.tint }, u), vertexShader: VERT, fragmentShader: fs, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, forceSinglePass: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor }); }
    _headU(c, b, e1, e2) { const T = this.T, V = T.Vector2, x = this.tex; return { a: { value: x.head }, b: { value: x.head }, c: { value: x[c] }, k: { value: 0 }, wet: { value: 0 }, time: { value: 0 }, lids: { value: new V() }, gaze: { value: new V() }, e1: { value: new V(...e1) }, e2: { value: new V(...e2) }, box: { value: new T.Vector4(...b) } }; }
    _layer(name, nx, ny, order, mat, meta) {
      const T = this.T, m = this.meta.layers[meta || name], [x0, y0, x1, y1] = m.box, n = (nx + 1) * (ny + 1), l = { name, n, mat, hull: m.hull, x: new Float32Array(n), y: new Float32Array(n), pos: new Float32Array(n * 3), box: m.box }, uv = new Float32Array(n * 2), idx = [];
      for (let j = 0, i = 0; j <= ny; j++) for (let c = 0; c <= nx; c++, i++) { l.x[i] = mix(x0, x1, c / nx); l.y[i] = mix(y0, y1, j / ny); uv[i * 2] = c / nx; uv[i * 2 + 1] = 1 - j / ny; if (c < nx && j < ny) idx.push(i, i + nx + 1, i + 1, i + 1, i + nx + 1, i + nx + 2); }
      const g = l.geo = new T.BufferGeometry(); g.setAttribute('position', l.attr = new T.BufferAttribute(l.pos, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(idx); g.boundingSphere = new T.Sphere(new T.Vector3(), 1e5);
      l.mesh = new T.Mesh(g, mat); l.mesh.frustumCulled = false; l.mesh.renderOrder = order; l.mesh.name = name; this.group.add(l.mesh); this.L[name] = l; return l;
    }
    _depth(l, D, turned) {
      const [bx0, by0, bx1, by1] = this.meta.layers.head.box, at = (x, y) => { const u = clamp((x - bx0) / (bx1 - bx0) * D.nx, 0, D.nx - .001), v = clamp((y - by0) / (by1 - by0) * D.ny, 0, D.ny - .001), i = u | 0, j = v | 0, f = u - i, g = v - j, w = D.nx + 1; return mix(mix(D.v[j * w + i], D.v[j * w + i + 1], f), mix(D.v[(j + 1) * w + i], D.v[(j + 1) * w + i + 1], f), g) / 255; };
      l.z = new Float32Array(l.n); l.ew = new Float32Array(l.n);
      for (let i = 0; i < l.n; i++) {
        const x = l.x[i], y = l.y[i];
        if (turned) { const r = hypot((x - 1090) / 250, (y - 250) / 210), s = gauss(hypot(x - 1000, y - 330) / 90); l.z[i] = 70 * (1 - r * r) + 40 * s; l.ew[i] = x > 1190 ? sm(1190, 1290, x) * sm(150, 320, y) : sm(985, 915, x) * sm(220, 380, y); }
        else { l.z[i] = clamp((at(x, y) - .635) * 390, -36, 74) + 22 * gauss(hypot(x - 1140, y - 316) / 51); l.ew[i] = sm(104, 204, abs(x - 1139)) * sm(152, 322, y); }
      }
    }

    // ---------- 动作调度 ----------
    get name() { return this.shot || this.hold; }
    act(name, opts) {
      const d = ACTS[name]; if (!d) { console.warn('没有这个动作：' + name); return Promise.resolve(); }
      this._finish(); for (const k in this.lastD) this.res[k] = (this.res[k] || 0) + this.lastD[k]; this.lastD = {}; this.flag = 0; this.barked = -1; this.opts = opts || {};
      if (!d.once) { if (this.hold !== name || this.shot) { this.t = 0; this.w1 = this.w2 = 0; this.foot = 0; this.hopN = -1; } this.hold = name; this.shot = null; return Promise.resolve(); }
      this.shot = name; this.st = 0; this.once = d.once; this.side = this.opts.side || (name === 'tilt' ? -this.side : this.side); return new Promise(r => { this.done = r; });
    }
    _finish() { const d = this.done; this.done = null; if (d) d(); }
    jump() { this.pv = null; }                          // 位置瞬移，速度不算
    phase(rate) { return this.w1 += rate * this.dt; }
    phase2(rate) { return this.w2 += rate * this.dt; }
    // 正面完全沉到画面（或裁剪框、照片框）下边需要的距离
    get floor() { const c = this.a.F.clip, f = this.frame; return f ? f.y + f.h : c ? c.y + c.h : this.a.H; }
    sink() { const p = this.a.p; return max(300, (this.floor - (p.y - p.size) + 14) / (p.size / TALL)); }
    turning(s, t, T, D, R) {
      T.turn = s; T.hx = s * 9; T.lean = s * 7; T.tilt = s * -.035 + .012 * sin(t * 1.7); T.earS = .04; T.pitch = .02 * sin(t * 1.1); T.gx = s * 1.4 * sin(t * .9); T.tailV = .55; R.lookK = 0; D.hy += -6 * bump(t / .3); D.ear += .09 * bump((t - .7) / .14) + .07 * bump((t - 2.3) / .13);
    }

    tick(dt, extra, on) {
      this.dt = dt; this.extra = extra; if (dt > 0) this._advance(dt); if (on) this._deform();
    }
    _advance(dt) {
      const q = this.q, F = this.a.F, T = Object.assign({}, REST), D = {}, R = this.R = { rate: {}, lookK: 1, face: null, faceMs: 90, zoom: 0, noseOp: 0, sniff: 0, noseTilt: 0, slow: 0 }; for (const k of KEYS) D[k] = 0;
      this.now += dt; this.t += dt; const n = this.now; q.pull = ease(q.pull, F.pull, 9, dt);
      let d = ACTS[this.hold], s = this.shot && ACTS[this.shot];
      if (s) { this.st += dt; if (this.st >= this.once) { for (const k in this.lastD) this.res[k] = (this.res[k] || 0) + this.lastD[k]; this.shot = null; s = null; this.flag = 0; this.barked = -1; this._finish(); if (this.shot) { s = ACTS[this.shot]; } d = ACTS[this.hold]; } }
      let body = 'sit', life = 0;
      if (!s || s.over) { d.f(this.t, 0, T, D, R, this); body = R.body || d.body || 'sit'; life = d.life || 0; }
      if (s) { s.f(this.st, this.st / this.once, T, D, R, this); if (!s.over) body = R.body || s.body || 'sit'; }
      this.lastD = {}; for (const k of KEYS) if (D[k]) this.lastD[k] = D[k];

      // 走动：正面姿势平移时带一点踏步，不像在滑冰
      const p = this.a.p, u = p.size / TALL, vx = this.a.vel.x / u, vy = this.a.vel.y / u, go = this.a.mv && !this.a.mv.hop && body === 'sit' ? sm(40, 400, hypot(vx, vy)) : 0;
      this.go = ease(this.go || 0, go, 10, dt); if (this.go > .01) { const w = n * TAU * 3, v = sin(w), e = this.go; D.liftR += .55 * e * max(0, v); D.liftL += .55 * e * max(0, -v); D.lean += 2.4 * e * v; D.tilt += -.01 * e * v; D.y -= 4 * e * abs(v); T.tailV = max(T.tailV, 1.1 * e); }

      // 生命感：呼吸、轻微晃动、偶尔瞥一眼、抖耳朵
      const lf = life; T.tilt += lf * .016 * sin(.92 * n); T.yaw += lf * (.028 * sin(.53 * n) + .012 * sin(1.31 * n)); T.pitch += lf * .014 * sin(.81 * n); T.hy += lf * 1.2 * sin(1.24 * n); T.earS += .008 * sin(n * 2.1);
      const G = this.glance; if (n > G.at) { G.at = n + 2.6 + random() * 3.4; G.until = n + .5 + random() * .7; G.x = random() < .5 ? -1 : 1; G.y = random() * 1.2 - .5; G.ear = random() < .6 ? n : 0; }
      if (n < G.until && lf >= .5 && !this.a.gaze) { T.gx += G.x * 1.6 * lf; T.gy += G.y; T.yaw += G.x * .10 * lf; T.tilt += G.x * .03 * lf; } if (G.ear && lf) D.ear += .10 * bump((n - G.ear) / .13) + .08 * bump((n - G.ear - .2) / .12);
      // 看向某个点
      if (this.a.gaze && R.lookK) { const e = this.anchor('eyes'), f = p.flip ? -1 : 1, dx = clamp((this.a.gaze.x - e.x) / (.62 * p.size) * f, -1.25, 1.25), dy = clamp((this.a.gaze.y - e.y) / (.62 * p.size), -1.2, 1.2), k = R.lookK; T.yaw += .27 * dx * k; T.tilt += .05 * dx * k; T.hx += 9 * dx * k; T.pitch += -.17 * dy * k; T.hy += 9 * dy * k; T.gx += 2.6 * dx * k; T.gy += 2 * dy * k; }
      // 委屈：头低、耳朵垂、尾巴停
      q.sad = ease(q.sad, clamp(F.sad, 0, 1), 8, dt); const S = q.sad; T.hy += 34 * S; T.pitch -= .17 * S; T.sq -= .035 * S; T.earS -= .13 * S; T.tailV *= 1 - .95 * S; T.gy -= 1.4 * S; T.hs -= .012 * S; T.tilt += .02 * S * sin(n * .7); if (S > .3) D.hx += .8 * S * sin(n * 23) * sm(.55, 1, sin(n * 1.3)); q.wet = sm(.25, .8, S);
      q.ink = ease(q.ink, F.inkPaw ? 1 : 0, 9, dt); q.crumbs = ease(q.crumbs, F.crumbs ? 1 : 0, 9, dt); this.tint.value.set(...(F.tint || [1, 1, 1]));

      // 眨眼
      if (n >= this.nextBlink) { this.blinkAt = n; this.nextBlink = n + (random() < .18 ? .28 : 1.9 + random() * 3.2); } const age = n - this.blinkAt, bl = R.noBlink ? 0 : sm(0, .07, age) * sm(.2, .1, age); D.lidL = max(D.lidL, bl); D.lidR = max(D.lidR, bl);

      // 身体状态：坐、作揖、趴、被举起
      T.lay = body === 'lay' ? 1 : 0; T.beg = body === 'beg' ? 1 : 0; T.lift = body === 'lift' ? 1 : 0;
      const o = this.o; for (const k of KEYS) { q[k] = ease(q[k], T[k], R.rate[k] || RATE[k] || 10, dt); if (this.res[k]) { this.res[k] *= exp(-13 * dt); if (abs(this.res[k]) < 1e-4) this.res[k] = 0; } o[k] = q[k] + D[k] + (this.res[k] || 0); }
      this.zoom = R.zoom; this.br += dt * mix(2.5, 1.55, R.slow); o.br = sin(this.br) * o.breath;

      // 换脸：两张贴图之间快速交叉淡化
      const want = F.face && !R.face ? F.face : R.face || (S > .3 ? 'sad' : 'head'), c = this.face; if (want !== c.b) { if (want === c.a) { c.a = c.b; c.k = 1 - c.k; } else { if (c.k > .5) c.a = c.b; c.k = 0; } c.b = want; } c.k = min(1, c.k + dt * 1000 / (want === 'sad' || c.a === 'sad' ? 220 : R.faceMs));

      // 尾巴：一节带动下一节
      const drive = clamp(o.tailV, 0, 1.8); this.wag += dt * (2.4 + drive * 9.2); const sig = (sin(this.wag) + .11 * sin(this.wag * 2.06)) * (.02 + .20 * drive) * min(1, drive * 5) + o.tailA - .30 * S; this.tail[0] = ease(this.tail[0], sig, 22, dt); for (let i = 1; i < 7; i++) this.tail[i] = ease(this.tail[i], this.tail[i - 1] * (i === 1 ? .5 : .93), 17, dt);

      // 耳朵：弹簧，跟着头的速度甩
      const hp = this._neck(), wx = p.x / u + this._rootX() + hp.x, wy = p.y / u + this._rootY() + hp.y, v = this.pv; let hx = 0, hy = 0, wt = 0; if (v && !this.R.stiff) { hx = clamp((wx - v.x) / dt, -2600, 2600); hy = clamp((wy - v.y) / dt, -2600, 2600); wt = clamp((o.tilt - v.t) / dt, -7, 7); } this.pv = { x: wx, y: wy, t: o.tilt };
      const air = clamp(hy * .00075, -.2, .95);
      for (let i = 0; i < 2; i++) { const e = this.ear[i], g = i ? -1 : 1, goal = o.earS + air + g * (-wt * .045 + clamp(hx * .0005, -.35, .35)); e.v += (190 * (goal - e.e) - 17 * e.v) * dt; e.e = clamp(e.e + e.v * dt, -.32, 1.15); }
      // 被举着时身体的摆动
      const w = this.swing; w.v += (46 * (clamp(-vx * .0024, -1.1, 1.1) - w.e) - 4.2 * w.v) * dt; w.e = clamp(w.e + w.v * dt, -1.3, 1.3);
    }

    // ---------- 变形：每一部分先在原画坐标里动，再统一做整体变换 ----------
    _rootX() { return this.o.x; }
    _rootY() { const o = this.o; return o.y + (this.extra ? this.extra.y * TALL : 0); }
    _body(x, y, p) {           // 坐姿的身体：越往上动得越多，脚底不动
      const o = this.o, h = clamp((880 - y) / 500, 0, 1.25), sq = o.sq - .44 * o.lay, d = x - 1136, m = sin(clamp(h, 0, 1) * PI);
      p.x = 1136 + d * (1 - sq * .55 + .011 * o.br * m) + o.lean * pow(h, 1.3); p.y = 880 + (y - 880) * (1 + sq) - o.heave * h - 3.2 * o.br * h; return p;
    }
    _neck() { const o = this.o, p = this._body(NX, NY, { x: 0, y: 0 }), l = o.lay; p.x = mix(p.x, NX, l) + o.hx; p.y = mix(p.y, NY + HEADLAY + LAYDROP - 2.4 * o.br, l) + o.hy; if (o.lift > .01) { p.x = mix(p.x, NX + o.hx, o.lift); p.y = mix(p.y, NY + o.hy - 1.5 * o.br, o.lift); } return p; }
    _leg(x, y, p, side) {      // 支撑腿：上端跟身体，爪子踩在原地，抬起时小腿缩短、爪子靠近镜头
      const o = this.o, a = clamp(side ? o.liftL : o.liftR, 0, 1.1), w = sm(820, 560, y), k = sm(600, 835, y), cx = side ? 1210 : 1041, pr = side ? 0 : clamp(o.press, 0, 1); this._body(x, y, p);
      p.x = mix(x, p.x, w); p.y = mix(y, p.y, w); p.y -= a * 122 * k; p.x = cx + (p.x - cx) * (1 + .09 * a * k + .13 * pr * k) + (side ? 5 : -5) * a * k; p.y += pr * 13 * k; return p;
    }
    _headPt(x, y, z, ew, p, tr) {   // 头：耳朵甩动、下巴张合、委屈的眉毛，再按深度做转头视差，最后绕脖子转
      const o = this.o, C = this.hc, left = x < 1139;
      if (ew > 0) { const i = left ? 0 : 1, th = (left ? 1 : -1) * (this.ear[i].e + o.ear), a = th * ew, rx = tr ? (left ? 950 : 1215) : 1140 + (left ? -158 : 158), ry = 212, dx = x - rx, dy = y - ry, c = cos(a), s = sin(a); x = rx + dx * c - dy * s; y = ry + dx * s + dy * c + ew * 20 * C.sad; }
      if (!tr) { const j = o.jaw; if (j && y > 352) y += j * 20 * sm(352, 412, y) * sm(150, 70, abs(x - 1137)); if (C.sad > .02) { y -= C.sad * 9 * (gauss(hypot(x - 1101, (y - 218) * 1.2) / 27) + gauss(hypot(x - 1186, (y - 222) * 1.2) / 27)); y += C.sad * 4 * (gauss(hypot(x - 1040, y - 226) / 30) + gauss(hypot(x - 1246, y - 230) / 30)); } }
      y += -1.3 * sin(this.now * 1.7 + x * .03) * sm(130, 60, y);
      let X = x - NX, Y = y - NY, yaw = tr ? C.yawT : C.yaw; if (tr && C.flip) { X = -X; } const Z = -X * sin(yaw) + z * cos(yaw); X = X * cos(yaw) + z * sin(yaw); Y = Y * C.cp - Z * C.sp; X *= o.hs; Y *= o.hs;
      p.x = C.n.x + X * C.ct - Y * C.st; p.y = C.n.y + X * C.st + Y * C.ct; return p;
    }
    _root(x, y, p) {           // 整体：压扁拉伸、倾斜、位移、放大，最后变成设计坐标
      const r = this.root, dx = (x - CX) * r.sx, dy = (y - CY) * r.sy, X = dx * r.c - dy * r.s + r.x, Y = dx * r.s + dy * r.c + r.y;
      p.x = r.px + r.f * X * r.u; p.y = r.py + Y * r.u; if (r.z !== 1) { p.x = r.tx + (p.x - r.nx) * r.z; p.y = r.ty + (p.y - r.ny) * r.z; } return p;
    }
    _write(l, fn) { const P = this.tmp || (this.tmp = { x: 0, y: 0 }), a = l.pos; for (let i = 0; i < l.n; i++) { fn(l.x[i], l.y[i], P, i); this._root(P.x, P.y, P); a[i * 3] = P.x; a[i * 3 + 1] = -P.y; } l.attr.needsUpdate = true; }
    _prep() {
      const o = this.o, p = this.a.p, e = this.extra || { y: 0, sx: 1, sy: 1 }, r = this.root, u = p.size / TALL; r.u = u; r.f = p.flip ? -1 : 1; r.px = p.x; r.py = p.y; r.sx = e.sx; r.sy = e.sy; r.c = cos(o.roll); r.s = sin(o.roll); r.x = this._rootX(); r.y = this._rootY(); r.z = 1;
      const C = this.hc = { n: this._neck(), ct: cos(o.tilt), st: sin(o.tilt), cp: cos(o.pitch), sp: sin(o.pitch), sad: this.q.sad, flip: o.turn > 0 }, tn = clamp(o.turn, -1, 1), at = abs(tn), sg = tn < 0 ? -1 : 1; C.k = sm(.40, .60, at); C.yaw = o.yaw + sg * min(at, .62) * .85; C.yawT = -sg * (1 - at) * .95 + o.yaw * .5;
      if (this.zoom > 0) {         // 扑镜头：以鼻尖为中心指数放大，最后贴满画面
        const n = this._headPt(1140, 318, 88, 0, {}), s = this._root(n.x, n.y, {}), c = this.a.F.clip, f = this.frame, box = f || c, W = box ? max(box.w, box.h * .75) * 1.12 : max(this.a.W, this.a.H * .75) * 1.05, zf = W * .52 / (56 * u); r.nx = s.x; r.ny = s.y; const m = sm(0, .8, this.zoom); r.tx = mix(s.x, box ? box.x + box.w / 2 : this.a.W / 2, m); r.ty = mix(s.y, box ? box.y + box.h * .5 : this.a.H / 2, m); r.z = exp(Math.log(zf) * this.zoom);
      }
    }
    _head(l, tr) { this._write(l, (x, y, P, i) => this._headPt(x, y, l.z[i], l.ew[i], P, tr)); }
    _deform() {
      const o = this.o, q = this.q, L = this.L, R = this.R, C0 = this._prep(), C = this.hc, r = this.root;
      const show = (n, op) => { const l = L[n]; l.mesh.visible = op > .004; l.mat.uniforms.op.value = min(1, op); return l.mesh.visible; };
      const lay = clamp(o.lay, 0, 1), beg = clamp(o.beg, 0, 1), up = clamp(o.lift, 0, 1), away = R.noseOp > .995 ? 0 : 1, sit = away * (1 - sm(.62, .84, lay)) * (1 - sm(.5, .95, beg)) * (1 - sm(.45, .9, up));
      const arm = clamp(o.arm, 0, 1), armOp = sm(.36, .62, arm) * sit, legOp = sit * (1 - sm(.55, .74, arm)), low = r.z > 5 ? 0 : 1;
      // 身体
      for (const n of ['body', 'beg']) if (show(n, n === 'body' ? sit * low : away * low * sm(0, .5, beg) * (1 - sm(.62, .84, lay)))) {
        this._write(L[n], (x, y, P) => this._body(x, y, P)); const b = L[n].box, U = L[n].mat.uniforms; U.occ.value.set((C.n.x - b[0] + 10 * o.tilt) / (b[2] - b[0]), 1 - (C.n.y + 34 - b[1]) / (b[3] - b[1]), .30, .085); U.occA.value = .15 * (1 - .4 * lay);
      }
      if (show('legL', legOp > 0 || armOp > 0 ? sit * low : 0)) this._write(L.legL, (x, y, P) => this._leg(x, y, P, 1));
      if (show('legR', legOp * low)) { this.la = max(clamp(o.liftR, 0, 1.1), sm(0, .7, arm)); const sv = o.liftR; o.liftR = this.la; this._write(L.legR, (x, y, P) => this._leg(x, y, P, 0)); if (show('legRink', legOp * low * q.ink)) this._write(L.legRink, (x, y, P) => this._leg(x, y, P, 0)); o.liftR = sv; } else L.legRink.mesh.visible = false;
      // 抬起的右前爪：以肘部为轴
      if (show('arm', armOp * low)) {
        const el = this._body(1018, 690, {}), g = sm(.36, 1, arm), sy = mix(.30, 1, g) * o.armS, sx = mix(.86, 1, g) * o.armS, th = o.armR + mix(-.12, 0, g), c = cos(th), s = sin(th); this.armM = { el, sx, sy, c, s };
        this._write(L.arm, (x, y, P) => this._armPt(x, y, P)); L.arm.mat.uniforms.k.value = q.ink;
      }
      if (show('tail', max(sit, away * sm(0, .5, beg)) * low * (1 - sm(.3, .7, lay)))) this._tail();
      if (show('begink', L.beg.mesh.visible ? L.beg.mat.uniforms.op.value * q.ink : 0)) this._write(L.begink, (x, y, P) => this._body(x, y, P));
      const layPt = (x, y, P) => { const st = .55 * (1 - lay), h = clamp((663 - y) / 300, 0, 1), b = sm(.05, .8, h) * o.br; P.x = 1138 + (x - 1138) * (1 - .2 * st + .006 * b); P.y = CY + (y - 663) * (1 + st) - 5.2 * b * sm(1240, 1400, x) - 2.4 * b; if (x > 1440) { const w = pow((x - 1440) / 220, 1.6); P.y -= w * 26 * (this.tail[2] + this.tail[4]); } };
      this.layPt = layPt;
      if (show('lay', away * low * sm(.34, .58, lay))) this._write(L.lay, layPt); if (show('layink', L.lay.mesh.visible ? L.lay.mat.uniforms.op.value * q.ink : 0)) this._write(L.layink, layPt);
      if (show('lift', away * low * sm(.1, .5, up))) this._lift(show('liftink', q.ink)); else L.liftink.mesh.visible = false;
      // 头
      const tk = C.k, hOp = away * (r.z > 12 ? 0 : 1) * (tk > .98 ? 0 : 1), lids = (U, l, rr) => U.lids.value.set(clamp(l, 0, 1), clamp(rr, 0, 1));
      if (show('head', hOp)) { this._head(L.head); const U = L.head.mat.uniforms, f = this.face; U.a.value = this.tex[f.a]; U.b.value = this.tex[f.b]; U.k.value = sm(0, 1, f.k); const yv = f.b === 'yawn' || f.b === 'shake' ? 1 - f.k : f.a === 'yawn' || f.a === 'shake' ? f.k : 1; lids(U, o.lidL * yv, o.lidR * yv); U.gaze.value.set(clamp(o.gx, -3, 3), clamp(o.gy, -2.4, 2.4)); U.wet.value = q.wet * yv; U.time.value = this.now; }
      if (show('crumbs', hOp * q.crumbs * (1 - sm(.2, .6, tk)) * low)) this._head(L.crumbs);
      if (show('turned', away * low * tk)) { this._head(L.turned, 1); const U = L.turned.mat.uniforms, f = C.flip ? 1 : 0; lids(U, f ? o.lidR : o.lidL, f ? o.lidL : o.lidR); U.gaze.value.set((f ? -1 : 1) * clamp(o.gx, -3, 3), clamp(o.gy, -2, 2)); }
      this.blurAt = R.blur && this.face.b === 'shake' && this.face.k > .3 ? R.blurT : 0;
      // 贴满镜头的大鼻子
      if (show('nose', R.noseOp)) { const l = L.nose, a = l.pos, u = 56 * r.u * r.z / 52 * (1 + R.sniff), c = cos(R.noseTilt), s = sin(R.noseTilt), nh = l.box[3]; for (let i = 0; i < 4; i++) { const dx = (l.x[i] - 50) * u, dy = (l.y[i] - nh * .505) * u; a[i * 3] = r.tx + dx * c - dy * s; a[i * 3 + 1] = -(r.ty + dx * s + dy * c); } l.attr.needsUpdate = true; }
    }
    _armPt(x, y, P) { const m = this.armM, dx = (x - 1018) * m.sx, dy = (y - 690) * m.sy, w = sm(690, 600, y); P.x = m.el.x + dx * m.c - dy * m.s; P.y = m.el.y + dx * m.s + dy * m.c + this.o.armY * w; return P; }
    _tail() {
      const l = this.L.tail, N = this.tn, b = this._body(1271, 692, {}), M = []; let ang = 0, px = b.x, py = b.y; const ox = N[0][0], oy = N[0][1];
      for (let i = 0; i < 7; i++) { if (i) { const dx = N[i][0] - N[i - 1][0], dy = N[i][1] - N[i - 1][1], c = cos(ang), s = sin(ang); px += dx * c - dy * s; py += dx * s + dy * c; } ang -= this.tail[i] * .92; M.push([cos(ang), sin(ang), px, py, N[i][0], N[i][1]]); }
      this._write(l, (x, y, P, i) => { let X = 0, Y = 0; const k = l.bk[i], t = l.bt[i]; for (let j = 0; j < 2; j++) { const w = j ? t : 1 - t; if (!w) continue; const m = M[k + j], dx = x - m[4], dy = y - m[5]; X += w * (m[2] + dx * m[0] - dy * m[1]); Y += w * (m[3] + dx * m[1] + dy * m[0]); } P.x = X; P.y = Y; });
    }
    _lift(ink) {
      const o = this.o, r = this.root, sw = this.swing.e, n = this.now, kick = o.kick, floor = (max(this.floor, this.a.H) + 30 - r.py) / r.u + CY - r.y, flop = clamp(this.ear[0].e, -.2, .8);
      const fn = (x, y, P) => {
        const b = sm(700, 1540, y) * sm(872, 945, x) * sm(1452, 1370, x), leg = sm(1190, 1460, y) * b, side = sm(1118, 1156, x), v = sin(n * 17), st = sm(620, 1300, y) * b; let X = x, Y = y;
        X += b * (62 * sw + 12 * sin(n * 1.9 - .8)); Y += st * 14 * max(0, o.heave * .05) - 3 * o.br * sm(520, 760, y) * b;
        Y -= leg * kick * (side * 40 * (v * .5 + .5) + (1 - side) * 40 * (.5 - v * .5)); X += leg * kick * 9 * v;
        // 两只搭着的前爪跟着上下晃
        const al = sm(985, 860, x) * sm(790, 720, y) * sm(430, 520, y), ar = sm(1300, 1425, x) * sm(790, 720, y) * sm(430, 520, y), f = 30 * flop + 7 * sin(n * 2.3) + 10 * kick * v; Y -= al * f + ar * (30 * flop + 7 * sin(n * 2.3 + .7) - 10 * kick * v);
        if (y > 1600 && floor > 1672) { Y = mix(y, max(y, floor), (y - 1600) / 72); X += (x < 1145 ? -1 : 1) * .3 * (Y - y); }     // 袖子一直延伸到画面底边
        P.x = X; P.y = Y;
      };
      this.liftPt = fn; this._write(this.L.lift, fn); if (ink) this._write(this.L.liftink, fn);
    }
    // 甩头：在一小段时间里取 n 个位置，各画一次，叠起来平均
    smear(n, render) {
      const l = this.L.head, o = this.o, tilt = o.tilt, hx = o.hx, t = this.R.blurT, f = this.R.blur, U = l.mat.uniforms, T = this.T, now = f(t), span = .062; l.mat.blendDst = l.mat.blendDstAlpha = T.OneFactor; U.op.value = 1 / n; const v = l.mesh.visible; l.mesh.visible = true;
      for (let i = 0; i < n; i++) { const d = f(t - span * (i / (n - 1))) - now; o.tilt = tilt + d; o.hx = hx + d * 46; this._prep(); this._head(l); render(l.mesh); }
      o.tilt = tilt; o.hx = hx; this._prep(); l.mat.blendDst = l.mat.blendDstAlpha = T.OneMinusSrcAlphaFactor; U.op.value = 1; l.mesh.visible = false; this.smeared = v;
    }

    // ---------- 给总接口用的查询 ----------
    state() {
      const o = this.o, R = this.R, f = this.face, on = n => (f.b === n && f.k > .5) || (f.a === n && f.k <= .5), tn = abs(o.turn) > .5, nose = R.noseOp > .5;
      return { facing: tn ? ((o.turn < 0) !== this.a.p.flip ? 'left' : 'right') : 'front', blur: !nose && !!this.blurAt, eyesClosed: !nose && !!(on('yawn') || on('shake') || (o.lidL > .6 && o.lidR > .6)), tongue: !nose && !tn && on('pant'), nose };
    }
    anchor(n) {
      this._prep(); const h = (x, y, z) => { const p = this._headPt(x, y, z, 0, {}, abs(this.o.turn) > .5); return this._root(p.x, p.y, p); }, t = abs(this.o.turn) > .5;
      if (n[0] === 'p' && (this.o.lift > .5 && this.liftPt || this.o.lay > .5 && this.layPt)) { const up = this.o.lift > .5, R = n === 'pawR', p = {}; if (up) this.liftPt(R ? 812 : 1478, 712, p); else this.layPt(R ? 932 : 1200, 640, p); return this._root(p.x, p.y, p); }
      if (n === 'pawR') { if (this.o.arm > .5 && this.armM) { const p = this._armPt(952, 543, {}); return this._root(p.x, p.y, p); } const p = this._leg(1041, 875, {}, 0); return this._root(p.x, p.y, p); }
      if (n === 'pawL') { const p = this._leg(1210, 875, {}, 1); return this._root(p.x, p.y, p); }
      return n === 'mouth' ? (t ? h(1018, 362, 80) : h(1138, 372, 78)) : n === 'nose' ? (t ? h(990, 312, 100) : h(1140, 318, 96)) : n === 'top' ? h(1140, 60, 0) : n === 'eyes' ? h(1142, 259, 40) : h(1140, 250, 20);
    }
    _hulls(tail) {
      const out = [], add = (n, fn) => { const l = this.L[n]; if (l.mesh.visible && l.hull) out.push(l.hull.map(([x, y]) => { const p = fn(x, y, {}); return this._root(p.x, p.y, p); })); };
      this._prep(); add('head', (x, y, p) => this._headPt(x, y, 0, 0, p)); add('turned', (x, y, p) => this._headPt(x, y, 0, 0, p, 1)); if (!out.length && this.smeared && this.blurAt) out.push(this.L.head.hull.map(([x, y]) => { const p = this._headPt(x, y, 0, 0, {}); return this._root(p.x, p.y, p); }));
      const B = (x, y, p) => this._body(x, y, p); add('body', B); add('beg', B); add('legR', (x, y, p) => this._leg(x, y, p, 0)); add('legL', (x, y, p) => this._leg(x, y, p, 1)); if (this.armM) add('arm', (x, y, p) => this._armPt(x, y, p)); add('lay', (x, y, p) => { p.x = x; p.y = y + LAYDROP; return p; });
      if (this.L.lift.mesh.visible) out.push([[925, 440], [1330, 440], [1430, 700], [1330, 1560], [930, 1560], [850, 700]].map(([x, y]) => this._root(x, y, {}))); if (tail) add('tail', B); return out;
    }
    rect() {
      if (this.R.noseOp > .5) { const r = this.root, w = 100 * 56 * r.u * r.z / 52; return { x: r.tx - w / 2, y: r.ty - w * .67, w, h: w * 1.33 }; }
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const h of this._hulls()) for (const p of h) { a = min(a, p.x); b = min(b, p.y); c = max(c, p.x); d = max(d, p.y); } return c < a ? { x: this.a.p.x - 40, y: this.a.p.y - 80, w: 80, h: 80 } : { x: a, y: b, w: c - a, h: d - b };
    }
    hit(x, y) {
      if (this.R.noseOp > .5) { const r = this.rect(); return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; } const m = 9;
      for (const h of this._hulls(1)) { let inside = false; for (let i = 0, j = h.length - 1; i < h.length; j = i++) { const p = h[i], q = h[j]; if ((p.y > y) !== (q.y > y) && x < (q.x - p.x) * (y - p.y) / (q.y - p.y) + p.x) inside = !inside; const L = hypot(q.x - p.x, q.y - p.y) || 1, t = clamp(((x - p.x) * (q.x - p.x) + (y - p.y) * (q.y - p.y)) / (L * L), 0, 1); if (hypot(p.x + (q.x - p.x) * t - x, p.y + (q.y - p.y) * t - y) < m) return true; } if (inside) return true; } return false;
    }
    shadows(put) {
      const o = this.o, r = this.root, y = this._rootY(), air = sm(6, 220, -y), sunk = sm(20, 160, y), a = (1 - .72 * air) * (1 - sunk) * (1 - sm(.1, .5, clamp(o.lift, 0, 1))) * (this.zoom > .1 ? 0 : 1), u = r.u, X = x => r.px + r.f * (x - CX + o.x) * u, G = r.py, l = clamp(o.lay, 0, 1), k = 1 - .25 * air, lr = clamp(this.la || 0, 0, 1) * (o.arm > .3 ? 1 : 1);
      put(0, X(mix(1158, 1190, l)), G - 9 * u, mix(300, 400, l) * u * k, 30 * u, .34 * a); put(1, X(mix(1041, 1050, l)), G - 3 * u, 112 * u * k, 13 * u, .5 * a * (1 - .75 * lr) * (1 - .4 * l)); put(2, X(mix(1210, 1190, l)), G - 3 * u, 104 * u * k, 13 * u, .5 * a * (1 - .75 * clamp(o.liftL, 0, 1)) * (1 - .4 * l));
    }
  }
  A.Front = Front;
})();
