'use strict';
// S6 握手三个时刻的截图：PAGE=dist/dev_fix_office.html node qa/fix_office/arm3.cjs 390x844
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), size = process.argv[2] || '390x844', all = process.argv[3];
(async () => {
  const { b, p, log } = await open('?scene=S6', size.split('x').map(Number)), u = f => p.waitForFunction(f, null, { timeout: 90000, polling: 16 }), shot = n => p.screenshot({ path: path.join(__dirname, 'S6_arm3_' + size + '_' + n + '.png') });
  const tap = (x, y) => p.evaluate(([x, y]) => [Game.ui.x + x * Game.ui.scale, Game.ui.y + y * Game.ui.scale], [x, y]).then(q => p.mouse.click(q[0], q[1]));
  await u(() => document.querySelector('.narr')); await p.waitForTimeout(500); await tap(195, 600); await u(() => document.querySelector('.s6-count')); await p.waitForTimeout(300); await tap(300, 560);
  await u(() => document.querySelector('.s6-hand.in')); if (all) for (let i = 0; i < 4; i++) { await shot('x进' + i); }
  await u(() => { const m = /translate\((-?[\d.]+)px/.exec(document.querySelector('.s6-hand').style.transform); return m && +m[1] > -14; }); await shot('1伸手');
  await u(() => Game.happy.state.act === 'shakeHand'); await p.waitForTimeout(700); await shot('2握住'); console.log(await p.evaluate(() => JSON.stringify([Game.happy.anchor('pawR'), document.querySelector('.s6-hand').getBoundingClientRect()])));
  await u(() => document.querySelector('.say.boss')); await p.waitForTimeout(600); if (all) await shot('x说话');
  await u(() => document.querySelector('.s6-hand .paw')); await p.waitForTimeout(700); await shot('3留爪印');
  if (all) { await u(() => { const m = /translate\((-?[\d.]+)px/.exec(document.querySelector('.s6-hand').style.transform); return m && +m[1] < -60; }); await shot('x收'); await u(() => !document.querySelector('.s6-hand')); await p.waitForTimeout(100); await shot('x收完'); }
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
