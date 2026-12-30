// S1：在 Happy 往下钻、钻上来的半路按快门，照片应该是尾巴或者完整的脸，不能是半个头。node qa/shell/duck.cjs
const { open } = require('../../tools/shot.cjs'), path = require('path');
(async () => { for (const [name, dir, ms] of [['down60', 'visible', 60], ['down200', 'visible', 200], ['up60', 'up', 60], ['up200', 'up', 200], ['up330', 'up', 330]]) {
  const { b, p, log } = await open('?scene=S1');
  await p.evaluate(([dir, ms]) => new Promise(done => { let was = '', t = 0; const h = Game.happy, f = () => { const act = h.state.act, vis = document.querySelector('.s1-cover').style.visibility === 'visible'; if (!t && (dir === 'visible' ? act === 'duck' : was === 'duck' && act !== 'duck' && vis)) t = Game.time.now; was = act; if (t && Game.time.now - t >= ms) { document.querySelector('.s1-shot').click(); return done(); } requestAnimationFrame(f); }; f(); }), [dir, ms]);
  await p.waitForSelector('.s1-card'); await p.waitForTimeout(700); console.log(name, await p.evaluate(() => Game.stats.photoType), log.join(' ')); await p.screenshot({ path: path.join(__dirname, 'S1_' + name + '.png') }); await b.close(); } })();
