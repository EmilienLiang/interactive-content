'use strict';
// S5 踩键盘的截图和穿模检查：PAGE=dist/dev_fix_office.html node qa/fix_office/keys_v3.cjs 390x844
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), size = process.argv[2] || '390x844', react = +(process.argv[3] || 1500);
(async () => {
  const { b, p, log } = await open('?scene=S5', size.split('x').map(Number)), done = {}, shot = async n => { if (done[n]) return; done[n] = 1; await p.screenshot({ path: path.join(__dirname, 'S5_v3_' + size + '_' + n + '.png') }); };
  // 每一帧都记下它的位置、身体上沿和聊天窗口下沿，最后报出离窗口最近的一次
  await p.evaluate(() => { const L = window.__L = []; (function f() { if (Game.current !== 'S5') return; const w = document.querySelector('.s5-win'), h = Game.happy; if (w && h.isVisible) { const r = h.rect(), q = w.getBoundingClientRect(); L.push([h.p.x, h.p.y, h.p.size, r.y, r.x, r.x + r.w, (q.bottom - Game.ui.y) / Game.ui.scale, h.state.act]); } requestAnimationFrame(f); })(); });
  const st = () => p.evaluate(() => { const q = s => document.querySelector(s), l = q('.s5-list') && q('.s5-list').getBoundingClientRect(); return { cur: Game.current, narr: !!q('.narr:not(.bye)'), ime: !!q('.s5-ime:not([hidden])'), typed: (q('.s5-typed') || {}).textContent || '', timg: !!q('.s5-typed img'), hint: !!q('.hint:not(.bye)'), x: Game.happy.p.x, y: Game.happy.p.y,
    btns: [...document.querySelectorAll('.s5-recall:not(:disabled)')].map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.top >= l.top - 1 && r.bottom <= l.bottom + 1]; }), off: !!q('.s5-recall:disabled'), n: document.querySelectorAll('.s5-row:not(.me):not(.boss)').length, boss: document.querySelectorAll('.s5-row.boss').length }; });
  let t = 0, narr = 0, hid = 0; for (; ;) {
    const s = await st(); if (s.cur !== 'S5') break;
    if (s.narr && ++narr > 40) { await p.mouse.click(195, 500); narr = -999; }
    if (s.typed && !s.ime && (s.typed.length === 2 || s.typed.length > 9)) await shot('打字' + (s.typed.length > 7 ? '乱码' : ''));
    if (s.y < 566) await shot('最里'); if (s.y > 641 && s.typed) await shot('最外'); if (s.x < 136) await shot('最左'); if (s.x > 236 && s.x < 260 && s.typed) await shot('最右'); if (s.ime) { await p.waitForTimeout(250); await shot('候选'); }; if (s.typed.endsWith('！！！')) await shot('感叹号');
    if (s.btns.length) { if (!t) t = Date.now(); if (Date.now() - t > react) { if (s.btns.some(q => !q[2])) hid++; const q = s.btns.find(q => q[2]) || s.btns[0]; await shot('等撤回' + s.btns.length + (s.hint ? '提示' : '')); await p.mouse.click(q[0], q[1]); t = 0; } } else t = 0;
    if (s.off) await shot('锁定'); if (s.n >= 8) await shot('刷屏'); if (s.boss === 2) await shot('老板'); await p.waitForTimeout(15);
  }
  const r = await p.evaluate(() => { const L = window.__L.filter(a => a[4] < 330), on = L.filter(a => a[0] < 300), m = (i, f) => +f(...on.map(a => a[i])).toFixed(1); return { 'x 范围': [m(0, Math.min), m(0, Math.max)], 'y 范围': [m(1, Math.min), m(1, Math.max)], '大小': [m(2, Math.min), m(2, Math.max)], '身体上沿最高': m(3, Math.min), '窗口下沿': m(6, Math.max), '离窗口最近': +Math.min(...L.map(a => a[3] - a[6])).toFixed(1), '各动作离窗口最近': L.reduce((o, a) => { const d = +(a[3] - a[6]).toFixed(1); if (!(a[7] in o) || d < o[a[7]][0]) o[a[7]] = [d, +a[1].toFixed(0)]; return o; }, {}), '爪印': [...document.querySelectorAll('.s-S5 .paw')].length || window.__P, '帧数': L.length }; });
  console.log(size, JSON.stringify(r), 'recalls', await p.evaluate(() => Game.stats && Game.stats.recalls)); console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
