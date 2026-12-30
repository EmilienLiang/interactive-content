'use strict';
// 模拟真人玩 S5：看到撤回按钮，隔一会儿点它；关键时刻截图。node qa/sceneC/play.cjs [前缀] [反应毫秒] [最多撤回几条] [宽x高]
const { open } = require('./shot.cjs'), path = require('node:path');
const [pre = 'play', react = '900', max = '9', size = '390x844'] = process.argv.slice(2);
(async () => {
  const { b, p, log } = await open('?scene=S5', size.split('x').map(Number)), t0 = Date.now(), t = () => ((Date.now() - t0) / 1000).toFixed(1), shots = {};
  const snap = async n => { if (shots[n]) return; shots[n] = 1; await p.screenshot({ path: path.join(__dirname, pre + '_' + n + '.png') }); console.log(t() + 's 截图 ' + n); };
  const st = () => p.evaluate(() => ({ cur: Game.current, narr: !!document.querySelector('.narr:not(.bye)'), hint: !!document.querySelector('.hint'), ime: !!document.querySelector('.s5-ime:not([hidden])'), typed: (document.querySelector('.s5-typed') || {}).textContent, timg: !!document.querySelector('.s5-typed img'),
    btns: [...document.querySelectorAll('.s5-recall:not(:disabled)')].map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }), off: document.querySelectorAll('.s5-recall:disabled').length, rows: document.querySelectorAll('.s5-row').length, boss: document.querySelectorAll('.s5-row.boss').length, others: document.querySelectorAll('.s5-row:not(.me):not(.boss)').length, recalls: Game.stats.recalls,
    bottom: (() => { const l = document.querySelector('.s5-list'), i = document.querySelector('.s5-inner'); return l ? Math.round(i.getBoundingClientRect().bottom - l.getBoundingClientRect().bottom) : 0; })() }));
  let seen = 0, done = 0, last = {}, order = '';
  for (; ;) {
    const s = await st(); if (s.cur !== 'S5') { console.log(t() + 's 进入 ' + s.cur + '，recalls=' + last.recalls); break; }
    if (s.narr && +t() > 1.6) await snap('01旁白'); if (s.typed && s.typed.length === 3 && !s.ime) await snap('02字母'); if (s.ime) await snap('03候选'); if (s.hint) { await p.waitForTimeout(350); await snap('04提示'); }
    if (s.typed === '汪') await snap('05汪'); if (s.typed && s.typed.startsWith('ghjk')) await snap('06乱码'); if (s.timg) await snap('07图片进输入框'); if (s.typed && s.typed.endsWith('！！！')) await snap('09感叹号');
    if (s.recalls === 1) await snap('05撤回一条');
    if (s.rows > (last.rows || 0)) { console.log(t() + 's 第 ' + s.rows + ' 条消息，同事 ' + s.others + '，老板 ' + s.boss + '，距底 ' + s.bottom); }
    if (s.rows === 4 && s.others === 0) { await p.waitForTimeout(300); await snap('08图片消息'); }
    if (s.off) await snap('10锁定'); for (const n of [3, 5, 7, 10]) if (s.others === n) { if (n === 10) await p.waitForTimeout(500); await snap('11回复' + n); }
    if (s.boss === 1) { await p.waitForTimeout(200); await snap('12问号'); } if (s.boss === 2) { await p.waitForTimeout(900); await snap('13老板'); await p.waitForTimeout(900); await snap('14收尾'); }
    if (s.btns.length && done < +max) { if (!seen) seen = Date.now(); else if (Date.now() - seen > +react) { const [x, y] = s.btns[0]; await p.touchscreen.tap(x, y); done++; seen = 0; console.log(t() + 's 点撤回 ' + x.toFixed(0) + ',' + y.toFixed(0) + ' 之后 recalls=' + (await st()).recalls); } } else seen = 0;
    last = s; await p.waitForTimeout(40);
  }
  console.log(log.length ? log.join('\n') : '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
