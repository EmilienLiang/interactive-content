'use strict';
// 无人值守从标题页走到报告页，记录每个环节用时、叫声、统计和控制台。node qa/fix_final/auto.cjs
const { open } = require('../../tools/shot.cjs'), path = require('node:path');
(async () => {
  const { b, p, log } = await open('?auto=1&fast=1'), t0 = Date.now(); let last = '', t = Date.now(), n = 0;
  await p.evaluate(() => { window.BARKS = []; const key = Game.audio.barkKey; Game.audio.barkKey = k => { BARKS.push(Game.current + ' ' + k); return key(k); }; });
  while (Date.now() - t0 < 300000) {
    const c = await p.evaluate(() => Game.current); if (c !== last) { if (last) console.log(last + ' ' + ((Date.now() - t) / 1000).toFixed(1) + ' 秒' + (log.length ? '  控制台：' + log.splice(0).join(' / ') : '')); last = c; t = Date.now(); n = 0; }
    if (c === 'E') break; const s = Date.now() - t; if (n === 0 && s > 1500 || n === 1 && s > 3200) { n++; await p.screenshot({ path: path.join(__dirname, '4无人值守_' + c + '_' + n + '.png') }); } await p.waitForTimeout(60);
  }
  await p.waitForTimeout(3000); await p.screenshot({ path: path.join(__dirname, '4无人值守_E_报告.png') });
  console.log('停在 ' + await p.evaluate(() => Game.current + ' ' + JSON.stringify(Game.stats)) + '，共 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒\n叫声 ' + await p.evaluate(() => BARKS.join('，')));
  const L = log.filter(l => !/GL Driver|GPU stall/.test(l)); console.log('控制台：' + (L.join(' / ') || '没有警告和报错')); await p.waitForTimeout(8000); console.log('报告页放 8 秒以后还在 ' + await p.evaluate(() => Game.current)); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
