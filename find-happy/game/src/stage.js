// stage.js — Three.js 2.5D 舞台
// 底图按深度图位移成浮雕网格，道具是分层贴片，Happy 用独立的正交相机渲染后叠加，
// 最后盖一层「暗场 + 手电 + 暗角」和一层「信号干扰」。所有坐标都用底图的归一化坐标 (u,v)，原点在左上。
function createStage(T, canvas) {
  'use strict';
  const D = 3.2;                 // 静止机位到底图平面的距离（底图半高 = 1）
  const OVERSCAN = 1.07;         // 留给视差的出血
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ease = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setClearColor(0x04060a, 1);
  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(30, 1, 0.05, 30);
  const loader = new T.TextureLoader();
  const texCache = new Map();
  let W = 2, H = 2, dpr = 1, aspect = 1;

  function texture(src) {
    if (!texCache.has(src)) {
      texCache.set(src, loader.loadAsync(src).then(t => {
        t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter;
        t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        return t;
      }));
    }
    return texCache.get(src);
  }
  function image(src) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  }

  // ---------- 底图 ----------
  const plateUniforms = {
    map: { value: null }, gain: { value: new T.Vector3(1, 1, 1) }, sat: { value: 1 }, contrast: { value: 1 },
    lift: { value: 0 }, blur: { value: 0 }, texel: { value: new T.Vector2(1 / 1024, 1 / 1024) }
  };
  const plateMat = new T.ShaderMaterial({
    uniforms: plateUniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `precision highp float;varying vec2 st;uniform sampler2D map;uniform vec3 gain;uniform float sat,contrast,lift,blur;uniform vec2 texel;
      void main(){
        vec3 c=texture2D(map,st).rgb;
        if(blur>.001){ // 说话或特写时把背景轻轻虚掉
          vec2 o=texel*blur*6.;
          c=(c*2.+texture2D(map,st+o).rgb+texture2D(map,st-o).rgb+texture2D(map,st+vec2(o.x,-o.y)).rgb+texture2D(map,st+vec2(-o.x,o.y)).rgb
             +texture2D(map,st+vec2(o.x*1.6,0.)).rgb+texture2D(map,st-vec2(o.x*1.6,0.)).rgb+texture2D(map,st+vec2(0.,o.y*1.6)).rgb+texture2D(map,st-vec2(0.,o.y*1.6)).rgb)/10.;
        }
        float l=dot(c,vec3(.299,.587,.114));
        c=mix(vec3(l),c,sat);c=(c-.5)*contrast+.5+lift;c*=gain;
        gl_FragColor=vec4(c,1.);
      }`
  });
  const plate = { mesh: null, a: 0.5625, depth: null, gx: 0, gy: 0, K: 0.5, gamma: 1 };

  function depthAt(u, v) {
    if (!plate.depth) return 0;
    const x = clamp(u, 0, 1) * plate.gx, y = clamp(v, 0, 1) * plate.gy;
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(plate.gx, x0 + 1), y1 = Math.min(plate.gy, y0 + 1);
    const fx = x - x0, fy = y - y0, n = plate.gx + 1, d = plate.depth;
    return (d[y0 * n + x0] * (1 - fx) + d[y0 * n + x1] * fx) * (1 - fy) + (d[y1 * n + x0] * (1 - fx) + d[y1 * n + x1] * fx) * fy;
  }
  // 底图上的点 (u,v) 在给定深度 z 处的世界坐标。沿静止机位的视线移动，所以正面看时画面不变形。
  function world(u, v, z) {
    if (z === undefined) z = depthAt(u, v) * plate.K;
    const s = (D - z) / D;
    return new T.Vector3((u * 2 - 1) * plate.a * s, (1 - v * 2) * s, z);
  }

  async function setPlate(src, depthSrc, opts = {}) {
    const [tex, dimg] = await Promise.all([texture(src), depthSrc ? image(depthSrc) : null]);
    if (plate.mesh) { scene.remove(plate.mesh); plate.mesh.geometry.dispose(); }
    plate.a = tex.image.width / tex.image.height;
    plate.K = opts.depth === undefined ? 0.5 : opts.depth; plate.gamma = opts.gamma === undefined ? .75 : opts.gamma;
    const gx = plate.gx = 110, gy = plate.gy = Math.round(gx / plate.a);
    const n = gx + 1, m = gy + 1, d = plate.depth = new Float32Array(n * m);
    if (dimg) {
      const c = document.createElement('canvas'); c.width = n; c.height = m;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(dimg, 0, 0, n, m);
      const px = g.getImageData(0, 0, n, m).data;
      for (let i = 0; i < n * m; i++) d[i] = Math.pow(px[i * 4] / 255, plate.gamma);
    }
    const pos = new Float32Array(n * m * 3), uv = new Float32Array(n * m * 2), idx = [];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, u = i / gx, v = j / gy, p = world(u, v, d[k] * plate.K);
      pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z; uv[k * 2] = u; uv[k * 2 + 1] = 1 - v;
      if (i < gx && j < gy) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.setIndex(idx);
    plateUniforms.map.value = tex; plateUniforms.texel.value.set(1 / tex.image.width, 1 / tex.image.height);
    plate.mesh = new T.Mesh(geo, plateMat); plate.mesh.frustumCulled = false; plate.mesh.renderOrder = 0; scene.add(plate.mesh);
  }

  // ---------- 分层贴片 ----------
  const sprites = new Map();
  const spriteFrag = `precision highp float;varying vec2 st;uniform sampler2D map;uniform vec3 gain;uniform float opacity;
    void main(){vec4 c=texture2D(map,st);gl_FragColor=vec4(c.rgb*gain,c.a)*opacity;}`;
  async function addSprite(id, src, o = {}) {
    removeSprite(id);
    const tex = await texture(src); tex.premultiplyAlpha = true; tex.needsUpdate = true;
    const ar = tex.image.width / tex.image.height;
    const mat = new T.ShaderMaterial({
      uniforms: { map: { value: tex }, gain: { value: new T.Vector3(...(o.gain || [1, 1, 1])) }, opacity: { value: o.opacity === undefined ? 1 : o.opacity } },
      vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: spriteFrag, transparent: true, depthTest: false, depthWrite: false,
      blending: o.additive ? T.AdditiveBlending : T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor
    });
    if (o.additive) { mat.blending = T.CustomBlending; mat.blendSrc = T.OneFactor; mat.blendDst = T.OneFactor; }
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 10 + (o.order || 0); mesh.layers.set(o.front ? 1 : 0);
    const s = { id, mesh, mat, ar, o: { at: [.5, .5], w: .3, rot: 0, ...o } };
    sprites.set(id, s); placeSprite(s); scene.add(mesh); return s;
  }
  function placeSprite(s) {
    const { at, w, z, rot } = s.o, zz = z === undefined ? depthAt(at[0], at[1]) * plate.K + .02 : z, p = world(at[0], at[1], zz), k = (D - zz) / D;
    s.mesh.position.copy(p); s.mesh.scale.set(w * 2 * plate.a * k, w * 2 * plate.a * k / s.ar, 1); s.mesh.rotation.z = rot || 0; s.z = zz;
  }
  function removeSprite(id) { const s = sprites.get(id); if (s) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mat.dispose(); sprites.delete(id); } }
  function clearSprites() { for (const id of [...sprites.keys()]) removeSprite(id); }

  // ---------- 尘埃 / 雪 / 灯晕 ----------
  const dot = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c);
  })();
  const fx = [];
  function clearFx() { for (const f of fx) { scene.remove(f.obj); if (f.obj.geometry) f.obj.geometry.dispose(); if (f.obj.material) f.obj.material.dispose(); } fx.length = 0; }
  function addFx(def) {
    if (def.type === 'dust' || def.type === 'snow') {
      const snow = def.type === 'snow', n = def.count || (snow ? 90 : 46), rect = def.rect || [0, 0, 1, 1];
      const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random(); seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = Math.random(); }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      const mat = new T.PointsMaterial({ map: dot, size: snow ? .016 : .022, sizeAttenuation: true, transparent: true, depthTest: false, depthWrite: false,
        blending: T.AdditiveBlending, color: new T.Color(def.color || (snow ? '#dfeaff' : '#ffe2b0')), opacity: def.opacity || (snow ? .75 : .5) });
      const obj = new T.Points(geo, mat); obj.frustumCulled = false; obj.renderOrder = snow ? 1 : 30; obj.layers.set(snow ? 0 : 1); scene.add(obj);
      fx.push({ def, obj, seed, rect, n, snow, base: mat.opacity });
    } else if (def.type === 'glow') {
      const mat = new T.SpriteMaterial({ map: dot, color: new T.Color(def.color || '#ffc27a'), transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending, opacity: def.opacity || .5 });
      const obj = new T.Sprite(mat), z = def.z === undefined ? depthAt(def.at[0], def.at[1]) * plate.K + .01 : def.z, k = (D - z) / D;
      obj.position.copy(world(def.at[0], def.at[1], z)); obj.scale.setScalar((def.r || .2) * 2 * k); obj.renderOrder = 2; obj.layers.set(0); scene.add(obj);
      fx.push({ def, obj, base: mat.opacity, phase: Math.random() * 9 });
    }
  }
  function tickFx(t) {
    for (const f of fx) {
      if (f.seed) {
        const p = f.obj.geometry.attributes.position.array, [u0, v0, u1, v1] = f.rect;
        for (let i = 0; i < f.n; i++) {
          const a = f.seed[i * 4], b = f.seed[i * 4 + 1], c = f.seed[i * 4 + 2], e = f.seed[i * 4 + 3];
          let u, v, z;
          if (f.snow) { v = v0 + (v1 - v0) * ((b + t * (.035 + .05 * c)) % 1); u = u0 + (u1 - u0) * ((a + .03 * Math.sin(t * .6 + e * 9)) % 1); z = .002; }
          else { u = u0 + (u1 - u0) * ((a + .012 * t * (c - .5) + .02 * Math.sin(t * .23 + e * 7)) % 1 + 1) % 1; v = v0 + (v1 - v0) * (((b - t * .006 * (.4 + e)) % 1) + 1) % 1; z = plate.K * (.25 + .9 * c); }
          const w = world(u, v, z); p[i * 3] = w.x; p[i * 3 + 1] = w.y; p[i * 3 + 2] = w.z;
        }
        f.obj.geometry.attributes.position.needsUpdate = true;
        f.obj.material.opacity = f.base * (f.snow ? 1 : .7 + .3 * Math.sin(t * .5));
      } else {
        const fl = f.def.flicker || 0;
        f.obj.material.opacity = f.base * (1 - fl * .5 + fl * .5 * (.6 * Math.sin(t * 7.3 + f.phase) * Math.sin(t * 2.1 + f.phase * 2) + .4 * Math.sin(t * 13.7 + f.phase)));
      }
    }
  }

  // ---------- 全屏层：暗场、手电、暗角、颗粒 ----------
  const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const fsVert = 'varying vec2 st;void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
  const shadeU = { dark: { value: 0 }, ambient: { value: .07 }, torch: { value: new T.Vector2(.5, .5) }, radius: { value: .23 }, vig: { value: .55 },
    aspect: { value: 1 }, time: { value: 0 }, fade: { value: 1 }, ambTint: { value: new T.Vector3(.55, .68, 1) } };
  const shade = new T.Mesh(tri, new T.ShaderMaterial({
    uniforms: shadeU, vertexShader: fsVert, depthTest: false, depthWrite: false, transparent: true,
    blending: T.CustomBlending, blendSrc: T.ZeroFactor, blendDst: T.SrcColorFactor,
    fragmentShader: `precision highp float;varying vec2 st;uniform float dark,ambient,radius,vig,aspect,time,fade;uniform vec2 torch;uniform vec3 ambTint;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){
        vec2 q=(st-torch)*vec2(aspect,1.);float r=length(q)/radius;
        float beam=smoothstep(1.,.45,r)+.18*smoothstep(1.9,.9,r);
        beam*=.93+.07*h(floor(st*vec2(aspect,1.)*90.)+floor(time*18.));
        vec3 lit=mix(ambTint*ambient,vec3(1.,.965,.88),clamp(beam,0.,1.));
        vec3 f=mix(vec3(1.),lit,dark);
        vec2 c=st-.5;float v=1.-vig*smoothstep(.28,.82,length(c*vec2(.85,1.)));
        float g=1.+(h(st*vec2(aspect,1.)*640.+fract(time)*37.)-.5)*.07;
        gl_FragColor=vec4(f*v*g*fade,1.);
      }`
  }));
  shade.frustumCulled = false;
  const noiseU = { amt: { value: 0 }, time: { value: 0 }, aspect: { value: 1 }, scan: { value: 0 } };
  const noise = new T.Mesh(tri, new T.ShaderMaterial({
    uniforms: noiseU, vertexShader: fsVert, depthTest: false, depthWrite: false, transparent: true,
    fragmentShader: `precision highp float;varying vec2 st;uniform float amt,time,aspect,scan;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){
        float t=floor(time*30.);
        float n=h(floor(st*vec2(170.*aspect,170.))+t);
        float band=step(.62,h(vec2(floor(st.y*22.+t*.37),t)));
        float tear=step(.93,h(vec2(floor(st.y*90.),t)));
        float a=amt*clamp(.35+.5*band+.6*tear+.25*n,0.,1.);
        a=max(a,smoothstep(.985,1.,amt));
        vec3 c=vec3(n)*(.25+.75*band);
        float line=.5+.5*sin(st.y*900.);
        a=max(a,scan*.1*line);c=mix(c,vec3(0.),step(amt,.001));
        gl_FragColor=vec4(c,a);
      }`
  }));
  noise.frustumCulled = false;
  const overlayScene = new T.Scene(), overlayCam = new T.Camera(); overlayScene.add(shade); shade.renderOrder = 0; overlayScene.add(noise); noise.renderOrder = 1;

  // ---------- 机位 ----------
  const view = { look: [0, 0], lookT: [0, 0], zoom: 1, zoomT: 1, focus: [.5, .5], focusT: [.5, .5], shake: 0, roll: 0, par: .05, t: 0, hh: 1, pan: [0, 0] };
  function updateCamera(dt) {
    view.t += dt;
    for (let i = 0; i < 2; i++) { view.look[i] = ease(view.look[i], view.lookT[i], 5.5, dt); view.focus[i] = ease(view.focus[i], view.focusT[i], 2.6, dt); }
    view.zoom = ease(view.zoom, view.zoomT, 2.2, dt); view.shake = ease(view.shake, 0, 4.5, dt);
    const hh = Math.min(1, plate.a / aspect) / (OVERSCAN * view.zoom); view.hh = hh;
    const maxX = Math.max(0, plate.a - hh * aspect), maxY = Math.max(0, 1 - hh);
    // 推近时朝关注点靠拢，环顾时在可用范围里平移
    const z = clamp((view.zoom - 1) / .6, 0, 1), fx0 = (view.focus[0] * 2 - 1) * plate.a, fy0 = 1 - view.focus[1] * 2;
    const px = clamp(fx0 * z + view.look[0] * maxX * (1 - .5 * z), -maxX, maxX), py = clamp(fy0 * z + view.look[1] * maxY * .6, -maxY, maxY);
    view.pan[0] = px; view.pan[1] = py;
    const t = view.t, br = .006, sh = view.shake;
    const ox = view.look[0] * view.par + br * Math.sin(t * .47) + br * .5 * Math.sin(t * 1.13 + 1) + sh * .03 * Math.sin(t * 61),
      oy = view.look[1] * view.par * .6 + br * .8 * Math.sin(t * .39 + 2) + sh * .03 * Math.sin(t * 73 + 1);
    cam.fov = 2 * Math.atan(hh / D) * 180 / Math.PI; cam.aspect = aspect;
    cam.position.set(px + ox, py + oy, D); cam.up.set(Math.sin(view.roll + .0035 * Math.sin(t * .31)), 1, 0);
    cam.lookAt(px, py, plate.K * .32); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
  const tmp = new T.Vector3();
  // 底图上的点投到屏幕上的 CSS 像素坐标
  function project(u, v, z) { tmp.copy(world(u, v, z)).project(cam); return [(tmp.x * .5 + .5) * W, (1 - (tmp.y * .5 + .5)) * H]; }

  // ---------- Happy ----------
  const happy = { ready: false, visible: false, at: [.5, .8], h: .36, z: undefined, fade: 0, fadeT: 0, scene: new T.Scene(), cam: new T.OrthographicCamera(-1, 1, 1, -1, .01, 5000), shadows: [], feet: [], rig: null, toys: null, screen: [0, 0, 1] };
  happy.cam.position.z = 1800;
  async function initHappy(art, makeRig, makeToys) {
    const a = { depth: art.depth };
    await Promise.all([['tailMask', art.tailMask], ['tail', art.tail], ['fur', art.fur]].map(async ([k, src]) => {
      const m = await loader.loadAsync(src); m.minFilter = T.LinearMipMapLinearFilter; m.anisotropy = 2; a[k] = m;
    }));
    const rig = happy.rig = makeRig(T, a); happy.scene.add(rig.root); rig.root.position.x = -26;
    const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d'), gr = g.createRadialGradient(96, 96, 0, 96, 96, 96);
    for (const [n, v] of [[0, 1], [.3, .75], [.51, .4], [.79, .12], [1, 0]]) gr.addColorStop(n, 'rgba(255,255,255,' + v + ')');
    g.fillStyle = gr; g.fillRect(0, 0, 192, 192); const map = new T.CanvasTexture(c);
    const sh = (x, y, w, d, opacity) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ alphaMap: map, map, color: 0x1a0f0a, opacity, transparent: true, depthWrite: false, depthTest: false }));
      m.position.set(x, y, -300); m.renderOrder = -1; m.userData.opacity = opacity; happy.scene.add(m); happy.shadows.push(m); return m;
    };
    sh(95, 22, 1040, 155, .22); sh(5, 24, 737, 139, .44); happy.feet = [sh(-104, 2, 259, 26, .84), sh(77, 3, 230, 31, .84)];
    sh(9, 12, 370, 39, .6); sh(188, 42, 247, 43, .52); sh(-180, 38, 203, 32, .39); sh(331, 34, 850, 139, .22).rotation.z = .1;
    happy.toyShadow = sh(0, 0, 170, 44, .34); happy.toyShadow.visible = false;
    if (makeToys) happy.toys = makeToys(T, happy.scene);
    happy.ready = true;
  }
  function setHappy(o) {
    if (o.at) happy.at = o.at; if (o.h) happy.h = o.h; if ('z' in o) happy.z = o.z;
    if (o.tint && happy.rig) happy.rig.common.tint.value.set(...o.tint);
    if ('shadow' in o) happy.shadowK = o.shadow;
    if ('visible' in o) { happy.fadeT = o.visible ? 1 : 0; if (o.instant) happy.fade = happy.fadeT; }
  }
  function renderHappy(pose, dt) {
    happy.fade = ease(happy.fade, happy.fadeT, 6, dt); happy.visible = happy.fade > .01;
    if (!happy.ready) return;
    const rig = happy.rig, z = happy.z === undefined ? depthAt(happy.at[0], happy.at[1]) * plate.K : happy.z;
    const [sx, sy] = project(happy.at[0], happy.at[1], z), s = happy.h / view.hh * H / 881;   // 每个骨骼单位对应的像素
    happy.screen = [sx, sy, s];
    const c = happy.cam; c.left = -sx / s; c.right = (W - sx) / s; c.top = sy / s; c.bottom = -(H - sy) / s; c.updateProjectionMatrix();
    const toyOn = happy.toys && (happy.toys.ball.visible || happy.toys.cookie.visible);
    rig.root.visible = happy.visible;
    if (!happy.visible && !toyOn) return;
    rig.pose(pose); rig.setPart(0, 0); rig.common.fade.value = happy.fade;
    const k = (happy.shadowK === undefined ? 1 : happy.shadowK) * happy.fade, lift = Math.min(1, pose.paw * 1.3);
    for (const m of happy.shadows) m.material.opacity = m.userData.opacity * (m === happy.toyShadow ? 1 : k);
    const S = happy.shadows; S[6].position.set(-207, 69, -300); S[6].scale.set(.77, 1.55, 1); S[6].material.opacity *= 1.56 + .42 * lift;
    const wrist = rig.legs[0].goal, dz = wrist.z - rig.legs[0].wrist.userData.P.z;
    happy.feet[0].position.x = wrist.x + (wrist.x - 37) * dz / (1320 - wrist.z) + rig.root.position.x; happy.feet[0].position.y = 2 - .136 * dz;
    happy.feet[0].material.opacity *= .87 * Math.exp(-6.2 * lift) + .13; happy.feet[0].scale.set(1 + .31 * lift, 1 + 2.37 * lift, 1); S[4].material.opacity *= 1 - .71 * lift;
    renderer.clearDepth(); renderer.render(happy.scene, c);
  }
  // Happy 身上某根骨骼在屏幕上的位置（用于判断是否点到头顶）
  function happyPoint(bone) {
    const v = new T.Vector3(); bone.getWorldPosition(v); v.project(happy.cam); return [(v.x * .5 + .5) * W, (1 - (v.y * .5 + .5)) * H];
  }

  // ---------- 每帧 ----------
  const fade = { v: 0, t: 1, k: 3 };
  function resize(w, h, ratio) {
    W = w; H = h; aspect = w / h; dpr = ratio; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    shadeU.aspect.value = aspect; noiseU.aspect.value = aspect;
  }
  let noiseT = 0;
  // ndt：噪点自己的时钟。画面定格（dt = 0）时噪点照常跳
  function frame(dt, pose, ndt) {
    updateCamera(dt); tickFx(view.t); noiseT += ndt === undefined ? dt : ndt;
    fade.v = ease(fade.v, fade.t, fade.k, dt); shadeU.fade.value = fade.v; shadeU.time.value = view.t; noiseU.time.value = noiseT;
    renderer.clear();
    cam.layers.set(0); renderer.render(scene, cam);
    renderHappy(pose, dt);
    cam.layers.set(1); renderer.render(scene, cam);
    renderer.render(overlayScene, overlayCam);
  }

  return {
    T, renderer, scene, cam, view, plate, plateUniforms, shadeU, noiseU, fade, happy, sprites,
    setPlate, addSprite, removeSprite, clearSprites, placeSprite, addFx, clearFx, depthAt, world, project,
    initHappy, setHappy, happyPoint, resize, frame, texture,
    size: () => [W, H]
  };
}
