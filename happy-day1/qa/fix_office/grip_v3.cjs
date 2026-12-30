'use strict';
// S6 握手的截图：PAGE=dist/dev_fix_office.html node qa/fix_office/grip_v3.cjs 390x844 [1 表示连过程一起截]
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), size = process.argv[2] || '390x844', all = process.argv[3];
(async () => {
  const { b, p, log } = await open('?scene=S6', size.split('x').map(Number)), u = f => p.waitForFunction(f, null, { timeout: 90000, polling: 16 }), shot = n => p.screenshot({ path: path.join(__dirname, 'S6_v3_' + size + '_' + n + '.png') });
  const tap = (x, y) => p.evaluate(([x, y]) => [Game.ui.x + x * Game.ui.scale, Game.ui.y + y * Game.ui.scale], [x, y]).then(q => p.mouse.click(q[0], q[1])), pos = () => p.evaluate(() => { const a = Game.happy.anchor('pawR'), f = document.querySelectorAll('.s6-hand')[1]; return [a.x.toFixed(0), a.y.toFixed(0), f && f.style.transform]; });
  await u(() => document.querySelector('.narr')); await p.waitForTimeout(500); await tap(195, 600); await u(() => document.querySelector('.s6-count')); await p.waitForTimeout(300); await tap(300, 560);
  await u(() => document.querySelector('.s6-hand.in')); if (all) for (let i = 0; i < 4; i++) await shot('过程伸' + i);
  await p.waitForTimeout(all ? 200 : 750); await shot('1伸到跟前');
  await u(() => { const f = document.querySelectorAll('.s6-hand')[1]; return f.classList.contains('in'); }); if (all) for (let i = 0; i < 3; i++) await shot('过程握' + i);
  await u(() => Game.happy.state.act === 'shakeHand'); await p.evaluate(() => { let lo = 1e9, hi = -1e9; window.__y = []; (function f() { if (Game.happy.state.act !== 'shakeHand') return; window.__y.push(Game.happy.anchor('pawR').y); requestAnimationFrame(f); })(); }); await p.waitForTimeout(620);
  // 晃动时按爪子的高低各抓一张
  // 到最高、最低点时把画面停住再截，截完接着走
  await p.evaluate(() => { const raf = window.requestAnimationFrame.bind(window); window.__q = []; window.__raf = raf; window.requestAnimationFrame = f => window.__hold ? (window.__q.push(f), 0) : raf(f); });
  for (const [n, up] of [['2握住a_低', 0], ['2握住b_高', 1], ['2握住c_中', .5]]) {
    await p.evaluate(up => new Promise(done => { let a = null, b = null; const f = () => { const y = Game.happy.anchor('pawR').y; if (Game.happy.state.act !== 'shakeHand' || (up === .5 ? a != null && Math.abs(y - 730) < 2 : a != null && b != null && (up ? b < a && y >= b : b > a && y <= b))) { window.__hold = true; return done(); } a = b; b = y; window.__raf(f); }; f(); }), up);
    await shot(n); console.log(n, await pos()); await p.evaluate(() => { window.__hold = false; window.__q.splice(0).forEach(f => window.__raf(f)); }); await p.waitForTimeout(60); }
  await u(() => document.querySelector('.say.boss')); await p.waitForTimeout(600); await shot('2握住d_说话');
  await u(() => document.querySelector('.s6-hand .paw')); if (all) for (let i = 0; i < 4; i++) await shot('过程松' + i); await p.waitForTimeout(500); await shot('3亮爪印');
  if (all) { await p.waitForTimeout(500); for (let i = 0; i < 3; i++) await shot('过程收' + i); await u(() => !document.querySelector('.s6-hand')); await p.waitForTimeout(100); await shot('过程收完'); }
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
