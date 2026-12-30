'use strict';
// 无人操作能不能自己走完：node qa/sceneB/walk.cjs S3 "&auto=1&fast=1"。打印用时、统计、控制台信息；第三个参数为 hold 时全程按住讲课
const { open } = require('./shot.cjs'), [id = 'S3', q = '&auto=1&fast=1', how] = process.argv.slice(2);
(async () => {
  const { b, p, log } = await open('?scene=' + id + '&mute=1' + q), t0 = Date.now(), next = { S3: 'S4', S4: 'S5' }[id];
  if (how === 'hold') { await p.mouse.move(195, 776); await p.mouse.down(); }
  const ok = await p.waitForFunction(n => Game.current === n, next, { timeout: 170000, polling: 50 }).then(() => true, () => false);
  console.log(id + q + (how ? ' ' + how : ''), ok ? '走完，用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒' : '没有走完', JSON.stringify(await p.evaluate(() => Game.stats)), log.filter(l => !/GL Driver/.test(l)).join('\n') || '控制台无报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
