'use strict';
// 1 无人操作加速走完；2 不撤前三条、第四条发出后去点旧消息和第四条，确认都撤不回；3 屏幕上出现过的字都在最终文案里；4 点 Happy 有反应
const { open } = require('./shot.cjs'), fs = require('node:fs'), path = require('node:path'), final = fs.readFileSync(path.join(__dirname, '../../script/final_v1.md'), 'utf8');
const left = p => p.waitForFunction(() => Game.current !== 'S5', null, { timeout: 120000 });
(async () => {
  { const { b, p, log } = await open('?scene=S5&auto=1&fast=1'), t = Date.now(); await left(p); console.log('无人操作加速：' + ((Date.now() - t) / 1000).toFixed(1) + ' 秒走完，recalls=' + await p.evaluate(() => Game.stats.recalls), log.length ? log.join('\n') : '控制台干净'); await b.close(); }
  { const { b, p, log } = await open('?scene=S5');
    await p.evaluate(() => { window.__seen = new Set(); const f = () => { const w = document.createTreeWalker(document.querySelector('#stage'), NodeFilter.SHOW_TEXT); while (w.nextNode()) { const s = w.currentNode.textContent.trim(); if (s) __seen.add(s); } }; new MutationObserver(f).observe(document.querySelector('#stage'), { childList: true, subtree: true, characterData: true }); f(); });
    await p.waitForSelector('.narr'); await p.waitForTimeout(1800); await p.touchscreen.tap(195, 300);      // 点掉旁白
    await p.waitForTimeout(700); await p.touchscreen.tap(188, 600); await p.waitForTimeout(120); console.log('点 Happy 后的动作：' + await p.evaluate(() => Game.happy.state.act + '，气泡 ' + document.querySelectorAll('.woof').length));
    await p.waitForFunction(() => document.querySelectorAll('.s5-row.me').length === 5, null, { timeout: 90000 }); await p.waitForTimeout(250);
    const pos = await p.evaluate(() => [...document.querySelectorAll('.s5-recall')].map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, e.disabled]; }));
    console.log('第四条发出后各按钮 ' + JSON.stringify(pos.map(a => a.map(v => typeof v === 'number' ? Math.round(v) : v))));
    for (const i of [3, 4, 4, 3]) { await p.touchscreen.tap(pos[i][0], pos[i][1]); await p.waitForTimeout(60); }
    console.log(await p.evaluate(() => ({ recalls: Game.stats.recalls, 变灰: document.querySelectorAll('.s5-recall:disabled').length, 还能点: document.querySelectorAll('.s5-recall:not(:disabled)').length, 已撤回: document.querySelectorAll('.s5-row.gone').length, 无法撤回小字: [...document.querySelectorAll('.s5-inner>.s5-sys')].length })));
    await left(p); const seen = await p.evaluate(() => [...__seen]), odd = seen.filter(s => !final.includes(s.replace(/^，/, '，')) && !/^\d+:\d+$/.test(s)); console.log('出现过 ' + seen.length + ' 段文字，不在最终文案里的：' + JSON.stringify(odd)); console.log(log.length ? log.join('\n') : '控制台干净'); await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
