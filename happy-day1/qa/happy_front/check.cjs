'use strict';
// 接口检查：node qa/happy_front/check.cjs，用试听页跑证件照、命中、包围盒、裁切、退回、插件、镜像、跳着移动，截图存在本目录
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = path.join(__dirname, '../..');
function find(dir, depth, ok) { if (depth < 0 || !fs.existsSync(dir)) return null; for (const n of fs.readdirSync(dir).sort().reverse()) { const f = path.join(dir, n); if (ok(f)) return f; if (fs.statSync(f).isDirectory()) { const r = find(f, depth - 1, ok); if (r) return r; } } return null; }
(async () => {
  const npx = path.join(os.homedir(), '.npm/_npx'), lib = fs.readdirSync(npx).map(d => path.join(npx, d, 'node_modules/playwright-core')).find(f => fs.existsSync(f));
  const exe = find(path.join(os.homedir(), 'Library/Caches/ms-playwright'), 3, f => /\/(chrome-headless-shell|headless_shell)$/.test(f) && fs.statSync(f).isFile());
  const b = await require(lib).chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu'] }), c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, offline: true }), p = await c.newPage(), log = [];
  p.on('console', m => log.push(m.type() + ': ' + m.text())); p.on('pageerror', e => log.push('报错: ' + e.stack)); p.on('request', r => { if (/^https?:/.test(r.url())) log.push('联网请求: ' + r.url()); });
  await p.goto('file://' + path.join(root, 'audition/happy_front.html')); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const sheet = async (name, list, w, cols) => { const q = await c.newPage(); await q.setContent('<body style="margin:0;background:#888;font:12px sans-serif;color:#fff"><div style="display:grid;gap:6px;grid-template-columns:repeat(' + cols + ',' + w + 'px)">' + list.map(s => '<div><img style="width:' + w + 'px;display:block" src="' + s[1] + '">' + s[0] + '</div>').join('') + '</div>'); await q.setViewportSize({ width: cols * (w + 6), height: 600 }); await q.waitForTimeout(200); await (await q.$('body>div')).screenshot({ path: path.join(__dirname, name + '.jpg'), type: 'jpeg', quality: 88, scale: 'css' }); await q.close(); };
  const r = await p.evaluate(async () => {
    window.auto = false; const H = 844, cv = document.querySelector('#happy'), res = { photos: [], stage: [], text: {} }, T = res.text, st = () => { const s = h.state; return s.facing + ['blur', 'eyesClosed', 'tongue', 'nose', 'tailOnly'].filter(v => s[v]).map(v => ' ' + v).join(''); };
    const home = q => { h.act('idle'); h.look(null); h.set({ sad: 0, pull: .6, inkPaw: false, crumbs: false, clip: null, shadow: 1, tint: null, face: null }); h.place(Object.assign({ x: 195, y: 600, size: 320, flip: false }, q)); h.show(); stepTo(1.2); };
    const shot = (label, draw) => { h.tick(0); const e = document.createElement('canvas'); e.width = 520; e.height = Math.round(520 * cv.height / cv.width); const g = e.getContext('2d'); g.fillStyle = '#efe6d6'; g.fillRect(0, 0, 520, e.height); g.drawImage(cv, 0, 0, 520, e.height); g.scale(520 / 390, 520 / 390); draw && draw(g); res.stage.push([label, e.toDataURL('image/jpeg', .9)]); };
    // 证件照：S1 会用到的全部状态，取景器那种裁切也开着
    for (const [a, t, o] of [['idle', 1], ['lookL', 1], ['lookR', 1], ['yawn', .8], ['tongue', .8], ['shakeOff', .45], ['duck', .9], ['lunge', .6], ['bark', .15], ['tilt', .6], ['popUp', .1], ['idle', .5, { sad: 1 }], ['idle', .5, { crumbs: true }]]) { home(); if (o) { h.set(o); stepTo(.8); } h.act(a); stepTo(t); const t0 = performance.now(), u = h.snapshot({ w: 300, h: 400, bg: '#fff' }); res.photos.push([a + (o ? JSON.stringify(o) : '') + ' → ' + st() + ' ' + Math.round(performance.now() - t0) + 'ms', u]); }
    home({ flip: true }); h.act('lookL'); stepTo(1); res.photos.push(['镜像+lookL → ' + st(), h.snapshot({ w: 300, h: 400, bg: '#cfe3f0' })]);
    home(); h.hide(); res.photos.push(['隐藏时也能拍', h.snapshot({ w: 300, h: 400, bg: '#fff' })]); h.show();
    // 命中：把舞台分格试点，画成点阵；同时画包围盒和锚点
    const probe = g => { for (let y = 6; y < H; y += 12) for (let x = 6; x < 390; x += 12) { g.fillStyle = h.hit(x, y) ? 'rgba(20,130,60,.75)' : 'rgba(200,40,40,.14)'; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); } const r = h.rect(); g.strokeStyle = '#1c62c9'; g.lineWidth = 1.5; g.strokeRect(r.x, r.y, r.w, r.h); for (const n of ['mouth', 'nose', 'eyes', 'head', 'top', 'pawR', 'pawL']) { const q = h.anchor(n); g.fillStyle = '#d0209a'; g.beginPath(); g.arc(q.x, q.y, 3.4, 0, 7); g.fill(); g.font = '10px sans-serif'; g.fillText(n, q.x + 5, q.y + 3); } };
    home(); shot('命中 坐', probe); h.act('sleep'); stepTo(1.2); shot('命中 睡', probe); home({ size: 250, y: 420 }); h.act('held'); stepTo(1); shot('命中 举起', probe); home(); h.act('duck'); stepTo(1); shot('命中 躲', probe); home({ flip: true }); h.act('pawUp'); stepTo(.6); shot('镜像 抬爪', probe);
    // 四向看
    for (const [x, y] of [[20, 100], [370, 100], [20, 760], [370, 760]]) { home(); h.look(x, y); stepTo(1); shot('看向 ' + x + ',' + y, g => { g.fillStyle = '#d33'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }); }
    // 拔河力度
    for (const v of [0, .5, 1]) { home(); h.set({ pull: v }); h.act('tug'); stepTo(1.3); shot('拔河 pull=' + v); }
    // 取景器裁切：躲和扑都限制在框里
    const box = { x: 55, y: 190, w: 280, h: 373 }, frame = g => { g.strokeStyle = '#222'; g.strokeRect(box.x, box.y, box.w, box.h); };
    for (const [a, t] of [['idle', 1], ['duck', 1], ['lunge', .6], ['popUp', .12]]) { home({ x: 195, y: 590, size: 380 }); h.set({ clip: box }); h.act(a); stepTo(t); shot('裁切 ' + a, frame); }
    // 跳着移动
    home({ x: 60, size: 160 }); let done = false; const mv = h.moveTo({ x: 330 }, 1080, { hop: true }).then(() => done = true); for (const s of [.07, .13, .2]) { stepTo(s); shot('跳着走 +' + s); } stepTo(1); await mv; T.moveTo = done + ' 终点 x=' + h.p.x;
    // 一次性动作结束后的归还，以及 promise
    home(); h.act('joy'); stepTo(.5); let ok = 0; const q = h.act('bark').then(() => ok = 1); stepTo(.1); T.oneShot = h.state.act; stepTo(1.2); await q; T.oneShot += ' → ' + h.state.act + ' resolve=' + ok;
    let cut = 0; const q2 = h.act('yawn').then(() => cut = 1); stepTo(.2); h.act('idle'); await q2; T.interrupted = '打断后 resolve=' + cut;
    // 没注册的姿势退回正面；注册一个假插件
    home(); h.view('nosuch'); stepTo(.4); T.fallback = h.state.view + ' 实际显示 ' + h.shown; shot('没注册的姿势'); h.view('front'); stepTo(.4);
    HappyActor.registerView('dummy', { assets: [], create(THREE) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .6), new THREE.MeshBasicMaterial({ color: 0xcc7744 })); m.position.y = .3; return { object3D: m, tick(dt, o) { T.pluginTick = JSON.stringify(o); }, rect: () => ({ x: -.6, y: 0, w: 1.2, h: .6 }) }; } });
    await new Promise(r => setTimeout(r, 60)); h.view('dummy'); stepTo(.06); shot('换姿势压扁'); stepTo(.05); shot('换成插件'); stepTo(.4); shot('插件', g => { const r = h.rect(); g.strokeStyle = '#1c62c9'; g.strokeRect(r.x, r.y, r.w, r.h); }); T.plugin = h.state.view + ' ' + h.state.facing + ' rect ' + JSON.stringify(h.rect()) + ' hit中=' + h.hit(195, 560) + ' hit外=' + h.hit(20, 100); h.view('front'); stepTo(.4);
    // 事件
    const ev = []; const off = ['stamp', 'step', 'land', 'bump', 'bark', 'nose'].map(n => h.on(n, v => ev.push(n + (v || '')))); home(); for (const [a, t] of [['stamp', 1], ['step', 1.4], ['popUp', 1.6], ['bark', 1], ['lunge', 2]]) { h.act(a); stepTo(t); } off.forEach(f => f()); T.events = ev.join(' ');
    // 所有动作在大步长和倍速下是否出现坏数
    let bad = []; const all = Array.isArray(HappyActor.ACTS) ? HappyActor.ACTS : Object.keys(HappyActor.ACTS); for (const n of all) { home(); h.act(n); for (let i = 0; i < 40; i++) { h.tick([.016, .05, .1, .25][i % 4]); for (const k in h.front.L) { const l = h.front.L[k]; if (l.mesh.visible && l.pos.some(v => v !== v || Math.abs(v) > 1e5)) { bad.push(n + '/' + k); i = 99; break; } } } } T.badNumbers = bad.join(' ') || '无'; T.acts = all.join(' ');
    return res;
  });
  // 真实时间下的帧率：正常速度，再把处理器降速 4 倍模拟普通手机
  const cdp = await c.newCDPSession(p), perf = {}; await p.evaluate(() => { h.set({ clip: null }); h.place({ x: 195, y: 600, size: 380 }); });
  for (const rate of [1, 4]) { await cdp.send('Emulation.setCPUThrottlingRate', { rate }); for (const a of ['idle', 'joy', 'held', 'tug', 'shake']) { const v = await p.evaluate(async a => { h.act(a === 'shake' ? 'shakeOff' : a); const T = []; let cpu = 0, last = performance.now(); for (let i = 0; i < 90; i++) { await new Promise(requestAnimationFrame); const t = performance.now(); T.push(t - last); last = t; if (a === 'shake' && i % 45 === 0) h.act('shakeOff'); h.tick(1 / 60); cpu += performance.now() - t; } T.sort((x, y) => x - y); const gl = document.querySelector('#happy').getContext('webgl2'), px = new Uint8Array(4); let g0 = performance.now(); for (let i = 0; i < 20; i++) { h.tick(a === 'shake' ? .02 : 1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return '脚本 ' + (cpu / 90).toFixed(2) + 'ms 含显卡 ' + ((performance.now() - g0) / 20).toFixed(2) + 'ms 帧间隔中位 ' + T[45].toFixed(1) + ' 第95位 ' + T[85].toFixed(1); }, a); perf[a + ' 降速' + rate] = v; } }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); console.log(perf);
  await sheet('t_photo', r.photos, 200, 8); await sheet('t_api', r.stage, 260, 8); console.log(r.text, r.photos.map(v => v[0])); console.log(log.join('\n') || '没有报错，没有联网请求'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
