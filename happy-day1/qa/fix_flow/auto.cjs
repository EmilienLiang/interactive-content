// 自动模式从头走到报告页，记录每个环节用时和控制台：node qa/fix_flow/auto.cjs
process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs');
(async () => {
  const { b, p, log } = await open('?auto=1&fast=1&mute=1'); let last = '', t = Date.now(); const end = Date.now() + 240000;
  while (Date.now() < end) { const c = await p.evaluate(() => Game.current); if (c !== last) { if (last) console.log(last + ' ' + ((Date.now() - t) / 1000).toFixed(1) + ' 秒' + (log.length ? '  ' + log.splice(0).join(' / ') : '')); last = c; t = Date.now(); } if (c === 'E') break; await p.waitForTimeout(100); }
  await p.waitForTimeout(2500); console.log('停在 ' + await p.evaluate(() => Game.current + ' ' + JSON.stringify(Game.stats)), log.join(' / ') || '没有报错'); await b.close();
})();
