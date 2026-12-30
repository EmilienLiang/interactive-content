'use strict';
// 自查用：起一个自己独立的无头浏览器打开成品，按时间点截图，并打印控制台里的警告和报错。几方同时用也不会互相抢浏览器。
//   node tools/shot.cjs "?scene=S3" qa/我的名字/S3 1500,4000,8000       在环节开始后 1.5、4、8 秒各截一张
// 默认用真显卡渲染，流畅度和真机接近；SOFT=1 改用软件渲染。PAGE=别的文件 可以打开别的包。
// 要模拟点按就在自己的脚本里 require：const { open } = require('./shot.cjs')，得到 Playwright 的 page（p.mouse、p.click、p.evaluate）
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = path.join(__dirname, '..'), PAGE = process.env.PAGE ? path.resolve(process.env.PAGE) : path.join(root, 'dist/happy-day1.html');
function find(dir, depth, ok) { if (depth < 0 || !fs.existsSync(dir)) return null; for (const n of fs.readdirSync(dir).sort().reverse()) { const f = path.join(dir, n); if (ok(f)) return f; if (fs.statSync(f).isDirectory()) { const r = find(f, depth - 1, ok); if (r) return r; } } return null; }
async function open(query = '', size = [390, 844]) {
  const npx = path.join(os.homedir(), '.npm/_npx'), lib = fs.readdirSync(npx).map(d => path.join(npx, d, 'node_modules/playwright-core')).find(f => fs.existsSync(f));
  const exe = find(path.join(os.homedir(), 'Library/Caches/ms-playwright'), 3, f => /\/(chrome-headless-shell|headless_shell)$/.test(f) && fs.statSync(f).isFile());
  const b = await require(lib).chromium.launch({ executablePath: exe, args: process.platform === 'darwin' && !process.env.SOFT ? ['--use-angle=metal', '--enable-gpu'] : [] }), c = await b.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: size[0] < 700, deviceScaleFactor: 2 });
  const p = await c.newPage(), log = []; p.on('console', m => log.push(m.type() + ': ' + m.text())); p.on('pageerror', e => log.push('报错: ' + e.stack));
  await p.goto('file://' + PAGE + query); await p.waitForFunction(() => window.Game && Game.current && document.querySelector('#veil').hidden, null, { timeout: 30000 });
  return { b, p, log };
}
module.exports = { open };
if (require.main === module) (async () => {
  const [q = '', out = 'qa/shell/shot', times = '1000'] = process.argv.slice(2), { b, p, log } = await open(q), t0 = Date.now(); fs.mkdirSync(path.dirname(path.join(root, out)), { recursive: true });
  for (const t of times.split(',').map(Number)) { await p.waitForTimeout(Math.max(0, t - (Date.now() - t0))); const f = path.join(root, out + '_' + t + '.png'); await p.screenshot({ path: f }); console.log(f, '当前环节 ' + await p.evaluate(() => Game.current)); }
  console.log(log.length ? log.join('\n') : '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
