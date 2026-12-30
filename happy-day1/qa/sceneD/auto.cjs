// 无人操作走完 S6、S7：node qa/sceneD/auto.cjs
const { open } = require('./shot.cjs');
(async () => { for (const q of ['?scene=S6&auto=1&fast=1', '?scene=S7&auto=1&fast=1']) { const { b, p, log } = await open(q), id = q.slice(7, 9), t0 = Date.now(); await p.waitForFunction(i => Game.current !== i, id, { timeout: 90000 }); console.log(q, '走完，用时', (Date.now() - t0) / 1000, JSON.stringify(await p.evaluate(() => [Game.current, Game.stats.cleaned, Game.stats.leftover])), log.filter(l => !/GPU/.test(l)).join('\n') || '无报错'); await b.close(); } })().catch(e => { console.error(e); process.exit(1); });
