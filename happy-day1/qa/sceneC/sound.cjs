'use strict';
// 确认各步真的调到了声音、并且有输出；同时看配乐在老板出现时停掉
const { open } = require('./shot.cjs');
(async () => {
  const { b, p, log } = await open('?scene=S5');
  await p.evaluate(() => { window.__p = []; let peak = 0; const o = Game.audio.play, m = Game.audio.music; Game.audio.play = (k, a) => { __p.push(k); return o(k, a); }; Game.audio.music = k => { __p.push('配乐→' + k); return m(k); }; Game.time.frame(() => { peak = Math.max(peak, Game.audio.level()); window.__peak = peak; }); });
  await p.waitForSelector('.narr'); await p.waitForTimeout(600); await p.touchscreen.tap(195, 300);
  await p.waitForFunction(() => document.querySelector('.s5-recall'), null, { timeout: 60000 }); await p.waitForTimeout(1500); const r = await p.locator('.s5-recall').first().boundingBox(); await p.touchscreen.tap(r.x + 20, r.y + 15);
  await p.waitForFunction(() => Game.current !== 'S5', null, { timeout: 120000 });
  const out = await p.evaluate(() => ({ seq: __p, peak: __peak, info: Game.audio.info() })), seq = []; for (const k of out.seq) { const l = seq[seq.length - 1]; if (l && l[0] === k) l[1]++; else seq.push([k, 1]); }
  console.log(seq.map(([k, n]) => k + (n > 1 ? '×' + n : '')).join(' ')); console.log('音量峰值 ' + out.peak.toFixed(2), JSON.stringify(out.info)); console.log(log.filter(l => !/GL Driver/.test(l)).join('\n') || '控制台没有报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
