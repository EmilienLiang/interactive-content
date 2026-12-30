// 估算普通玩家十秒能收几处：node qa/sceneD/pace_S6.cjs [两次动作之间找目标的时间，毫秒] [擦的速度，像素每秒]
const { open } = require('./shot.cjs'); const GAP = +(process.argv[2] || 480), V = +(process.argv[3] || 420);
(async () => {
  const { b, p, log } = await open('?scene=S6'), sleep = ms => p.waitForTimeout(ms);
  await p.waitForTimeout(400); await p.mouse.click(195, 760); await p.waitForFunction(() => document.querySelector('.s6-count'));
  const n = () => p.evaluate(() => { const e = document.querySelector('.s6-count b'); return e ? e.textContent : ''; }), t0 = Date.now(); let T1 = 0;
  const live = () => p.evaluate(() => [...document.querySelectorAll('.s6-item')].map(e => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), paw: !!e.querySelector('.paw') })));
  const line = async (x0, y0, x1, y1, v) => { const d = Math.hypot(x1 - x0, y1 - y0), ms = d / v * 1000, s = Date.now(); for (let k = 0; k < 1;) { k = Math.min(1, (Date.now() - s) / ms); await p.mouse.move(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k); await sleep(12); } };
  await sleep(1500);                                              // 先看一眼提示
  const order = await live(); T1 = Date.now();
  for (const i of order) {
    if (!(await n()) || (await n()) === '0') break;
    if (i.paw) { await p.mouse.move(i.x - 34, i.y); await p.mouse.down(); let s = 1; for (let k = 0; k < 14 && (await live()).some(q => q.x === i.x && q.y === i.y); k++, s = -s) await line(i.x - 34 * s, i.y, i.x + 34 * s, i.y, V); await p.mouse.up(); }
    else await p.mouse.click(i.x, i.y);
    console.log(((Date.now() - T1) / 1000).toFixed(1) + ' 秒', i.paw ? '擦爪印' : '点', '剩余倒计时 ' + await n(), '已收 ' + await p.evaluate(() => Game.stats.cleaned)); await sleep(GAP);
    if (i === order[4]) { await p.mouse.move(118, 270); await p.mouse.down(); await line(118, 270, 110, 680, 620); await p.mouse.up(); console.log('  把 Happy 拖到垫子上 ' + ((Date.now() - T1) / 1000).toFixed(1) + ' 秒'); await sleep(GAP); }
  }
  await p.waitForFunction(() => document.querySelector('.s6-boss.in')); console.log('结果', JSON.stringify(await p.evaluate(() => [Game.stats.cleaned, Game.stats.leftover])), log.filter(l => !/GPU/.test(l)).join('\n') || '无报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
