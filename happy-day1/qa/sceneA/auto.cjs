'use strict';
// 无人操作检查：三个环节各自 auto + fast 跑完；再各跳过一次，确认没有报错
const { open } = require('./shot.cjs');
const quiet = l => l.filter(s => !/GL Driver|GPU stall/.test(s));
(async () => {
  for (const id of ['S0', 'S1', 'S2']) {
    const { b, p, log } = await open('?scene=' + id + '&auto=1&fast=1'), t0 = Date.now();
    await p.waitForFunction(i => Game.current !== i, id, { timeout: 90000 }); const L = quiet(log);
    console.log(id, '无人操作走完，用时', ((Date.now() - t0) / 1000).toFixed(1) + 's，下一环', await p.evaluate(() => Game.current), '统计', await p.evaluate(() => JSON.stringify(Game.stats)), L.length ? L.join('\n') : '无报错'); await b.close();
  }
  for (const [id, ms] of [['S0', 2500], ['S1', 3000], ['S1', 5200], ['S2', 4500], ['S2', 9000]]) {
    const { b, p, log } = await open('?scene=' + id + (ms > 5000 ? '&auto=1' : '')); await p.waitForTimeout(ms); await p.evaluate(() => Game.skip()); await p.waitForFunction(i => Game.current !== i, id, { timeout: 9000 }); await p.waitForTimeout(1200); const L = quiet(log);
    console.log(id, ms + 'ms 时跳过', L.length ? L.join('\n') : '无报错', 'clip =', await p.evaluate(() => JSON.stringify((Game.happy.F || {}).clip))); await b.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
