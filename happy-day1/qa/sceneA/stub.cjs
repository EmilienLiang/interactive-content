'use strict';
// 屏蔽真模型，用替身跑：三环无人操作走完；S2 再真拖一遍
const { open } = require('./shot_stub.cjs');
(async () => {
  for (const id of ['S0', 'S1', 'S2']) {
    const { b, p, log } = await open('?scene=' + id + '&auto=1&fast=1'); await p.waitForFunction(i => Game.current !== i, id, { timeout: 60000 });
    console.log(id, '替身：' + await p.evaluate(() => Game.happy.constructor.name), '走完', log.filter(s => !/GL Driver|reading 'util'/.test(s)).join('\n') || '无其他报错'); await b.close();
  }
  const { b, p } = await open('?scene=S2'); await p.waitForFunction(() => Game.happy.state.act === 'tug'); let n = 0;
  while (await p.evaluate(() => Game.happy.state.act === 'tug') && n < 12) { await p.waitForTimeout(400); await p.mouse.move(230, 480); await p.mouse.down(); for (let i = 0; i <= 14; i++) { await p.mouse.move(230, 480 - i * 17); await p.waitForTimeout(28); } await p.waitForTimeout(200); await p.mouse.up(); n++; }
  await p.waitForTimeout(600); console.log('S2 替身拖了', n, '下，松口后有牙印：', await p.evaluate(() => !!document.querySelector('.s2-bite'))); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
