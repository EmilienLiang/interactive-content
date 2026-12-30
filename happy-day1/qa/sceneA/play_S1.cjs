'use strict';
// 模拟真人玩 S1：等到指定的状态再按快门。用法 node play_S1.cjs front|side|blur|tail|eyes|tongue|nose|auto
const { open } = require('./shot.cjs'), path = require('node:path'), want = process.argv[2] || 'front';
(async () => {
  const { b, p, log } = await open('?scene=S1' + (want === 'auto' ? '&fast=1' : '')), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  const shot = async n => { await p.screenshot({ path: path.join(__dirname, 'S1_' + want + '_' + n + '.png') }); console.log(at(), n); };
  await p.waitForSelector('.hint'); await p.waitForTimeout(300); await shot('1live');
  if (want === 'nose') { await p.click('.s1-tease'); await p.waitForTimeout(330); await shot('1bait'); }
  // 在页面里逐帧看状态，刚进入想要的状态后再过一小会儿按快门，避免来回通信的延迟；途中截一张实时画面
  if (want !== 'auto') { await p.evaluate(w => new Promise(done => { let t = 0; const f = () => { const ok = Game.scenes.S1.judge(Game.happy.state) === w; if (!ok) t = 0; else if (!t) t = Game.time.now; if (ok && Game.time.now - t > 150) { document.querySelector('.s1-shot').click(); done(); } else requestAnimationFrame(f); }; f(); }), want); }
  await p.waitForSelector('.s1-photo', { timeout: 30000 }); await shot('2flash');
  await p.waitForSelector('.s1-card'); await p.waitForTimeout(want === 'auto' ? 120 : 500); await shot('3verdict'); console.log('  屏上：' + await p.textContent('.s1-card') + '  记录：' + await p.evaluate(() => Game.stats.photoType));
  await p.waitForSelector('.s1-badge', { timeout: 9000 }); await p.waitForTimeout(500); await shot('4drop'); await p.waitForFunction(() => document.querySelector('.s1-card') && !document.querySelector('.s1-photo')); await p.waitForTimeout(500); await shot('5badge');
  await p.waitForFunction(() => !document.querySelector('.s1-card')); await p.waitForTimeout(300); await shot('6fly');
  await p.waitForSelector('.narr'); await p.waitForTimeout(500); await shot('7narr');
  if (want !== 'auto') { await p.waitForTimeout(2500); await p.click('.narr'); } await p.waitForFunction(() => Game.current !== 'S1', null, { timeout: 9000 }); console.log(at(), '进入', await p.evaluate(() => Game.current));
  console.log(log.length ? log.join('\n') : '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
