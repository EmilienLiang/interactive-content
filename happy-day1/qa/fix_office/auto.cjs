'use strict';
// 自动模式从 S5 一直走到报告页，并数一遍 Happy 叫了几次。
const { open } = require('../../tools/shot.cjs'), path = require('node:path');
(async () => {
  const { b, p, log } = await open('?auto=1&fast=1&scene=S5'), t0 = Date.now(); let cur = '';
  while (Date.now() - t0 < 200000) { const c = await p.evaluate(() => Game.current); if (c !== cur) { cur = c; console.log(((Date.now() - t0) / 1000).toFixed(1), c); } if (c === 'E') break; await p.waitForTimeout(100); }
  await p.waitForTimeout(3000); await p.screenshot({ path: path.join(__dirname, 'auto_E.png') }); console.log(await p.evaluate(() => JSON.stringify(Game.stats)));
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
