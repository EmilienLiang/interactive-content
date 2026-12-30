'use strict';
// 合并以后的「不自动往下过」抽查：走到 S1 等快门、S1 S5 S6 S7 的旁白卡就停手，等 25 秒，确认还停在原地。node qa/fix_final/idle.cjs [等几秒]
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), WAIT = +(process.argv[2] || 25);
const NARR = '.narr:not(.bye)';
const sig = p => p.evaluate(() => JSON.stringify([Game.current, Game.stats, (document.querySelector('.narr:not(.bye) p') || {}).textContent || '', !!document.querySelector('.s1-shot') && !document.querySelector('.s1-photo'), document.querySelectorAll('.notice').length, document.querySelectorAll('.s5-row').length, !!document.querySelector('.s6-count')]));
async function gate(p, id, name) {
  await p.waitForTimeout(1500); const a = await sig(p), g = await p.evaluate(() => Game.time.now); await p.waitForTimeout(WAIT * 1000); const c = await sig(p), dt = await p.evaluate(g0 => Game.time.now - g0, g);
  const f = '5不操作_' + id + '_' + name + '.png'; await p.screenshot({ path: path.join(__dirname, f) }); console.log((a === c ? '停住了 ' : '【变了】') + id + ' ' + name + '，游戏内过了 ' + (dt / 1000).toFixed(1) + ' 秒  ' + f + (a === c ? '' : '\n  ' + a + '\n  ' + c)); return a === c;
}
const see = (p, s, ms = 40000) => p.waitForFunction(q => !!document.querySelector(q), s, { timeout: ms, polling: 40 });
const next = async (p, id, to) => { await p.touchscreen.tap(195, 740); await p.waitForFunction(i => Game.current !== i, id, { timeout: 20000 }); const c = await p.evaluate(() => Game.current); console.log(id + ' 点一下旁白以后走到 ' + c + (c === to ? '' : '【不对】')); };
const runs = {
  async S1(p) {
    await see(p, '.s1-shot'); await gate(p, 'S1', '等快门'); await p.click('.s1-shot');
    for (let i = 0; i < 2; i++) { await see(p, '.s1-read:not(.bye)'); await p.waitForTimeout(700); await p.touchscreen.tap(195, 740); await p.waitForTimeout(500); }
    await see(p, NARR); await gate(p, 'S1', '旁白'); await next(p, 'S1', 'S2');
  },
  async S5(p) { await see(p, NARR); await gate(p, 'S5', '旁白'); await p.touchscreen.tap(195, 740); await see(p, '.s5-recall'); console.log('S5 点一下旁白以后走到第一条消息等撤回'); },
  async S6(p) { await see(p, NARR); await gate(p, 'S6', '旁白'); await p.touchscreen.tap(195, 740); await see(p, '.s6-count'); console.log('S6 点一下旁白以后走到收拾残局'); },
  async S7(p) {
    await see(p, '.hint'); await p.mouse.move(195, 810); await p.mouse.down(); await p.mouse.move(195, 420, { steps: 14 }); await see(p, '.s7-status.ok'); await p.mouse.up(); await see(p, '.s7-tap'); await p.waitForTimeout(500); await p.touchscreen.tap(195, 500);
    await see(p, NARR); await gate(p, 'S7', '旁白'); await next(p, 'S7', 'E');
  }
};
(async () => {
  for (const id of Object.keys(runs)) {
    const { b, p, log } = await open('?scene=' + id);
    try { await runs[id](p); } catch (e) { console.log('【中断】' + id + ' ' + e.message.split('\n')[0]); }
    const L = log.filter(l => !/GL Driver|GPU stall/.test(l)); console.log(id + ' 控制台：' + (L.join(' / ') || '没有警告和报错')); await b.close();
  }
})();
