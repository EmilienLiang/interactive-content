// S4 连着五次把分数拖到低分再松手，数它出了几次声：node qa/fix_flow/s4low.cjs
process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { b, p, log } = await open('?scene=S4&mute=1'); await p.evaluate(() => { window.BARKS = []; const f = Game.audio.play; Game.audio.play = function (k, o) { if (o && o.bus === 'bark') BARKS.push(k); return f.apply(this, arguments); }; }); await p.waitForSelector('.hint');
  const box = await p.evaluate(() => { const r = document.querySelector('.s4-track').getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width }; }), cur = () => p.evaluate(() => +document.querySelector('.s4-num').textContent), res = [];
  for (const to of [30, 20, 10, 40, 5]) { const a = await cur(); await p.mouse.move(box.x + box.w * a / 100, box.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(box.x + box.w * (a + (to - a) * i / 8) / 100, box.y); await sleep(30); } await p.mouse.up(); await sleep(2600); res.push(await cur()); }
  await p.click('.s4-btn'); await p.waitForSelector('.narr'); console.log('每次弹到 ' + res.join(' ') + '；叫声 ' + await p.evaluate(() => BARKS.join(' ')) + '；' + (log.join(' / ') || '没有报错')); await b.close();
})();
