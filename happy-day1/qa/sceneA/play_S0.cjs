'use strict';
// 模拟真人玩 S0：看到通知后点，读完表格点按钮，旁白点掉
const { open } = require('./shot.cjs'), path = require('node:path');
(async () => {
  const { b, p, log } = await open('?scene=S0'), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  const shot = async n => { await p.screenshot({ path: path.join(__dirname, 'S0_' + n + '.png') }); console.log(at(), n); };
  await p.waitForSelector('.notice'); await p.waitForTimeout(600); await shot('1notice'); await p.waitForTimeout(700); await p.click('.notice');
  await p.waitForSelector('.s0-btn', { timeout: 9000 }); await p.waitForTimeout(500); await shot('2form'); await p.waitForTimeout(+process.argv[2] || 1000); await p.click('.s0-btn');
  await p.waitForSelector('.s0-form .stamp'); await p.waitForTimeout(500); await shot('3stamp');
  await p.waitForFunction(() => Game.happy.state.act === 'popUp'); for (const k of [60, 120]) { await p.waitForTimeout(k); await shot('4pop' + k); }
  await p.waitForSelector('.woof'); await shot("5bark");
  await p.waitForSelector('.narr'); await p.waitForTimeout(700); await shot('6narr'); await p.waitForTimeout(3000); await p.click('.narr');
  await p.waitForFunction(() => Game.current !== 'S0', null, { timeout: 9000 }); console.log(at(), '进入', await p.evaluate(() => Game.current));
  console.log(log.length ? log.join('\n') : '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
