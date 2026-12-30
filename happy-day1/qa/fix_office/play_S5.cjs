'use strict';
// 模拟玩 S5：PAGE=dist/dev_fix_office.html node qa/fix_office/play_S5.cjs [前缀] [反应毫秒] [宽x高]
const { open } = require('../../tools/shot.cjs'), path = require('node:path');
const [pre = 'S5', react = '900', size = '390x844'] = process.argv.slice(2);
(async () => {
  const { b, p, log } = await open('?scene=S5', size.split('x').map(Number)), t0 = Date.now(), t = () => ((Date.now() - t0) / 1000).toFixed(1), shots = {};
  const snap = async n => { if (shots[n]) return; shots[n] = 1; await p.screenshot({ path: path.join(__dirname, pre + '_' + n + '.png') }); console.log(t() + 's 截图 ' + n); };
  const st = () => p.evaluate(() => ({ cur: Game.current, narr: !!document.querySelector('.narr:not(.bye)'), hint: !!document.querySelector('.hint:not(.bye)'), ime: !!document.querySelector('.s5-ime:not([hidden])'), typed: (document.querySelector('.s5-typed') || {}).textContent, timg: !!document.querySelector('.s5-typed img'),
    btns: [...document.querySelectorAll('.s5-recall:not(:disabled)')].map(e => { const r = e.getBoundingClientRect(), l = document.querySelector('.s5-list').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.top >= l.top - 1 && r.bottom <= l.bottom + 1]; }), off: document.querySelectorAll('.s5-recall:disabled').length, rows: document.querySelectorAll('.s5-row').length, boss: document.querySelectorAll('.s5-row.boss').length, others: document.querySelectorAll('.s5-row:not(.me):not(.boss)').length - 2, recalls: Game.stats.recalls, act: Game.happy.state.act }));
  let seen = 0, last = {};
  for (; ;) {
    const s = await st(); if (s.cur !== 'S5') { console.log(t() + 's 进入 ' + s.cur + '，recalls=' + last.recalls); break; }
    if (s.narr && +t() > 1.9) { await snap('01旁白'); await p.touchscreen.tap(195, 600); await p.waitForTimeout(300); await snap('01b开场'); }
    if (s.typed && s.typed.length === 3 && !s.ime) await snap('02字母'); if (s.ime) { await p.waitForTimeout(200); await snap('03候选'); }
    if (s.hint) { await p.waitForTimeout(350); await snap('04提示' + s.recalls); }
    if (s.typed === '汪') await snap('05汪'); if (s.typed && s.typed.startsWith('ghjk')) await snap('06乱码'); if (s.timg) { await p.waitForTimeout(200); await snap('07图片进输入框'); } if (s.typed && s.typed.endsWith('！！！')) await snap('09感叹号');
    if (s.recalls !== last.recalls && s.recalls) { await p.waitForTimeout(260); await snap('05撤回' + s.recalls); }
    if (s.rows > (last.rows || 0)) console.log(t() + 's 第 ' + s.rows + ' 条消息，同事 ' + s.others + '，老板 ' + s.boss + '，可点按钮 ' + JSON.stringify(s.btns) + ' ' + s.act);
    if (s.off) await snap('10锁定'); for (const n of [3, 6, 10]) if (s.others === n) { await p.waitForTimeout(400); await snap('11回复' + n); }
    if (s.boss === 1) { await p.waitForTimeout(300); await snap('12问号'); } if (s.boss === 2) { await p.waitForTimeout(900); await snap('13老板'); await p.waitForTimeout(700); await snap('14收尾'); }
    if (s.btns.length) { if (!seen) seen = Date.now(); else if (Date.now() - seen > +react) { const [x, y, vis] = s.btns[0]; await p.touchscreen.tap(x, y); seen = 0; console.log(t() + 's 点撤回 ' + x.toFixed(0) + ',' + y.toFixed(0) + ' 可见=' + vis + ' recalls=' + (await st()).recalls); } } else seen = 0;
    last = s; await p.waitForTimeout(40);
  }
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
