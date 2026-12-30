'use strict';
// 「不自动往下过」实测：走到每个要玩家动手的地方就停手，等 WAIT 秒，确认还停在原地。PAGE=dist/dev_fix_office.html node qa/fix_office/idle.cjs S5
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), id = process.argv[2], WAIT = +(process.argv[3] || 40);
(async () => {
  const { b, p, log } = await open('?scene=' + id); let no = 0; const q = s => p.evaluate(s), until = (f, ms = 40000) => p.waitForFunction(f, null, { timeout: ms, polling: 50 });
  const sig = () => q(() => JSON.stringify([Game.current, Game.stats, document.querySelectorAll('.s5-row').length, document.querySelectorAll('.s6-item').length, (document.querySelector('.s6-count') || {}).textContent, (document.querySelector('.s7-clock') || {}).textContent, document.querySelectorAll('.notice').length, !!document.querySelector('.narr')]));
  const gate = async (name, extra) => { await p.waitForTimeout(extra || 3000); const a = await sig(); await p.waitForTimeout(WAIT * 1000); const c = await sig(), f = id + '_idle' + ++no + '_' + name + '.png'; await p.screenshot({ path: path.join(__dirname, f) }); console.log((a === c ? '停住了  ' : '变了！！ ') + id + ' ' + name + '  ' + f + (a === c ? '' : '\n' + a + '\n' + c)); };
  const narr = async () => { await until(() => document.querySelector('.narr:not(.bye)')); await p.waitForTimeout(500); };
  const recall = async () => { const [x, y] = await q(() => { const r = document.querySelector('.s5-recall:not(:disabled)').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await p.touchscreen.tap(x, y); await p.waitForTimeout(400); };
  if (id === 'S5') {
    await narr(); await gate('旁白'); await p.mouse.click(195, 600);
    await until(() => document.querySelector('.s5-recall')); await gate('第一条等撤回'); await recall();
    await until(() => document.querySelectorAll('.s5-row.me').length === 4); await gate('后三条等撤回', 5000); for (let i = 0; i < 3; i++) await recall();
    await until(() => document.querySelectorAll('.s5-row.me').length === 5); await gate('第四条等撤回', 5000); await recall(); await until(() => Game.current === 'S6'); console.log('点完以后正常走到', await q(() => Game.current), 'recalls', await q(() => Game.stats.recalls));
  }
  if (id === 'S6') {
    await narr(); await gate('旁白'); await p.mouse.click(195, 760); await until(() => document.querySelector('.s6-count')); await p.waitForTimeout(500); await p.mouse.click(300, 250);
    await gate('没动手不计时'); await p.mouse.click(300, 560); await p.waitForTimeout(3000); console.log('点了一张纸 3 秒后倒计时', await q(() => document.querySelector('.s6-count').textContent)); await p.screenshot({ path: path.join(__dirname, 'S6_倒计时.png') });
    await until(() => document.querySelector('.notice-wait'), 90000); await gate('最后一条通知'); await p.mouse.click(195, 600); await until(() => Game.current === 'S7'); console.log('点完以后正常走到', await q(() => Game.current), await q(() => JSON.stringify(Game.stats)));
  }
  if (id === 'S7') {
    await until(() => document.querySelector('.hint')); await gate('等玩家举起来', 14000);
    await p.mouse.move(195, 810); await p.mouse.down(); await p.mouse.move(195, 420, { steps: 14 }); await until(() => document.querySelector('.s7-status.ok')); await p.mouse.up();
    await until(() => document.querySelector('.s7-tap')); await gate('看比对结果'); await p.mouse.click(195, 500); await narr(); await gate('旁白'); await p.mouse.click(195, 600); await until(() => Game.current === 'E'); console.log('点完以后正常走到', await q(() => Game.current));
  }
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(id, e); process.exit(1); });
