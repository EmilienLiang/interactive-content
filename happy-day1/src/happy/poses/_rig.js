/* Happy 新姿势共用的小型绑定运行时。
   一张图集里放若干图层，每层铺一张网格；每个关节是「绕静止位置的支点转、移、缩」，
   每个顶点对每个关节有一个 0 到 1 的权重，按从末端到根部的顺序依次施加。
   这样弯腿、甩耳朵时毛是弯过去的，不会像剪纸一样整块转。
   坐标：工作坐标（正面坐姿高度 = 720 像素，y 向下），输出换算成脚底中心为原点、坐姿高度 = 1、y 向上。 */
(function (G) {
  'use strict';
  const U = 720;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const TAU = Math.PI * 2, D = Math.PI / 180;

  /* 周期关键帧曲线：[[相位, 值], ...]，单调三次插值，不过冲 */
  function curve(keys) {
    const n = keys.length, X = keys.map(k => k[0]), Y = keys.map(k => k[1]), M = [];
    const sl = i => { const j = (i + 1) % n; let dx = X[j] - X[i]; if (dx <= 0) dx += 1; return (Y[j] - Y[i]) / dx; };
    for (let i = 0; i < n; i++) { const a = sl((i + n - 1) % n), b = sl(i); M[i] = a * b <= 0 ? 0 : 2 * a * b / (a + b); }
    return p => {
      p -= Math.floor(p); let i = n - 1; for (let k = 0; k < n; k++) if (X[k] <= p) i = k; if (p < X[0]) i = n - 1;
      const j = (i + 1) % n; let dx = X[j] - X[i]; if (dx <= 0) dx += 1; let t = p - X[i]; if (t < 0) t += 1; t /= dx;
      const t2 = t * t, t3 = t2 * t;
      return Y[i] * (2 * t3 - 3 * t2 + 1) + M[i] * dx * (t3 - 2 * t2 + t) + Y[j] * (-2 * t3 + 3 * t2) + M[j] * dx * (t3 - t2);
    };
  }

  /* 二阶跟随：耳朵、尾巴、肚皮毛的惯性摆动 */
  function spring(freq, damp) {
    let x = 0, v = 0; const w = TAU * freq;
    return (target, dt) => { let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; while (n--) { v += (w * w * (target - x) - 2 * damp * w * v) * h; x += v * h; } return x; };
  }

  /* 两段骨骼的反解：给定支点和脚的目标，返回上下两段的方向角 */
  function ik(px, py, fx, fy, l1, l2, bend) {
    let dx = fx - px, dy = fy - py, d = Math.hypot(dx, dy); d = clamp(d, Math.abs(l1 - l2) + 1, (l1 + l2) * 0.9995);
    const a = Math.atan2(dy, dx), c = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), a1 = a + bend * c;
    const ex = px + Math.cos(a1) * l1, ey = py + Math.sin(a1) * l1, tx = px + Math.cos(a) * d, ty = py + Math.sin(a) * d;
    return [a1, Math.atan2(ty - ey, tx - ex)];
  }
  const wrap = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

  /* 直通着色器：图是什么颜色画出来就是什么颜色，不受宿主的色彩空间设置影响。贴图用预乘透明，白毛边缘不会出灰边 */
  function material(THREE, tex) {
    if (!tex.premultiplyAlpha || tex.colorSpace !== THREE.NoColorSpace || !tex.generateMipmaps) { tex.premultiplyAlpha = true; tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.needsUpdate = true; }
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    return new THREE.ShaderMaterial({
      uniforms: { map: { value: tex } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, toneMapped: false,
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform sampler2D map;varying vec2 vUv;void main(){gl_FragColor=texture2D(map,vUv,-.4);}'
    });
  }

  /* 沾了印泥的爪尖：按原毛的明暗染成印泥盒里那种暗红（大约 168, 44, 34，暗处更深更纯，亮处略浅），上缘顺着毛丝晕开。正面模型的红爪在 tools/front_layers.py 的 inkpad 里用同一个颜色。
     只在 inkPaw 为真时换到那只爪子所在的图层上，平时用的还是上面那个直通着色器，画面不受影响。单位都按坐姿高 720 计。
     给了图集尺寸 size 就按图集格子定位（逐帧图用），没给就按变形后的位置定位（绑定姿势用，脚背处网格叠起来也不会露断口）。
     at(tip, dir, len, r, k)：爪尖位置、爪尖朝向、染多长、范围半径、浓淡 */
  function inker(THREE, tex, size) {
    const m = material(THREE, tex), V = (x, y) => ({ value: new THREE.Vector2(x, y) }), u = Object.assign(m.uniforms, { sz: V(size ? size[0] : 0, size ? size[1] : 0), off: V(0, 0), f: { value: 1 }, tip: V(0, 0), dir: V(0, 1), g: { value: new THREE.Vector3(50, 80, 1) } });
    m.vertexShader = 'uniform vec2 sz,off;uniform float f;varying vec2 vUv,q0;void main(){vUv=uv;q0=' + (size ? '(vec2(uv.x,1.-uv.y)*sz-off)*f' : 'vec2(position.x,-position.y)*' + U + '.') + ';gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
    m.fragmentShader = `uniform sampler2D map;uniform vec2 tip,dir;uniform vec3 g;varying vec2 vUv,q0;
      float h(float x){return fract(sin(x*12.9898+4.1)*43758.5453);}
      float n(float x){float i=floor(x),f=x-i;f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f)-.5;}
      void main(){vec4 c=texture2D(map,vUv,-.4),b=textureLod(map,vUv,3.5);vec2 q=q0-tip;float s=dot(q,dir),t=dot(q,vec2(-dir.y,dir.x));
        float d=clamp(dot(c.rgb/max(c.a,.02)-b.rgb/max(b.a,.02),vec3(.333)),-.2,.2);
        float e=s+g.x+70.*d+n(t*.42)*n(t*.13+3.)*30.+n(t*.16+9.)*13.+n(t*.06+7.)*9.;
        float m=(.42*smoothstep(-13.,6.,e)+.58*smoothstep(2.,24.,e))*(1.-smoothstep(4.,15.,s))*(1.-smoothstep(.8,1.12,length(q+dir*g.x*.55)/g.y))*.95*g.z;
        float l=dot(c.rgb/max(c.a,.02),vec3(.333))*clamp(1.+2.2*d,.55,1.2);vec3 r=(vec3(.755,.175,.13)*vec3(l,l*l,l*l)+vec3(.0,.012,.01))*c.a;gl_FragColor=vec4(mix(c.rgb,min(r,vec3(c.a)),m),c.a);}`;
    return { mat: m, cell(x, y, f) { u.off.value.set(x, y); u.f.value = f; }, at(tip, dir, len, r, k) { u.tip.value.set(tip[0], tip[1]); u.dir.value.set(dir[0], dir[1]); u.g.value.set(len, r, k == null ? 1 : k); } };
  }

  function build(THREE, tex, atlas, def) {
    const group = new THREE.Group(), [AW, AH] = atlas.size, J = def.joints, parts = [], mat = material(THREE, tex);
    for (const k in J) Object.assign(J[k], { r: 0, x: 0, y: 0, sx: 1, sy: 1 });

    atlas.layers.forEach((L, order) => {
      const spec = def.layers[L.n]; if (!spec) return;
      const [ax, ay, w, h] = L.a, [ox, oy] = spec.at || L.p, st = spec.step || 18, nx = Math.max(1, Math.ceil(w / st)), ny = Math.max(1, Math.ceil(h / st)), N = (nx + 1) * (ny + 1);
      const rest = new Float32Array(N * 2), pos = new Float32Array(N * 3), uv = new Float32Array(N * 2), idx = []; let i = 0;
      for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++, i++) {
        const u = x / nx * w, v = y / ny * h; rest[i * 2] = ox + u; rest[i * 2 + 1] = oy + v; uv[i * 2] = (ax + u) / AW; uv[i * 2 + 1] = 1 - (ay + v) / AH;
        if (x < nx && y < ny) { const a = i, b = i + 1, c = i + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
      }
      const weigh = (q, n) => spec.ops.map(([name, wf]) => { const W = new Float32Array(n); for (let k = 0; k < n; k++) W[k] = typeof wf === 'function' ? wf(q[k * 2], q[k * 2 + 1]) : wf; return [J[name], W]; }), ops = weigh(rest, N);
      const hull = L.h.map((v, k) => v + (k % 2 ? oy : ox)), hn = hull.length / 2, hops = weigh(hull, hn);   // 看得见的轮廓点，只用来算外框
      const geo = new THREE.BufferGeometry(), pa = new THREE.BufferAttribute(pos, 3); pa.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', pa); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 2 + (spec.z != null ? spec.z : order); mesh.frustumCulled = false; mesh.name = L.n; group.add(mesh);
      parts.push({ rest, pos, ops, N, pa, hull, hn, hops, mesh, weigh, n: L.n });
    });

    const [OX, OY] = def.origin, bb = { x0: 0, x1: 0, y0: 0, y1: 0 };
    function apply(ops, k, x, y, out) {
      for (let o = 0; o < ops.length; o++) {
        const j = ops[o][0], w = ops[o][1][k]; if (w === 0) continue;
        let dx = x - j.p[0], dy = y - j.p[1];
        if (j.sx !== 1) dx *= 1 + (j.sx - 1) * w; if (j.sy !== 1) dy *= 1 + (j.sy - 1) * w;
        if (j.r !== 0) { const a = j.r * w, c = Math.cos(a), s = Math.sin(a), t = dx * c - dy * s; dy = dx * s + dy * c; dx = t; }
        x = j.p[0] + dx + j.x * w; y = j.p[1] + dy + j.y * w;
      }
      out[0] = x; out[1] = y;
    }
    const tmp = [0, 0];
    function deform() {
      bb.x0 = bb.y0 = 1e9; bb.x1 = bb.y1 = -1e9;
      for (const p of parts) {
        for (let k = 0; k < p.N; k++) {
          apply(p.ops, k, p.rest[k * 2], p.rest[k * 2 + 1], tmp);
          const X = (tmp[0] - OX) / U, Y = (OY - tmp[1]) / U; p.pos[k * 3] = X; p.pos[k * 3 + 1] = Y;
        }
        for (let k = 0; k < p.hn; k++) {
          apply(p.hops, k, p.hull[k * 2], p.hull[k * 2 + 1], tmp); const X = (tmp[0] - OX) / U, Y = (OY - tmp[1]) / U;
          if (X < bb.x0) bb.x0 = X; if (X > bb.x1) bb.x1 = X; if (Y < bb.y0) bb.y0 = Y; if (Y > bb.y1) bb.y1 = Y;
        }
        p.pa.needsUpdate = true;
      }
    }
    /* 沿一串关节求某点现在的位置（给反解找支点用） */
    function where(names, pt) { let x = pt[0], y = pt[1]; for (const [n, w] of names) { const j = J[n]; let dx = (x - j.p[0]) * (1 + (j.sx - 1) * w), dy = (y - j.p[1]) * (1 + (j.sy - 1) * w); const a = j.r * w, c = Math.cos(a), s = Math.sin(a); x = j.p[0] + dx * c - dy * s + j.x * w; y = j.p[1] + dx * s + dy * c + j.y * w; } return [x, y]; }
    /* 右前爪沾印泥：朝右时是 def.ink.R，镜像后狗自己的右前爪变成另一侧那只，是 def.ink.L。爪尖位置跟着关节走 */
    const dye = def.ink && inker(THREE, tex), dyed = {}; let inked = '';
    for (const w in def.ink) { const s = def.ink[w], p = parts.find(p => p.n === s.layer), a = s.deg * D; dyed[w] = { p, s, ops: p.weigh([s.tip[0], s.tip[1], s.tip[0] - 24 * Math.cos(a), s.tip[1] - 24 * Math.sin(a)], 2) }; }
    function ink(o) {
      if (!dye) return; const w = o && o.inkPaw ? (o.flip ? 'L' : 'R') : '', q = dyed[w];
      if (w !== inked) { inked = w; for (const p of parts) p.mesh.material = q && p === q.p ? dye.mat : mat; }
      if (!q) return; const [x, y] = q.s.tip, a = q.s.deg * D, A = [0, 0], B = [0, 0]; apply(q.ops, 0, x, y, A); apply(q.ops, 1, x - 24 * Math.cos(a), y - 24 * Math.sin(a), B);
      const l = Math.hypot(A[0] - B[0], A[1] - B[1]) || 1; dye.at([A[0] - OX, A[1] - OY], [(A[0] - B[0]) / l, (A[1] - B[1]) / l], q.s.len, q.s.r);
    }
    return { group, J, deform, where, ink, rect: () => ({ x: bb.x0, y: bb.y0, w: bb.x1 - bb.x0, h: bb.y1 - bb.y0 }) };
  }

  /* 一条腿：三个关节（上、下、爪）按沿腿方向的投影自动给权重 */
  function leg(P, E, F, o) {
    o = o || {}; const l1 = Math.hypot(E[0] - P[0], E[1] - P[1]), l2 = Math.hypot(F[0] - E[0], F[1] - E[1]);
    const a1 = Math.atan2(E[1] - P[1], E[0] - P[0]), a2 = Math.atan2(F[1] - E[1], F[0] - E[0]);
    const proj = (A, a, x, y) => (x - A[0]) * Math.cos(a) + (y - A[1]) * Math.sin(a);
    const t0 = o.top != null ? o.top : -l1 * .15, t1 = o.topEnd != null ? o.topEnd : l1 * .45, k = o.soft || 32;
    return {
      P, E, F, l1, l2, a1, a2, bend: o.bend || 1,
      wU: (x, y) => smooth(t0, t1, proj(P, a1, x, y)), wL: (x, y) => smooth(-k, k, proj(E, (a1 + a2) / 2, x, y)), wP: (x, y) => smooth(-k * .7, k * .5, proj(F, a2, x, y)),
      /* 解到目标：body 是身体在这里的转角，s 是整条腿的伸缩 */
      solve(J, n, pivotNow, target, body, s, paw) {
        const r = ik(pivotNow[0], pivotNow[1], target[0], target[1], l1 * s, l2 * s, this.bend), d1 = wrap(r[0] - a1), d2 = wrap(r[1] - a2);
        J[n + 'U'].r = d1 - body; J[n + 'L'].r = wrap(d2 - d1); J[n + 'P'].r = wrap(paw - d2); J[n + 'U'].sx = J[n + 'U'].sy = s;
      },
      joints(n) { return { [n + 'U']: { p: P }, [n + 'L']: { p: E }, [n + 'P']: { p: F } }; },
      ops(n) { return [[n + 'P', this.wP], [n + 'L', this.wL], [n + 'U', this.wU]]; }
    };
  }
  G.HappyPoseRig = { build, material, inker, leg, curve, spring, ik, smooth, clamp, wrap, TAU, D, U };
})(typeof window !== 'undefined' ? window : globalThis);
