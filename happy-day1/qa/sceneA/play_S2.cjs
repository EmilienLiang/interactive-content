'use strict';
// 模拟真人玩 S2：按住合同往上拖三个来回，点印泥，点签字栏，等几个爪印后点停。node play_S2.cjs [slow] 表示不拖，看撕角
const { open } = require('./shot.cjs'), path = require('node:path'), slow = process.argv[2] === 'slow', tag = slow ? 'slow_' : '';
(async () => {
  const { b, p, log } = await open('?scene=S2'), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  const shot = async n => { await p.screenshot({ path: path.join(__dirname, 'S2_' + tag + n + '.png') }); console.log(at(), n); };
  await p.waitForTimeout(900); await shot('1doc');
  await p.waitForFunction(() => Game.happy.state.act === 'tug'); await p.waitForTimeout(700); await shot('2bite');
  if (!slow) {
    await p.waitForTimeout(500); let n = 0;
    while (await p.evaluate(() => Game.happy.state.act === 'tug') && n < 12) {
      await p.mouse.move(230, 480); await p.mouse.down();
      for (let i = 0; i <= 14; i++) { await p.mouse.move(230 + i, 480 - i * 17); await p.waitForTimeout(28); if (i === 9 && n < 3) await shot('3tug' + n); }
      await p.waitForTimeout(200); await p.mouse.up(); n++; await p.waitForTimeout(250);
    }
    console.log(at(), '一共拖了', n, '下');
  } else await p.waitForFunction(() => Game.happy.state.act !== 'tug', null, { timeout: 20000 });
  await p.waitForTimeout(120); await shot('4release'); await p.waitForSelector('.s2-pad.call', { timeout: 9000 }); await p.waitForTimeout(300); await shot('5pad'); await p.waitForTimeout(500);
  await p.click('.s2-pad'); await p.waitForTimeout(430); await shot('6dip');
  await p.waitForSelector('.s2-sign.call'); await p.waitForTimeout(500); await shot('7sign'); await p.waitForTimeout(500); await p.click('.s2-sign');
  await p.waitForSelector('.paw'); await shot('8signed'); await p.waitForSelector('.s2-stop'); await p.waitForTimeout(1300); await shot('9wild'); await p.waitForTimeout(300); await p.click('.s2-stop');
  await p.waitForSelector('.s2-doc .stamp'); await p.waitForTimeout(500); await shot('10stamp'); await p.waitForSelector('.notice'); await p.waitForTimeout(600); await shot('11sys'); console.log('  屏上：' + await p.textContent('.notice') + '  记录：' + await p.evaluate(() => Game.stats.extraPaws) + '  纸上爪印：' + await p.evaluate(() => document.querySelectorAll('.s2-doc .paw').length));
  await p.waitForSelector('.narr', { timeout: 9000 }); await p.waitForTimeout(500); await shot('12narr'); await p.waitForTimeout(2800); await p.click('.narr'); await p.waitForFunction(() => Game.current !== 'S2', null, { timeout: 9000 }); console.log(at(), '进入', await p.evaluate(() => Game.current));
  console.log(log.length ? log.join('\n') : '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
