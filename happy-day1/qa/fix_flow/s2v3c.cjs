// S2 影子和跟着嘴走的东西：出场前、压上纸、较劲、赢、输各截一张；同时逐帧查有没有「影子在、头不在」。node qa/fix_flow/s2v3c.cjs
process.chdir(require('node:path').join(__dirname, '../..')); process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (const kind of ['win', 'lose']) {
    const { b, p, log } = await open('?scene=S2&mute=1'), act = () => p.evaluate(() => Game.happy.state.act), snap = n => p.screenshot({ path: path.join(__dirname, 'v3c_s2_' + n + '.png') });
    // 每帧记：影子的浓淡、影子中心离头多远、折痕、小角、牙印在不在、Happy 在不在画面里
    const start = await p.evaluate(() => { const vis = e => !!e && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .01, q = s => document.querySelector(s); window.LOG = []; const f = () => {
      const h = Game.happy, dim = q('.s2-dim'), back = h.state.view === 'back', a = back && h.vis ? h.anchor('bite') : null, box = dim && dim.firstChild.getBoundingClientRect(), chip = q('.s2-chip'), cb = chip && chip.getBoundingClientRect();
      LOG.push({ t: Math.round(Game.time.now), on: !!a && a.y < 844 + 120, dim: dim ? +dim.style.opacity : 0, gap: a && box ? Math.round(Math.hypot(box.x + box.width / 2 - a.x, box.y + box.height / 2 + 16 - a.y)) : -1, folds: vis(q('.s2-folds')) ? q('.s2-folds').className : '', chip: cb ? Math.round(Math.hypot(cb.x + 40 - (a ? a.x : -999), cb.y + 40 - (a ? a.y : -999))) : 0, bite: !!q('.s2-bite'), act: h.state.act, view: h.state.view });
      requestAnimationFrame(f); }; f(); return Game.time.now; });
    if (kind === 'win') for (const ms of [300, 1000, 1500]) { await p.waitForFunction(t => Game.time.now >= t, start + ms, { polling: 8 }); await snap('空纸_' + ms); }
    await p.waitForFunction(() => Game.happy.state.act === 'tug', null, { polling: 8, timeout: 20000 }); await snap(kind === 'win' ? '压上纸' : 'lose_压上纸'); await sleep(900);
    if (kind === 'win') {
      let shot = false; for (let n = 0; n < 14 && await act() === 'tug'; n++) { await p.mouse.move(236, 480); await p.mouse.down(); for (let i = 0; i <= 14 && await act() === 'tug'; i++) { await p.mouse.move(236 + i, 480 - i * 16); await sleep(22); if (n === 1 && i === 7 && !shot) { shot = true; await snap('较劲中'); } } await sleep(120); if (await act() !== 'tug') break; await p.mouse.up(); await sleep(200); }
      await snap('赢_刚松口'); await sleep(250); await snap('赢_松口后'); await p.mouse.up();
    } else {
      await p.mouse.move(236, 480); await p.mouse.down(); await p.waitForFunction(() => document.querySelector('.s2-doc.torn'), null, { timeout: 30000, polling: 8 }); await snap('输_刚撕下'); await sleep(500); await snap('输_叼着'); await p.waitForFunction(() => !document.querySelector('.s2-chip'), null, { polling: 8 }); await snap('输_缩下去后'); await p.mouse.up();
    }
    await sleep(1500);
    const L = await p.evaluate(() => LOG), n = f => L.filter(f).length, first = L.find(q => q.on);
    console.log(kind, '共 ' + L.length + ' 帧；它出场前有影子或折痕或小角的帧：' + L.filter(q => (!first || q.t < first.t) && (q.dim > 0 || q.folds || q.chip || q.bite)).length, '；有影子没有头：' + n(q => q.dim > 0 && !q.on), '；影子离头最远（可见时）：' + Math.max(0, ...L.filter(q => q.dim > 0).map(q => q.gap)), '；小角在而它不在：' + n(q => q.chip > 0 && !q.on && q.view !== 'back'), '；小角离嘴最远：' + Math.max(...L.map(q => q.chip)), '；完全显影的帧：' + n(q => q.dim === 1), '；半淡的帧：' + n(q => q.dim > 0 && q.dim < 1));
    console.log(log.join('\n') || '没有报错'); await b.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
