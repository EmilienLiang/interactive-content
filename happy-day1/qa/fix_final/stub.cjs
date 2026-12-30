'use strict';
// 真模型启动失败时的替身认不认识背面：把 WebGL 关掉打开 S1，等它转过身，看朝向、拍一张。node qa/fix_final/stub.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), root = path.join(__dirname, '../..');
const npx = path.join(os.homedir(), '.npm/_npx'), lib = fs.readdirSync(npx).map(d => path.join(npx, d, 'node_modules/playwright-core')).find(f => fs.existsSync(f));
const find = (dir, depth) => { if (depth < 0 || !fs.existsSync(dir)) return null; for (const n of fs.readdirSync(dir).sort().reverse()) { const f = path.join(dir, n); if (/\/(chrome-headless-shell|headless_shell)$/.test(f) && fs.statSync(f).isFile()) return f; if (fs.statSync(f).isDirectory()) { const r = find(f, depth - 1); if (r) return r; } } return null; };
(async () => {
  const b = await require(lib).chromium.launch({ executablePath: find(path.join(os.homedir(), 'Library/Caches/ms-playwright'), 3) }), c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage(), log = [];
  p.on('console', m => log.push(m.type() + ': ' + m.text().split('\n')[0])); p.on('pageerror', e => log.push('报错: ' + e.stack));
  await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  await p.goto('file://' + path.join(root, 'dist/happy-day1.html') + '?scene=S1&mute=1'); await p.waitForFunction(() => window.Game && Game.current && document.querySelector('#veil').hidden, null, { timeout: 30000 });
  console.log('现在用的是 ' + await p.evaluate(() => Game.happy.constructor.name)); const h0 = await p.evaluate(() => Game.happy.rect().h);
  await p.waitForFunction(() => Game.happy.state.view === 'back', null, { timeout: 60000 }); await p.waitForTimeout(300);
  console.log('背面时的状态 ' + await p.evaluate(() => JSON.stringify(Game.happy.state)) + '，高度 ' + h0.toFixed(0) + ' → ' + (await p.evaluate(() => Game.happy.rect().h)).toFixed(0)); await p.screenshot({ path: path.join(__dirname, '6替身_背面.png') });
  await p.waitForFunction(() => Game.happy.state.view === 'back'); await p.evaluate(() => document.querySelector('.s1-shot').click()); await p.waitForSelector('.s1-card'); await p.waitForTimeout(900); await p.screenshot({ path: path.join(__dirname, '6替身_背影照片.png') });
  console.log('照片类型 ' + await p.evaluate(() => Game.stats.photoType) + '\n控制台 ' + log.join('\n  ')); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
