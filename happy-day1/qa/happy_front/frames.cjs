'use strict';
// 逐帧检查：node qa/happy_front/frames.cjs 输出名 "动作@秒,秒,秒;动作@..." [--dark] [--set '{"sad":1}'] [--size 300] [--y 470] [--w 宽] [--pre idle:1]
// 用固定步长推进动画，把每个时间点的舞台截下来拼成一张表
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = path.join(__dirname, '../..');
function find(dir, depth, ok) { if (depth < 0 || !fs.existsSync(dir)) return null; for (const n of fs.readdirSync(dir).sort().reverse()) { const f = path.join(dir, n); if (ok(f)) return f; if (fs.statSync(f).isDirectory()) { const r = find(f, depth - 1, ok); if (r) return r; } } return null; }
(async () => {
  const [out, spec, ...rest] = process.argv.slice(2), opt = k => { const i = rest.indexOf('--' + k); return i < 0 ? null : rest[i + 1]; };
  const npx = path.join(os.homedir(), '.npm/_npx'), lib = fs.readdirSync(npx).map(d => path.join(npx, d, 'node_modules/playwright-core')).find(f => fs.existsSync(f));
  const exe = find(path.join(os.homedir(), 'Library/Caches/ms-playwright'), 3, f => /\/(chrome-headless-shell|headless_shell)$/.test(f) && fs.statSync(f).isFile());
  const b = await require(lib).chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu'] }), c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), p = await c.newPage(), log = [];
  p.on('console', m => log.push(m.type() + ': ' + m.text())); p.on('pageerror', e => log.push('报错: ' + e.stack));
  await p.goto('file://' + path.join(root, 'audition/happy_front.html')); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const W = +(opt('w') || 300), cols = +(opt('cols') || 6);
  const shots = await p.evaluate(async ({ spec, dark, set, size, y, W, pre }) => {
    window.auto = false; const stage = document.querySelector('#stage'); if (dark) stage.classList.add('dark'); const cv = document.querySelector('#happy'), H = stage.clientHeight / (stage.clientWidth / 390), res = [];
    for (const part of spec.split(';')) {
      const at = part.lastIndexOf('@'), name = part.slice(0, at), times = part.slice(at + 1).split(',').map(Number); h.act('idle'); h.place({ x: 180, y: y || H - 34, size: size || Math.min(400, H * .78) }); h.set({ sad: 0, pull: .6, inkPaw: false, crumbs: false }); stepTo(1.2); if (set) { h.set(set); stepTo(.8); }
      if (pre) for (const q of pre.split(',')) { const [a, n] = q.split(':'); h.act(a); stepTo(+n); }
      const cut = name.indexOf(':'), act = cut < 0 ? name : name.slice(0, cut), o = cut < 0 ? null : name.slice(cut + 1); if (act !== 'none') h.act(act, o ? JSON.parse(o) : undefined); let t = 0;
      for (const s of times) {
        stepTo(s - t); t = s; h.tick(0); const src = cv, k = src.width / 390, w = W * 2, hh = Math.round(w * H / 390), e = document.createElement('canvas'); e.width = w; e.height = hh; const g = e.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, hh), C = dark ? ['#5b6b78', '#45525d'] : ['#f3ede1', '#e6dccb']; gr.addColorStop(0, C[0]); gr.addColorStop(.74, C[0]); gr.addColorStop(.741, C[1]); g.fillStyle = gr; g.fillRect(0, 0, w, hh); g.drawImage(src, 0, 0, w, hh);
        if (h.state.act === 'tug') { const q = h.anchor('mouth'); g.fillStyle = '#c8372d'; g.beginPath(); g.arc(q.x * w / 390, q.y * w / 390, 7, 0, 7); g.fill(); }
        const st = h.state; g.fillStyle = dark ? '#fff' : '#a33'; g.font = '22px sans-serif'; g.fillText(name + ' ' + s.toFixed(2) + 's  ' + ['blur', 'eyesClosed', 'tongue', 'nose', 'tailOnly'].filter(v => st[v]).join(' ') + (st.facing !== 'front' ? ' ' + st.facing : ''), 10, 26); res.push(e.toDataURL('image/jpeg', .9));
      }
    }
    return res;
  }, { spec, dark: rest.includes('--dark'), set: opt('set') ? JSON.parse(opt('set')) : null, size: +opt('size') || 0, y: +opt('y') || 0, W, pre: opt('pre') });
  await p.setContent('<body style="margin:0;background:#888"><div style="display:grid;gap:4px;grid-template-columns:repeat(' + cols + ',' + W + 'px)">' + shots.map(s => '<img style="width:' + W + 'px;display:block" src="' + s + '">').join('') + '</div>');
  await p.setViewportSize({ width: cols * (W + 4), height: 600 }); await p.waitForTimeout(200); const f = path.join(__dirname, out + '.jpg'); await (await p.$('div')).screenshot({ path: f, type: 'jpeg', quality: 86, scale: 'css' }); console.log(f, shots.length + ' 帧'); console.log(log.join('\n') || '没有报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
