'use strict';
// 试听页按真实方式点一遍：node qa/happy_front/page.cjs；带 --old 路径 时改为测旧模型的每帧开销
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = path.join(__dirname, '../..');
function find(dir, depth, ok) { if (depth < 0 || !fs.existsSync(dir)) return null; for (const n of fs.readdirSync(dir).sort().reverse()) { const f = path.join(dir, n); if (ok(f)) return f; if (fs.statSync(f).isDirectory()) { const r = find(f, depth - 1, ok); if (r) return r; } } return null; }
(async () => {
  const npx = path.join(os.homedir(), '.npm/_npx'), lib = fs.readdirSync(npx).map(d => path.join(npx, d, 'node_modules/playwright-core')).find(f => fs.existsSync(f));
  const exe = find(path.join(os.homedir(), 'Library/Caches/ms-playwright'), 3, f => /\/(chrome-headless-shell|headless_shell)$/.test(f) && fs.statSync(f).isFile());
  const b = await require(lib).chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu'] }), c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, offline: true }), p = await c.newPage(), log = [];
  p.on('console', m => log.push(m.type() + ': ' + m.text())); p.on('pageerror', e => log.push('报错: ' + e.message));
  const old = process.argv.indexOf('--old'), url = old < 0 ? path.join(root, 'audition/happy_front.html') : path.resolve(process.argv[old + 1]);
  // 量每帧：包住页面自己的动画循环，读一个像素逼显卡画完
  await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window), T = window.__t = []; let gls = []; const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { const g = gc.call(this, t, ...a); if (g && /webgl/.test(t) && !gls.includes(g)) gls.push(g); return g; }; const px = new Uint8Array(4); window.requestAnimationFrame = f => raf(ts => { const t0 = performance.now(); f(ts); for (const g of gls) g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); T.push(performance.now() - t0); }); });
  await p.goto('file://' + url); if (old < 0) await p.waitForFunction(() => window.ready); await p.waitForTimeout(1500); await p.evaluate(() => { __t.length = 0; }); await p.waitForTimeout(2500);
  console.log('每帧（脚本加显卡）中位', await p.evaluate(() => { const t = __t.slice().sort((a, b) => a - b); return t.length + ' 帧 ' + t[t.length >> 1].toFixed(2) + 'ms 第95位 ' + t[Math.floor(t.length * .95)].toFixed(2) + 'ms 画布 ' + [...document.querySelectorAll('canvas')].map(c => c.width + 'x' + c.height).join(' '); }));
  if (old >= 0) { await p.screenshot({ path: '/private/tmp/claude-501/s/729661477311/scratchpad/front/old.jpg', type: 'jpeg' }); await b.close(); return; }
  const labels = await p.$$eval('button', l => l.map(e => e.textContent.trim())); console.log(labels.length + ' 个按钮', labels.join(' ')); await p.screenshot({ path: path.join(__dirname, 'page_1.jpg'), type: 'jpeg', quality: 88 });
  const small = await p.$$eval('button', l => l.filter(e => { const r = e.getBoundingClientRect(); return r.height < 32 || r.right > 391 || r.left < 0; }).map(e => e.textContent)); console.log('太小或超出屏幕的按钮', small.join(' ') || '没有');
  for (const e of await p.$$('button')) { const t = (await e.textContent()).trim(); await e.scrollIntoViewIfNeeded(); await e.tap(); await p.waitForTimeout(160); const s = await p.evaluate(() => h.state.act + ' ' + h.state.view); process.stdout.write(t + '→' + s + ' | '); }
  console.log(); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, 'page_2.jpg'), type: 'jpeg', quality: 88 }); console.log(log.join('\n') || '没有报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
